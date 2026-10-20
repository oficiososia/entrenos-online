/**
 * LO QUE PINTA «TEMPORADAS PASADAS» en la ficha del atleta: sus temporadas
 * del corpus con cuántos días planificados tiene cada una, la estimación de
 * lo que costaría resumirla, el estado del resumen, su coste real, el
 * veredicto y —para desplegar las evidencias— la fecha y el título de cada
 * fila que cita el resumen.
 *
 * Es la vista del ENTRENADOR sobre SU atleta, identificada, y no lee el
 * corpus por su cuenta: las temporadas salen de la puerta única
 * (`temporadasPropias` de `lib/corpus/leer.ts`, que hace el paso atleta →
 * seudónimo con `perfilDelAtleta`) y las filas planificadas, de la lectura
 * única de `corpus_sesiones` (`leerSesionesDelPerfil` de `sesiones.ts`). Aquí
 * solo se juntan. Los precedentes ANÓNIMOS de otros atletas no pasan por aquí.
 *
 * «Días planificados» cuenta FILAS planificadas, como el importador («N días
 * planificados → corpus»): el mismo número en las dos pantallas.
 *
 * Y las FRONTERAS entre temporadas consecutivas (`coserTemporadas`,
 * `continuidad.ts`): cómo acaba una y empieza la siguiente —carga a los dos
 * lados, el bloque que cierra y el que abre, progresiones que siguen—, para
 * que los resúmenes no se lean como islas. Salen de las MISMAS filas y
 * resúmenes ya leídos: ni una consulta más.
 *
 * Un fallo de lectura es un error dicho, nunca «no hay temporadas». Un atleta
 * sin corpus (nunca importado) devuelve `filas: []` y la ficha no pinta la
 * sección.
 *
 * Lo llama `app/(app)/athletes/[id]/temporadas-pasadas.tsx`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  citasDeLasAfirmaciones,
  estimarCosteDeResumen,
  leerResumenGuardado,
  lunesDeLaTemporada,
  type EstimacionDeCoste,
  type ResumenTemporada,
} from "@/lib/ai/resumen-temporada-historica";
import { registrarError } from "@/lib/errores-registro";
import { coserTemporadas, type Frontera } from "@/lib/corpus/continuidad";
import { temporadasPropias, type EstadoDelResumen, type Veredicto } from "@/lib/corpus/leer";
import { leerSesionesDelPerfil, numeroONulo } from "@/lib/corpus/sesiones";

export interface FilaDeTemporadaPasada {
  id: string;
  desde: string;
  hasta: string;
  /** «24/25». */
  etiqueta: string;
  /** Días planificados: las filas planificadas de la temporada (lo que se envía al modelo). */
  dias: number;
  /** Lo que costaría resumirla (antes de gastar). */
  estimacion: EstimacionDeCoste;
  estado: EstadoDelResumen;
  /** Lo que costó la última generación (`null` = no se sabe o no se ha generado). */
  costeUsd: number | null;
  errorMensaje: string | null;
  veredicto: Veredicto;
  veredictoTexto: string | null;
  /** `null` si no hay o no se puede leer con el esquema de hoy. */
  resumen: ResumenTemporada | null;
  /** id → fecha y título de las filas que cita el resumen. */
  citadas: Record<string, { dia: string; titulo: string }>;
}

export type LecturaDeTemporadasPasadas =
  | {
      ok: true;
      filas: FilaDeTemporadaPasada[];
      /** Las fronteras entre temporadas consecutivas, de la más antigua a la más reciente. */
      fronteras: Frontera[];
    }
  | { ok: false; mensaje: string };

/** Las temporadas pasadas de un atleta, listas para pintar (la más reciente arriba). */
export async function leerTemporadasPasadas(
  supabase: SupabaseClient<Database>,
  { athleteId, coachId }: { athleteId: string; coachId: string },
): Promise<LecturaDeTemporadasPasadas> {
  // 1. Sus temporadas, por la puerta única (el paso atleta → seudónimo es el suyo).
  const propias = await temporadasPropias(supabase, athleteId, coachId);
  if (!propias.ok) return { ok: false, mensaje: propias.error };
  if (propias.perfilId === null || propias.propias.length === 0) return { ok: true, filas: [], fronteras: [] };

  // 2. Lo planificado: día, título y duración (contar los días, nombrar las evidencias y la carga de las fronteras).
  const sesiones = await leerSesionesDelPerfil<{
    id: string;
    workout_day: string;
    titulo: string | null;
    duracion_planificada_h: number | string | null;
  }>(supabase, propias.perfilId, "id, workout_day, titulo, duracion_planificada_h");
  if (sesiones.error) {
    return {
      ok: false,
      mensaje: registrarError("corpus.temporadas_pasadas.sesiones", sesiones.error, {
        userId: coachId,
        queIntentaba: "No he podido leer sus temporadas pasadas",
        contexto: { athlete_id: athleteId },
      }).mensaje,
    };
  }

  const filas = [...propias.propias].reverse().map((t): FilaDeTemporadaPasada => {
    const suyas = sesiones.filas.filter((s) => s.workout_day >= t.desde && s.workout_day <= t.hasta);
    const resumen = t.estado === "generado" ? leerResumenGuardado(t.resumen) : null;
    const citadas: FilaDeTemporadaPasada["citadas"] = {};
    if (resumen) {
      const ids = new Set(citasDeLasAfirmaciones(resumen).flatMap((c) => c.sesiones));
      for (const s of suyas) if (ids.has(s.id)) citadas[s.id] = { dia: s.workout_day, titulo: s.titulo ?? "" };
    }
    return {
      id: t.id,
      desde: t.desde,
      hasta: t.hasta,
      etiqueta: t.temporada,
      dias: suyas.length,
      estimacion: estimarCosteDeResumen(suyas.length, lunesDeLaTemporada(t.desde, t.hasta).length),
      estado: t.estado,
      costeUsd: t.costeUsd,
      errorMensaje: t.errorMensaje,
      veredicto: t.veredicto,
      veredictoTexto: t.veredictoTexto,
      resumen,
      citadas,
    };
  });

  const fronteras = coserTemporadas(
    filas.map((f) => ({ id: f.id, desde: f.desde, hasta: f.hasta, etiqueta: f.etiqueta, resumen: f.resumen })),
    sesiones.filas.map((s) => ({ workout_day: s.workout_day, duracion_planificada_h: numeroONulo(s.duracion_planificada_h) })),
  );

  return { ok: true, filas, fronteras };
}
