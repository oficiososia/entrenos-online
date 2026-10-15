/**
 * LO PLANIFICADO DE UNA TEMPORADA — la lectura de `corpus_sesiones` que le
 * llega al resumen: la temporada (`corpus_temporadas`) y, de su perfil, las
 * filas con `workout_day` en `[desde, hasta]`, ordenadas por día.
 *
 * SOLO las 6 columnas de TrainingPeaks (más el `id`, que es con lo que el
 * resumen cita y que nunca viaja al modelo): ni `huella`, ni `importacion_id`,
 * ni nada ejecutado — la tabla tampoco lo tiene (propuesta del importador
 * §3.2, regla 1 del resumen). Lo que no se lee no se puede enviar.
 *
 * PostgREST corta en 1.000 filas SIN avisar y una temporada trae 500-600: se
 * pagina con `leerTodas` (el corte de 1.000 ya costó una vez un barrido que
 * veía el 29 % del catálogo). El orden es total (día, y dentro del día la
 * huella, única por perfil) para que la paginación no repita ni pierda filas.
 *
 * Tolera que la migración `20261015090000` no esté aplicada y lo DICE
 * (`motivo: "falta_migracion"`), nunca «no hay corpus». Recibe el cliente de
 * la request: la RLS decide qué temporadas son del entrenador (una ajena se ve
 * como «no existe»).
 *
 * Lo llaman la ruta del resumen (`lib/corpus/resumen-core.ts`) y el veredicto
 * (`lib/corpus/veredicto.ts`, solo `leerTemporada`).
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { esFaltaDeEsquema, leerTodas } from "@/lib/actividades/leer";

/** La migración que crea las tablas `corpus_*` (la aplica el dueño). */
export const MIGRACION_CORPUS = "20261015090000";

/** Lo que se le dice al entrenador si la migración no está: nunca «no hay corpus». */
export const MENSAJE_FALTA_MIGRACION_CORPUS =
  `Las temporadas pasadas están pendientes de activar: falta aplicar la migración ${MIGRACION_CORPUS}.`;

/** Una fila planificada del corpus: las 6 columnas de TrainingPeaks y su id. */
export interface SesionDeCorpus {
  id: string;
  /** `AAAA-MM-DD` (WorkoutDay). */
  workout_day: string;
  /** WorkoutType, tal cual (Swim, Bike, Run, Strength, Brick…). */
  tipo: string;
  titulo: string;
  /** WorkoutDescription, sin tocar. */
  descripcion: string;
  duracion_planificada_h: number | null;
  distancia_planificada_m: number | null;
}

/** Lo que el resumen y el veredicto leen de una temporada. */
export interface TemporadaDeCorpus {
  id: string;
  perfil_id: string;
  desde: string;
  hasta: string;
  estado: string;
  resumen: Json | null;
  modelo: string | null;
  coste_usd: number | null;
  error_mensaje: string | null;
  generado_at: string | null;
  veredicto: string;
  veredicto_texto: string | null;
  veredicto_at: string | null;
}

export const COLUMNAS_DE_TEMPORADA =
  "id, perfil_id, desde, hasta, estado, resumen, modelo, coste_usd, error_mensaje, generado_at, veredicto, veredicto_texto, veredicto_at";

/** Las 6 columnas planificadas + el id. Ni una más. */
export const COLUMNAS_DE_SESION =
  "id, workout_day, tipo, titulo, descripcion, duracion_planificada_h, distancia_planificada_m";

type ErrorPg = { code?: string | null; message?: string | null };

export type FalloDeLectura =
  | { ok: false; motivo: "falta_migracion" }
  | { ok: false; motivo: "no_existe" }
  | { ok: false; motivo: "error"; error: ErrorPg };

export type LecturaDeTemporada = { ok: true; temporada: TemporadaDeCorpus } | FalloDeLectura;

export type LecturaDeSesiones =
  | { ok: true; temporada: TemporadaDeCorpus; sesiones: SesionDeCorpus[] }
  | FalloDeLectura;

type Cliente = SupabaseClient<Database>;

function fallo(error: ErrorPg): FalloDeLectura {
  return esFaltaDeEsquema(error) ? { ok: false, motivo: "falta_migracion" } : { ok: false, motivo: "error", error };
}

/** Una temporada por su id (la RLS esconde las ajenas: salen como «no existe»). */
export async function leerTemporada(supabase: Cliente, temporadaId: string): Promise<LecturaDeTemporada> {
  const { data, error } = await supabase
    .from("corpus_temporadas")
    .select(COLUMNAS_DE_TEMPORADA)
    .eq("id", temporadaId)
    .maybeSingle();
  if (error) return fallo(error);
  if (!data) return { ok: false, motivo: "no_existe" };
  return { ok: true, temporada: data as unknown as TemporadaDeCorpus };
}

/**
 * La temporada y lo planificado de su perfil en `[desde, hasta]`, ordenado por
 * día y paginado. Una temporada sin filas devuelve `sesiones: []` (decidir qué
 * hacer con eso es del llamante: el resumen no gasta una llamada en nada).
 */
export async function sesionesDeTemporada(supabase: Cliente, temporadaId: string): Promise<LecturaDeSesiones> {
  const t = await leerTemporada(supabase, temporadaId);
  if (!t.ok) return t;
  const { perfil_id, desde, hasta } = t.temporada;

  const r = await leerTodas<SesionDeCorpus>((d, h) =>
    supabase
      .from("corpus_sesiones")
      .select(COLUMNAS_DE_SESION)
      .eq("perfil_id", perfil_id)
      .gte("workout_day", desde)
      .lte("workout_day", hasta)
      .order("workout_day", { ascending: true })
      .order("huella", { ascending: true })
      .range(d, h),
  );
  if (r.error) return fallo(r.error);

  return {
    ok: true,
    temporada: t.temporada,
    sesiones: r.filas.map((s) => ({
      ...s,
      titulo: s.titulo ?? "",
      descripcion: s.descripcion ?? "",
      duracion_planificada_h: numeroONulo(s.duracion_planificada_h),
      distancia_planificada_m: numeroONulo(s.distancia_planificada_m),
    })),
  };
}

/** `numeric` de Postgres llega como número o como texto según el cliente. */
function numeroONulo(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
