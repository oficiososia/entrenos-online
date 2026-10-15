/**
 * LO QUE PINTA «TEMPORADAS PASADAS» en la ficha del atleta: sus temporadas
 * del corpus con cuántos días planificados tiene cada una, la estimación de
 * lo que costaría resumirla, el estado del resumen, su coste real, el
 * veredicto y —para desplegar las evidencias— la fecha y el título de cada
 * fila que cita el resumen.
 *
 * Es la vista del ENTRENADOR sobre SU atleta, identificada: se entra por
 * `corpus_identidad` (la única unión con el atleta real) y de ahí al perfil.
 * Los precedentes ANÓNIMOS de otros atletas (§3.6.2) no pasan por aquí.
 * ⚠ Cuando exista `lib/corpus/leer.ts` (la puerta única de lectura de F4 ·
 * corpus), el paso «atleta → perfil» de aquí debe ser el suyo, no otro.
 *
 * Tolera que la migración no esté y lo DICE, nunca «no hay temporadas». Un
 * atleta sin corpus (nunca importado) devuelve `filas: []` y la ficha no pinta
 * la sección. PostgREST corta en 1.000: todo se pagina (`leerTodas`).
 *
 * Lo llama `app/(app)/athletes/[id]/temporadas-pasadas.tsx`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { esFaltaDeEsquema, leerTodas } from "@/lib/actividades/leer";
import {
  estimarCosteDeResumen,
  leerResumenGuardado,
  lunesDeLaTemporada,
  type EstimacionDeCoste,
  type ResumenTemporada,
} from "@/lib/ai/resumen-temporada-historica";
import { temporadaDe } from "@/lib/importacion-tp/temporada";
import { registrarError } from "@/lib/errores-registro";
import {
  COLUMNAS_DE_TEMPORADA,
  MENSAJE_FALTA_MIGRACION_CORPUS,
  type TemporadaDeCorpus,
} from "@/lib/corpus/sesiones";

export type EstadoDelResumen = "pendiente" | "generado" | "error";
export type VeredictoDelEntrenador = "pendiente" | "confirmado" | "corregido";

export interface FilaDeTemporadaPasada {
  id: string;
  desde: string;
  hasta: string;
  /** «24/25». */
  etiqueta: string;
  /** Días con algo planificado. */
  dias: number;
  /** Filas planificadas (lo que se envía al modelo). */
  sesiones: number;
  /** Lo que costaría resumirla (antes de gastar). */
  estimacion: EstimacionDeCoste;
  estado: EstadoDelResumen;
  /** Lo que costó la última generación (`null` = no se sabe o no se ha generado). */
  costeUsd: number | null;
  errorMensaje: string | null;
  veredicto: VeredictoDelEntrenador;
  veredictoTexto: string | null;
  /** `null` si no hay o no se puede leer con el esquema de hoy. */
  resumen: ResumenTemporada | null;
  /** id → fecha y título de las filas que cita el resumen. */
  citadas: Record<string, { dia: string; titulo: string }>;
}

export type LecturaDeTemporadasPasadas =
  | { ok: true; filas: FilaDeTemporadaPasada[] }
  | { ok: false; motivo: "falta_migracion" | "error"; mensaje: string };

const ESTADOS: readonly EstadoDelResumen[] = ["pendiente", "generado", "error"];
const VEREDICTOS: readonly VeredictoDelEntrenador[] = ["pendiente", "confirmado", "corregido"];

function comoEstado(v: string): EstadoDelResumen {
  return (ESTADOS as readonly string[]).includes(v) ? (v as EstadoDelResumen) : "pendiente";
}
function comoVeredicto(v: string): VeredictoDelEntrenador {
  return (VEREDICTOS as readonly string[]).includes(v) ? (v as VeredictoDelEntrenador) : "pendiente";
}

