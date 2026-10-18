/**
 * horas-a-mano-queries.ts — Leer y guardar las HORAS DE UNA SEMANA puestas a
 * mano por el entrenador (`microcycles.planned_hours_override`, 0-40; null =
 * las calculadas, `horas-a-mano.ts`).
 *
 * FAIL-SOFT con y sin la migración 20261018120000_microcycles_planned_hours_override,
 * el mismo patrón que la profundidad de la descarga (`factor-de-descarga-queries.ts`):
 *   · leer sin la columna (42703 / PGRST204) devuelve un mapa vacío y
 *     `migracion: false`: todo sale con las horas calculadas;
 *   · guardar sin la columna no escribe nada, no falla, y si alguna semana
 *     traía horas devuelve el aviso «falta aplicar un cambio»
 *     (`MENSAJE_HORAS_A_MANO_PENDIENTE`). Lo demás lo guarda quien llama.
 * Nunca lanza.
 *
 * Va en consultas APARTE de las de las semanas a propósito: ninguna lectura de
 * `microcycles` del motor cambia su `select` mientras la migración no esté
 * aplicada. (La lectura de la estructura del mapa,
 * `mapa-temporada/estructura-guardada-queries.ts`, la pide en su misma
 * consulta con la misma vuelta atrás, porque lee muchos planes en tanda.)
 *
 * Lo llaman el escritor del mapa (`mapa-temporada/escribir-cambios.ts`), el
 * alta del plan del grupo y su copia a cada atleta
 * (`lib/grupos/plan-del-grupo-escritura.ts`) y el motor que siembra horas y
 * TSS (`seed-plan-volume-core.ts`, `seed-target-tss-core.ts`). Cliente estructural.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";
import { horasAManoLeidas } from "./horas-a-mano";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const MIGRACION_HORAS_A_MANO = "20261018120000_microcycles_planned_hours_override";

export const MENSAJE_HORAS_A_MANO_PENDIENTE =
  `Los bloques se han guardado, pero las horas puestas a mano en alguna semana no: falta aplicar un cambio en la base de datos (${MIGRACION_HORAS_A_MANO}).`;

/** Cuántos ids van en cada `.in()` (PostgREST corta en 1.000 filas y no avisa). */
const IDS_POR_CONSULTA = 40;

export interface HorasLeidas {
  /** Semana (`microcycles.id`) → sus horas a mano. Solo las que tienen. */
  porSemana: Map<string, number>;
  /** ¿Está la columna? (false = migración sin aplicar). */
  migracion: boolean;
}

/** Las horas a mano de `microcycleIds`. Nunca lanza. */
export async function leerHorasAMano(supabase: SupabaseLike, microcycleIds: readonly string[]): Promise<HorasLeidas> {
  const porSemana = new Map<string, number>();
  const ids = [...new Set(microcycleIds)];
  if (ids.length === 0) return { porSemana, migracion: true };
  try {
    for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
      const trozo = ids.slice(i, i + IDS_POR_CONSULTA);
      const { data, error } = await supabase.from("microcycles").select("id, planned_hours_override").in("id", trozo);
      if (error) {
        if (isMissingColumnError(error)) return { porSemana: new Map(), migracion: false };
        console.error("[horas a mano] leer", error);
        continue;
      }
      for (const r of (data ?? []) as Array<{ id: string; planned_hours_override: unknown }>) {
        const h = horasAManoLeidas(r.planned_hours_override);
        if (h != null) porSemana.set(r.id, h);
      }
    }
    return { porSemana, migracion: true };
  } catch (e) {
    console.error("[horas a mano] leer", e);
    return { porSemana, migracion: true };
  }
}

/**
 * Una semana a escribir: por su id o, si aún no se conoce (semanas recién
 * insertadas), por su lunes dentro de los bloques `mesocycleIds`.
 */
export type HorasAEscribir = { horas: number | null } & ({ microcycleId: string } | { lunes: string });

export type HorasGuardadas = { ok: true; aviso: string | null } | { ok: false; error: string };

/** Escribe `planned_hours_override` de cada semana (null = vuelve a las calculadas). Nunca lanza. */
export async function guardarHorasAMano(
  supabase: SupabaseLike,
  filas: readonly HorasAEscribir[],
  opts: { mesocycleIds?: readonly string[] } = {},
): Promise<HorasGuardadas> {
  try {
    for (const f of filas) {
      let q = supabase.from("microcycles").update({ planned_hours_override: f.horas });
      if ("microcycleId" in f) q = q.eq("id", f.microcycleId);
      else {
        if (!opts.mesocycleIds || opts.mesocycleIds.length === 0) continue;
        q = q.eq("week_start", f.lunes).in("mesocycle_id", [...opts.mesocycleIds]);
      }
      const { error } = await q;
      if (!error) continue;
      if (isMissingColumnError(error)) {
        return { ok: true, aviso: filas.some((x) => x.horas != null) ? MENSAJE_HORAS_A_MANO_PENDIENTE : null };
      }
      return { ok: false, error: `No se pudieron guardar las horas de la semana: ${error.message ?? "error"}` };
    }
    return { ok: true, aviso: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudieron guardar las horas de la semana." };
  }
}

/**
 * La copia de las horas a mano de unas semanas a otras con el MISMO lunes (el
 * plan del grupo → el plan nuevo de un atleta). `destinoPorLunes`: lunes → id
 * de la semana destino. Fail-soft como las demás: sin la columna, no se copia.
 */
export async function copiarHorasAMano(
  supabase: SupabaseLike,
  origen: ReadonlyArray<{ id: string; week_start: string }>,
  destinoPorLunes: Readonly<Record<string, string>>,
): Promise<HorasGuardadas> {
  const leidas = await leerHorasAMano(
    supabase,
    origen.map((m) => m.id),
  );
  const filas = origen.flatMap((m) => {
    const horas = leidas.porSemana.get(m.id);
    const microcycleId = destinoPorLunes[m.week_start];
    return horas != null && microcycleId ? [{ microcycleId, horas }] : [];
  });
  return filas.length > 0 ? guardarHorasAMano(supabase, filas) : { ok: true, aviso: null };
}
