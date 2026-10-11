/**
 * scripts/backfill-hardness-metrics.ts — D4.3, backfill de las métricas de
 * dureza persistidas en `workouts` / `workout_blocks`
 * (supabase/migrations/20260802130000_workout_hardness_metrics.sql).
 *
 * Recorre TODOS los `workouts`, mide cada uno con `measureHardness` y calcula
 * su patch con `computeWorkoutHardnessPatch` (lib/workouts/hardness-metrics.ts
 * — la MISMA función pura que usa cada sitio de escritura en producción, ver
 * el informe de la tarea D4.3 para la lista completa). Escribe solo las filas
 * cuyo patch DIFIERE de lo ya persistido (workoutHardnessPatchesEqual). Al
 * final recalcula `progression_mechanic`/`hardness_span` de cada
 * `workout_blocks` tocado con `computeLadderMechanic`, usando los peldaños ya
 * frescos en memoria (no hace falta releerlos de la BD).
 *
 * IDEMPOTENTE: una segunda pasada sin cambios en `structure` no reescribe
 * nada (0 actualizaciones reportadas) — la comparación tolera el ruido de
 * punto flotante del redondeo a `numeric` de Postgres (ver
 * workoutHardnessPatchesEqual/ladderMechanicResultsEqual).
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/backfill-hardness-metrics.ts
 *
 * ⚠ AVISO — SIN `--dry-run` ESCRIBE, y ya hubo un día en que eso deshacía datos.
 *   `npm run dureza:backfill` lo lanza SIEMPRE con `--dry-run`; para escribir
 *   hay que llamarlo a mano, y solo después de leer el ensayo.
 *   El 2026-08-27 (commit 695c6d8) este backfill habría REVERTIDO 10 filas de
 *   la migración 20260827153607 (dureza_trabajo_fuera_de_zona): entrenos de
 *   puerto cuya `/bajada` es la recuperación; la migración la cuenta (240 s,
 *   densidad 0,333) y `computeWorkoutHardnessPatch` escribía descanso 0 y
 *   densidad 1,00. Por eso aquel día se usó otro script.
 *   Re-verificado el 2026-10-11 con `--dry-run`: 3.416 workouts y 475 bloques
 *   «ya al día», 0 a actualizar — hoy el patch y lo persistido coinciden. Si un
 *   ensayo vuelve a proponer cambios en filas de puerto con `/bajada`, NO
 *   aplicar sin mirar fila a fila.
 *
 * Flags:
 *   --dry-run   calcula y reporta, NO escribe nada. Por defecto SÍ escribe:
 *               a diferencia de scripts/backfill-swim-z3-levels.ts (archivo 2026-10-11-scripts-versionados), esto solo
 *               recalcula columnas DERIVADAS de datos que ya existen (no
 *               inventa contenido nuevo que el coach deba revisar antes de
 *               aplicar).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness, inferTargetZone, type HardnessMetrics } from "@/lib/workouts/hardness";
import {
  computeWorkoutHardnessPatch,
  computeLadderMechanic,
  workoutHardnessPatchesEqual,
  ladderMechanicResultsEqual,
  type WorkoutHardnessPatch,
  type LadderMechanicResult,
  type ProgressionMechanic,
} from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const PAGE_SIZE = 1000;
const WRITE_CONCURRENCY = 25;
const DRY_RUN = process.argv.includes("--dry-run");

function buildSupabaseClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
}

/** Corre `fn` sobre `items` con como máximo `limit` peticiones en vuelo a la vez. */
async function mapWithConcurrency<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) || 1 }, worker));
}

/**
 * Diagnóstico honesto de por qué una fila no es medible, PARA EL INFORME —
 * no toca lib/workouts/hardness.ts (que no expone un código de motivo). Las
 * tres causas posibles se leen directamente de sus guards de entrada.
 */
function diagnoseUnmeasurable(structure: WorkoutStructure | null, cellZone: string | undefined): string {
  if (!structure || !Array.isArray(structure.steps) || structure.steps.length === 0) {
    return "sin estructura (vacía o nula)";
  }
  if (!inferTargetZone(structure) && !cellZone) {
    return "ningún tramo declara zona objetivo (y sin zona de celda)";
  }
  return "sin unidad dominante o sin trabajo cuantificable en la zona objetivo";
}

interface WorkoutRow {
  id: number;
  block_id: number;
  variation_index: number;
  structure: unknown;
  measure_unit: string | null;
  zone_amount: number | null;
  recovery_amount: number | null;
  longest_bout: number | null;
  pieces: number | null;
  density: number | null;
  continuity: number | null;
  hardness: number | null;
  /** Sello del último cálculo. NULL = nunca calculado (≠ calculado y no medible). */
  metrics_computed_at: string | null;
}

