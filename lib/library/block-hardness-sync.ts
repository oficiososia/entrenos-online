/**
 * Sincroniza `workout_blocks.progression_mechanic` / `hardness_span` (D4.3,
 * migración 20260802121122_workout_hardness_metrics.sql) tras escribir los
 * peldaños (`workouts`) de un block.
 *
 * `syncBlockLadderMechanic` relee TODOS los peldaños del block (ordenados por
 * `variation_index`), mide cada uno con `measureHardness` y delega la
 * clasificación en `computeLadderMechanic` (lib/workouts/hardness-metrics.ts —
 * la misma función pura que usa el backfill). Es BEST-EFFORT a propósito,
 * mismo patrón que `generateAllVariations` en propagate-family.ts: si algo
 * falla (red, una tabla que en un entorno de test no soporta `.update()`,
 * etc.) se registra y NO se propaga — la escritura primaria (el/los peldaños)
 * ya se hizo y no debe deshacerse porque el AGREGADO derivado no pudo
 * refrescarse. `scripts/verify-hardness-metrics.ts` es la red que detecta si
 * algún block se queda desincronizado de verdad.
 *
 * Quién la llama: lib/library/catalog-cell-core.ts (upsertCellCore,
 * upsertCellWithStructureCore, setLadderCore, applySwimVariationCore) y
 * lib/library/propagate-family.ts, una vez por block tocado — nunca dentro
 * del bucle de escritura de CADA peldaño individual, para no multiplicar
 * lecturas. `upsertCellsBatchCore` (fill-down de hasta 400 celdas) y los
 * caminos que crean un block NUEVO de un solo peldaño (createBlockFromSegment,
 * el RPC create_workout_and_assign) deliberadamente NO la llaman: con 0-1
 * peldaños `computeLadderMechanic` siempre da `null` — ver el informe de la
 * tarea D4.3 para el detalle de qué sitios la usan y cuáles no.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness } from "@/lib/workouts/hardness";
import { computeLadderMechanic } from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

/**
 * Relee los peldaños de `blockId`, recalcula la mecánica dominante de la
 * escalera y actualiza `workout_blocks.progression_mechanic`/`hardness_span`.
 * Nunca lanza — los errores se registran y se tragan (ver cabecera).
 */
export async function syncBlockLadderMechanic(supabase: Db, blockId: number): Promise<void> {
  try {
    // Solo la ESPINA: `progression_mechanic`/`hardness_span` describen la
    // escalera del coach. Una alternativa colgada (variation_index NULL,
    // migración 20260804193000) no es un peldaño y no debe teñir ni la
    // mecánica ni el recorrido que colorea el mapa de calor.
    const { data: peldanos, error } = await supabase
      .from("workouts")
      .select("structure")
      .eq("block_id", blockId)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true });

    if (error) {
      console.error(`[syncBlockLadderMechanic] no se pudieron leer los peldaños del block ${blockId}:`, error.message);
      return;
    }

    const metrics = (peldanos ?? []).map((p) =>
      measureHardness(p.structure as WorkoutStructure | null),
    );
    const result = computeLadderMechanic(metrics);

    const { error: updateError } = await supabase
      .from("workout_blocks")
      .update({
        progression_mechanic: result?.mechanic ?? null,
        hardness_span: result?.hardnessSpan ?? null,
      })
      .eq("id", blockId);

    if (updateError) {
      console.error(`[syncBlockLadderMechanic] no se pudo actualizar el block ${blockId}:`, updateError.message);
    }
  } catch (err) {
    // Best-effort: la escritura primaria de los peldaños ya ocurrió; no la
    // deshacemos porque este agregado derivado no pudo refrescarse.
    console.error(`[syncBlockLadderMechanic] fallo inesperado sincronizando el block ${blockId}:`, err);
  }
}