/** Los ids que cita un resumen. */
function idsCitados(r: ResumenTemporada): Set<string> {
  const out = new Set<string>();
  const de = (c: { sesiones: string[] }) => c.sesiones.forEach((id) => out.add(id));
  if (r.idea) de(r.idea.citas);
  r.bloques.forEach((b) => de(b.citas));
  r.competiciones.forEach((c) => de(c.citas));
  if (r.calendario_club) de(r.calendario_club.citas);
  r.progresiones.forEach((p) => de(p.citas));
  return out;
}

/** Las temporadas pasadas de un atleta, listas para pintar. */
export async function leerTemporadasPasadas(
  supabase: SupabaseClient<Database>,
  { athleteId, coachId }: { athleteId: string; coachId: string },
): Promise<LecturaDeTemporadasPasadas> {
  const fallo = (evento: string, error: { code?: string | null; message?: string | null }): LecturaDeTemporadasPasadas =>
    esFaltaDeEsquema(error)
      ? { ok: false, motivo: "falta_migracion", mensaje: MENSAJE_FALTA_MIGRACION_CORPUS }
      : {
          ok: false,
          motivo: "error",
          mensaje: registrarError(evento, error, {
            userId: coachId,
            queIntentaba: "No he podido leer sus temporadas pasadas",
            contexto: { athlete_id: athleteId },
          }).mensaje,
        };

  // 1. Su seudónimo (la única unión con el atleta real).
  const identidad = await supabase
    .from("corpus_identidad")
    .select("perfil_id")
    .eq("athlete_id", athleteId)
    .maybeSingle();
  if (identidad.error) return fallo("corpus.temporadas_pasadas.identidad", identidad.error);
  if (!identidad.data) return { ok: true, filas: [] };
  const perfilId = identidad.data.perfil_id;

  // 2. Sus temporadas, la más reciente arriba.
  const temporadas = await leerTodas<TemporadaDeCorpus>((d, h) =>
    supabase
      .from("corpus_temporadas")
      .select(COLUMNAS_DE_TEMPORADA)
      .eq("perfil_id", perfilId)
      .order("desde", { ascending: false })
      .range(d, h),
  );
  if (temporadas.error) return fallo("corpus.temporadas_pasadas.temporadas", temporadas.error);

  // 3. Lo planificado: día y título (contar días y nombrar las evidencias).
  const sesiones = await leerTodas<{ id: string; workout_day: string; titulo: string | null }>((d, h) =>
    supabase
      .from("corpus_sesiones")
      .select("id, workout_day, titulo")
      .eq("perfil_id", perfilId)
      .order("workout_day", { ascending: true })
      .order("huella", { ascending: true })
      .range(d, h),
  );
  if (sesiones.error) return fallo("corpus.temporadas_pasadas.sesiones", sesiones.error);

  const filas = temporadas.filas.map((t): FilaDeTemporadaPasada => {
    const suyas = sesiones.filas.filter((s) => s.workout_day >= t.desde && s.workout_day <= t.hasta);
    const resumen = t.estado === "generado" ? leerResumenGuardado(t.resumen) : null;
    const citadas: FilaDeTemporadaPasada["citadas"] = {};
    if (resumen) {
      const ids = idsCitados(resumen);
      for (const s of suyas) if (ids.has(s.id)) citadas[s.id] = { dia: s.workout_day, titulo: s.titulo ?? "" };
    }
    return {
      id: t.id,
      desde: t.desde,
      hasta: t.hasta,
      etiqueta: temporadaDe(t.desde).etiqueta,
      dias: new Set(suyas.map((s) => s.workout_day)).size,
      sesiones: suyas.length,
      estimacion: estimarCosteDeResumen(suyas.length, lunesDeLaTemporada(t.desde, t.hasta).length),
      estado: comoEstado(t.estado),
      costeUsd: t.coste_usd == null ? null : Number(t.coste_usd),
      errorMensaje: t.error_mensaje,
      veredicto: comoVeredicto(t.veredicto),
      veredictoTexto: t.veredicto_texto,
      resumen,
      citadas,
    };
  });

  return { ok: true, filas };
}