interface BlockRow {
  id: number;
  progression_mechanic: string | null;
  hardness_span: number | null;
}

async function fetchAllWorkouts(supabase: Db): Promise<WorkoutRow[]> {
  const all: WorkoutRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("workouts")
      .select(
        "id, block_id, variation_index, structure, measure_unit, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness, metrics_computed_at",
      )
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`leyendo workouts: ${error.message}`);
    const page = (data ?? []) as unknown as WorkoutRow[];
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

async function fetchBlocksByIds(supabase: Db, ids: number[]): Promise<Map<number, BlockRow>> {
  const map = new Map<number, BlockRow>();
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    const chunk = ids.slice(i, i + PAGE_SIZE);
    const { data, error } = await supabase
      .from("workout_blocks")
      .select("id, progression_mechanic, hardness_span")
      .in("id", chunk);
    if (error) throw new Error(`leyendo workout_blocks: ${error.message}`);
    for (const row of data ?? []) map.set(row.id, row as BlockRow);
  }
  return map;
}

/**
 * block_id → código de zona de la CELDA ("Z7"). La medida lo necesita para la
 * herencia de zona de los pasos de trabajo mudos (decisión del coach
 * 2026-08-05, P0-5 — ver lib/workouts/hardness.ts, canInheritZone). Este
 * script y verify-hardness-metrics.ts DEBEN pasar la misma zona o el guard
 * reportaría desincronías fantasma.
 */
async function fetchBlockCellZones(supabase: Db): Promise<Map<number, string>> {
  const { data: zoneRows, error: zErr } = await supabase.from("zones").select("id, code");
  if (zErr) throw new Error(`leyendo zones: ${zErr.message}`);
  const zoneCode = new Map<number, string>();
  for (const z of zoneRows ?? []) zoneCode.set(z.id, z.code);

  const map = new Map<number, string>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("workout_blocks")
      .select("id, zone_id")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`leyendo workout_blocks (zonas): ${error.message}`);
    const page = data ?? [];
    for (const b of page) {
      const code = b.zone_id != null ? zoneCode.get(b.zone_id) : undefined;
      if (code) map.set(b.id, code);
    }
    if (page.length < PAGE_SIZE) break;
  }
  return map;
}

