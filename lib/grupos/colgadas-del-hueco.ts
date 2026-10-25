/**
 * colgadas-del-hueco.ts — LEE las alternativas colgadas que los huecos del
 * plan del grupo eligieron («Alternativas» del modal,
 * `alternativas-del-hueco.ts`) y las devuelve como filas del índice
 * (`FilaDelIndice`, hueco.ts), para que `resolverHueco` dé a cada atleta la de
 * SU nivel.
 *
 * El índice del catálogo (`loadCatalogIndex`) NO las lee a propósito: una
 * colgada no entra en el plan sola. Aquí entran solo las que un hueco eligió
 * —la raíz, la que guarda el hueco, y las de los otros niveles, que cuelgan
 * de ella— y solo para resolver esos huecos.
 *
 * Lo llaman `plan-del-grupo-queries.ts` (la vista y «Aplicar») y
 * `reparto-del-hueco-queries.ts` (el modal).
 */

import type { FilaDelIndice } from "./hueco";
import type { SupabaseLike } from "./plan-del-grupo-queries";

interface FilaColgada {
  id: number;
  block_id: number;
  parent_workout_id: number | null;
}

interface BloqueDeColgada {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  estimated_tss: number | null;
  target_duration_seconds: number | null;
  family_id: string | null;
}

/** De 200 en 200 (el tope de la URL de PostgREST); null si alguna lectura falla. */
async function porTandas<T>(ids: readonly (number | string)[], leer: (tanda: Array<number | string>) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[] | null> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await leer(ids.slice(i, i + 200));
    if (error) return null;
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/**
 * Las colgadas de los huecos con entreno `workoutIds` (los que no son
 * colgadas se ignoran: ya están en el índice). Lecturas planas, sin
 * embebidos. Fail-soft: si una lectura falla, vacío (esos huecos se resuelven
 * con la de referencia y su nota).
 */
export async function colgadasDeLosHuecos(supabase: SupabaseLike, workoutIds: readonly number[]): Promise<FilaDelIndice[]> {
  const ids = [...new Set(workoutIds.filter((x) => Number.isFinite(x)))];
  if (ids.length === 0) return [];
  const cols = "id, block_id, parent_workout_id";
  const raices = await porTandas<FilaColgada>(ids, (t) => supabase.from("workouts").select(cols).in("id", t).is("variation_index", null));
  if (!raices || raices.length === 0) return [];
  const hijas =
    (await porTandas<FilaColgada>(
      raices.map((r) => r.id),
      (t) => supabase.from("workouts").select(cols).in("parent_workout_id", t).is("variation_index", null),
    )) ?? [];
  const todas = [...raices.map((r) => ({ ...r, raiz: r.id })), ...hijas.map((h) => ({ ...h, raiz: h.parent_workout_id! }))];
  const bloques = await porTandas<BloqueDeColgada>([...new Set(todas.map((w) => w.block_id))], (t) =>
    supabase
      .from("workout_blocks")
      .select("id, discipline_id, zone_id, objective_id, level_id, estimated_tss, target_duration_seconds, family_id")
      .in("id", t),
  );
  if (!bloques) return [];
  const zonas = (await porTandas<{ id: number; code: string }>([...new Set(bloques.map((b) => b.zone_id))], (t) =>
    supabase.from("zones").select("id, code").in("id", t),
  )) ?? [];
  const bloque = new Map(bloques.map((b) => [b.id, b] as const));
  const zona = new Map(zonas.map((z) => [z.id, z.code] as const));
  return todas.flatMap((w): FilaDelIndice[] => {
    const b = bloque.get(w.block_id);
    if (!b) return [];
    return [
      {
        workoutId: w.id,
        disciplineId: b.discipline_id,
        zoneId: b.zone_id,
        zoneCode: zona.get(b.zone_id) ?? "",
        objectiveId: b.objective_id,
        levelId: b.level_id,
        estimatedTss: b.estimated_tss,
        targetDurationS: b.target_duration_seconds,
        variationIndex: null,
        familyId: b.family_id,
        colgadaDe: w.raiz,
      },
    ];
  });
}
