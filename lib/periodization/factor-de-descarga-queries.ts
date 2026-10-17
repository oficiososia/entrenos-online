/**
 * factor-de-descarga-queries.ts — Leer y guardar el AJUSTE del entrenador de
 * la profundidad de la descarga de cada bloque (`mesocycles.deload_factor`,
 * 0,60-0,95; null = la del ciclo, `factor-de-descarga.ts`).
 *
 * FAIL-SOFT con y sin la migración 20261017200000_mesocycles_deload_factor:
 *   · leer sin la columna (42703 / PGRST204) devuelve un mapa vacío y
 *     `migracion: false`: el motor y el mapa usan la tabla por nº de cargas,
 *     como antes de existir el ajuste;
 *   · guardar sin la columna no escribe el ajuste, no falla, y si alguno traía
 *     un porcentaje devuelve el aviso «falta aplicar un cambio»
 *     (`MENSAJE_FACTOR_DESCARGA_PENDIENTE`), el mismo patrón que las casillas
 *     (`casillas-queries.ts`). Lo demás del bloque lo guarda quien llama.
 * Nunca lanza.
 *
 * Va en una consulta APARTE de la de los bloques a propósito: así ninguna de
 * las lecturas de `mesocycles` del motor cambia su `select` ni se rompe
 * mientras la migración no esté aplicada. (La lectura de la estructura del
 * mapa, `estructura-guardada-queries.ts`, la pide en su misma consulta con la
 * misma vuelta atrás, porque lee muchos planes en tanda.)
 *
 * Lo llaman su escritor del mapa (`escribir-cambios.ts`), el alta del plan del
 * grupo y su copia a cada atleta (`lib/grupos/plan-del-grupo-escritura.ts`) y
 * los dos llamantes del motor que siembran HORAS o TSS con
 * `resolveWeekPlansByMicrocycle` (`seed-plan-volume-core.ts`,
 * `seed-target-tss-core.ts`; los demás —foto-fill-core, fetch-foto-core,
 * assign-catalog-workouts, duplicar-semanas, analysis-queries— solo leen el
 * TIPO de semana, que el ajuste no cambia). Cliente estructural.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { esAjusteDeDescarga } from "./factor-de-descarga";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const MIGRACION_FACTOR_DESCARGA = "20261017200000_mesocycles_deload_factor";

export const MENSAJE_FACTOR_DESCARGA_PENDIENTE =
  `Los bloques se han guardado, pero el porcentaje de la descarga no: falta aplicar un cambio en la base de datos (${MIGRACION_FACTOR_DESCARGA}).`;

/** Cuántos ids van en cada `.in()` (PostgREST corta en 1.000 filas y no avisa). */
const IDS_POR_CONSULTA = 40;

export interface FactoresLeidos {
  /** Bloque (`mesocycles.id`) → su ajuste. Solo los que tienen uno. */
  porBloque: Map<string, number>;
  /** ¿Está la columna? (false = migración sin aplicar). */
  migracion: boolean;
}

function aNumero(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return esAjusteDeDescarga(n) ? n : null;
}

/** Los ajustes de la descarga de `mesocycleIds`. Nunca lanza. */
export async function leerFactoresDeDescarga(
  supabase: SupabaseLike,
  mesocycleIds: readonly string[],
): Promise<FactoresLeidos> {
  const porBloque = new Map<string, number>();
  const ids = [...new Set(mesocycleIds)];
  if (ids.length === 0) return { porBloque, migracion: true };
  try {
    for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
      const trozo = ids.slice(i, i + IDS_POR_CONSULTA);
      const { data, error } = await supabase.from("mesocycles").select("id, deload_factor").in("id", trozo);
      if (error) {
        if (isMissingColumnError(error)) return { porBloque: new Map(), migracion: false };
        console.error("[factor de descarga] leer", error);
        continue;
      }
      for (const r of (data ?? []) as Array<{ id: string; deload_factor: unknown }>) {
        const f = aNumero(r.deload_factor);
        if (f != null) porBloque.set(r.id, f);
      }
    }
    return { porBloque, migracion: true };
  } catch (e) {
    console.error("[factor de descarga] leer", e);
    return { porBloque, migracion: true };
  }
}

/**
 * Añade a cada bloque su `factorDescarga` (la forma que espera
 * `resolveWeekPlansByMicrocycle`). Sin la columna, o si no se puede leer,
 * `null` en todos: la tabla por nº de cargas.
 */
export async function conFactoresDeDescarga<T extends { id: string }>(
  supabase: SupabaseLike,
  mesos: readonly T[],
): Promise<Array<T & { factorDescarga: number | null }>> {
  const { porBloque } = await leerFactoresDeDescarga(
    supabase,
    mesos.map((m) => m.id),
  );
  return mesos.map((m) => ({ ...m, factorDescarga: porBloque.get(m.id) ?? null }));
}

export type FactoresGuardados = { ok: true; aviso: string | null } | { ok: false; error: string };

/** Escribe `deload_factor` de cada bloque (null = vuelve a la del ciclo). Nunca lanza. */
export async function guardarFactoresDeDescarga(
  supabase: SupabaseLike,
  filas: ReadonlyArray<{ mesocycleId: string; factor: number | null }>,
): Promise<FactoresGuardados> {
  try {
    for (const f of filas) {
      const { error } = await supabase.from("mesocycles").update({ deload_factor: f.factor }).eq("id", f.mesocycleId);
      if (!error) continue;
      if (isMissingColumnError(error)) {
        return { ok: true, aviso: filas.some((x) => x.factor != null) ? MENSAJE_FACTOR_DESCARGA_PENDIENTE : null };
      }
      return { ok: false, error: `No se pudo guardar el porcentaje de la descarga: ${error.message ?? "error"}` };
    }
    return { ok: true, aviso: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo guardar el porcentaje de la descarga." };
  }
}