async function main() {
  const supabase = buildSupabaseClient();

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log(`BACKFILL DE MÉTRICAS DE DUREZA (D4.3) — modo: ${DRY_RUN ? "DRY RUN (no escribe nada)" : "APPLY"}`);
  console.log("═══════════════════════════════════════════════════════════════════════");

  const workouts = await fetchAllWorkouts(supabase);
  const cellZones = await fetchBlockCellZones(supabase);
  console.log(`\nWorkouts leídos: ${workouts.length} · zonas de celda: ${cellZones.size}`);

  let measurableCount = 0;
  const unmeasurableReasons = new Map<string, number>();
  const workoutUpdates: Array<{ id: number; patch: WorkoutHardnessPatch }> = [];
  let workoutsAlreadyInSync = 0;

  // block_id -> peldaños (variation_index + measureHardness fresco) — para
  // recalcular la mecánica de escalera SIN releer nada de la BD.
  const byBlock = new Map<number, Array<{ variationIndex: number; metrics: HardnessMetrics }>>();

  for (const row of workouts) {
    const structure = row.structure as WorkoutStructure | null;
    const cellZone = cellZones.get(row.block_id);
    const metrics = measureHardness(structure, { cellZone });
    const patch = computeWorkoutHardnessPatch(structure, { cellZone });

    if (metrics.measurable) {
      measurableCount++;
    } else {
      const reason = diagnoseUnmeasurable(structure, cellZone);
      unmeasurableReasons.set(reason, (unmeasurableReasons.get(reason) ?? 0) + 1);
    }

    const current = {
      measure_unit: row.measure_unit as "s" | "m" | null,
      zone_amount: row.zone_amount,
      recovery_amount: row.recovery_amount,
      longest_bout: row.longest_bout,
      pieces: row.pieces,
      density: row.density,
      continuity: row.continuity,
      hardness: row.hardness,
    };
    // OJO: los valores pueden coincidir y AUN ASÍ haber que escribir. Una fila
    // nunca calculada tiene las 8 columnas en NULL, exactamente igual que una
    // calculada y NO medible — pero la primera tiene `metrics_computed_at`
    // NULL. Si solo se comparan los valores, esas filas se dan por hechas, no
    // se sella nunca la fecha, y el guardián las reporta PENDIENTES de por
    // vida (483 en la primera pasada). El sello es parte del estado.
    const neverStamped = row.metrics_computed_at === null;
    if (!neverStamped && workoutHardnessPatchesEqual(current, patch)) {
      workoutsAlreadyInSync++;
    } else {
      workoutUpdates.push({ id: row.id, patch });
    }

    const list = byBlock.get(row.block_id) ?? [];
    list.push({ variationIndex: row.variation_index, metrics });
    byBlock.set(row.block_id, list);
  }

  console.log(`Medibles: ${measurableCount} / ${workouts.length}`);
  console.log(`No medibles: ${workouts.length - measurableCount}`);
  for (const [reason, count] of [...unmeasurableReasons].sort((a, b) => b[1] - a[1])) {
    console.log(`  · ${reason}: ${count}`);
  }
  console.log(`\nYa al día: ${workoutsAlreadyInSync} · a actualizar: ${workoutUpdates.length}`);

  if (!DRY_RUN && workoutUpdates.length > 0) {
    console.log(`\nEscribiendo ${workoutUpdates.length} workouts (concurrencia ${WRITE_CONCURRENCY})...`);
    let written = 0;
    let failed = 0;
    await mapWithConcurrency(workoutUpdates, WRITE_CONCURRENCY, async ({ id, patch }) => {
      const { error } = await supabase.from("workouts").update(patch).eq("id", id);
      if (error) {
        failed++;
        console.error(`  ✗ workout ${id}: ${error.message}`);
      } else {
        written++;
      }
    });
    console.log(`Workouts escritos: ${written} · fallidos: ${failed}`);
  }

  /* ── Mecánica de escalera por block ────────────────────────────────────── */
  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("MECÁNICA DE ESCALERA POR BLOCK");
  console.log("───────────────────────────────────────────────────────────────────────");

  const blockIds = [...byBlock.keys()];
  const currentBlocks = await fetchBlocksByIds(supabase, blockIds);

  let blocksWithMechanic = 0;
  let blocksNullNotEnoughRungs = 0;
  const blockUpdates: Array<{ id: number; progression_mechanic: ProgressionMechanic | null; hardness_span: number | null }> = [];
  let blocksAlreadyInSync = 0;

  for (const [blockId, peldanos] of byBlock) {
    const ordered = [...peldanos]
      .sort((a, b) => a.variationIndex - b.variationIndex)
      .map((p) => p.metrics);
    const result = computeLadderMechanic(ordered);
    if (result) blocksWithMechanic++;
    else blocksNullNotEnoughRungs++;

    const stored = currentBlocks.get(blockId);
    const currentResult: LadderMechanicResult | null =
      stored?.progression_mechanic != null && stored?.hardness_span != null
        ? { mechanic: stored.progression_mechanic as ProgressionMechanic, hardnessSpan: stored.hardness_span }
        : null;

    if (ladderMechanicResultsEqual(currentResult, result)) {
      blocksAlreadyInSync++;
    } else {
      blockUpdates.push({
        id: blockId,
        progression_mechanic: result?.mechanic ?? null,
        hardness_span: result?.hardnessSpan ?? null,
      });
    }
  }

  console.log(`Blocks tocados (con >=1 peldaño): ${byBlock.size}`);
  console.log(`  · con mecánica calculada (>=2 peldaños medibles): ${blocksWithMechanic}`);
  console.log(`  · sin mecánica (0-1 peldaños medibles): ${blocksNullNotEnoughRungs}`);
  console.log(`Ya al día: ${blocksAlreadyInSync} · a actualizar: ${blockUpdates.length}`);

  if (!DRY_RUN && blockUpdates.length > 0) {
    console.log(`\nEscribiendo ${blockUpdates.length} workout_blocks...`);
    let written = 0;
    let failed = 0;
    await mapWithConcurrency(blockUpdates, WRITE_CONCURRENCY, async ({ id, progression_mechanic, hardness_span }) => {
      const { error } = await supabase
        .from("workout_blocks")
        .update({ progression_mechanic, hardness_span })
        .eq("id", id);
      if (error) {
        failed++;
        console.error(`  ✗ block ${id}: ${error.message}`);
      } else {
        written++;
      }
    });
    console.log(`Blocks escritos: ${written} · fallidos: ${failed}`);
  }

  console.log("\n═══════════════════════════════════════════════════════════════════════");
  console.log(DRY_RUN ? "DRY RUN — nada se ha escrito. Relanza sin --dry-run para aplicar." : "HECHO.");
  console.log("═══════════════════════════════════════════════════════════════════════\n");
}

main().catch((err) => {
  console.error("\nError fatal:", err);
  process.exit(1);
});
