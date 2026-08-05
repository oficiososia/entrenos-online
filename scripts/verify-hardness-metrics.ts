/**
 * scripts/verify-hardness-metrics.ts — D4.3, GUARD anti-obsolescencia de las
 * métricas de dureza persistidas en `workouts` / `workout_blocks`
 * (supabase/migrations/20260802130000_workout_hardness_metrics.sql).
 *
 * Recorre TODOS los `workouts` y `workout_blocks`, recalcula sus métricas
 * desde `structure` con las MISMAS funciones puras que usa cada sitio de
 * escritura (lib/workouts/hardness-metrics.ts) y compara contra lo
 * persistido. Es la red que detecta un camino de escritura que dejó de
 * recalcular en silencio, o una edición manual de la BD que dejó una fila
 * desincronizada de su `structure` actual.
 *
 * Tres categorías de fila, NO se confunden entre sí:
 *   - EN SÍNCRO        — lo persistido coincide con el recálculo fresco.
 *   - PENDIENTE        — `metrics_computed_at IS NULL` (workouts) o ambas
 *                        columnas NULL en un block que aún no tiene mecánica
 *                        calculable: fila anterior al backfill, esperado
 *                        hasta que corra scripts/backfill-hardness-metrics.ts.
 *   - DESINCRONIZADA   — YA se calculó (o el recálculo esperaría algo
 *                        distinto de lo persistido) y NO coincide: esto es el
 *                        fallo silencioso que este guard existe para atrapar.
 *
 * NO escribe nada (solo lee y compara). Para corregir una desincronía,
 * relanza scripts/backfill-hardness-metrics.ts.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/verify-hardness-metrics.ts
 *
 * Exit code 1 si hay alguna fila DESINCRONIZADA (0 si solo hay PENDIENTES o
 * ninguna discrepancia) — pensado para poder engancharlo a CI más adelante.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { measureHardness, type HardnessMetrics } from "@/lib/workouts/hardness";
import {
  computeWorkoutHardnessPatch,
  computeLadderMechanic,
  workoutHardnessPatchesEqual,
  ladderMechanicResultsEqual,
  type LadderMechanicResult,
  type ProgressionMechanic,
} from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

type Db = SupabaseClient<Database>;

const PAGE_SIZE = 1000;
const MAX_SAMPLES = 20;

function buildSupabaseClient(): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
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

async function fetchAllBlocks(supabase: Db): Promise<BlockRow[]> {
  const all: BlockRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("workout_blocks")
      .select("id, progression_mechanic, hardness_span")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`leyendo workout_blocks: ${error.message}`);
    const page = data ?? [];
    all.push(...(page as BlockRow[]));
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

/**
 * block_id → código de zona de la CELDA. El recálculo fresco DEBE medir con
 * la misma zona de celda que los caminos de escritura y el backfill
 * (herencia de zona de los pasos mudos — decisión del coach 2026-08-05,
 * P0-5, ver lib/workouts/hardness.ts): si este guard midiera a secas,
 * reportaría desincronía fantasma en cada fila que heredó zona.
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

/** Columnas que difieren entre lo persistido y el recálculo fresco (para el informe). */
function diffFields(
  current: { measure_unit: string | null; zone_amount: number | null; recovery_amount: number | null; longest_bout: number | null; pieces: number | null; density: number | null; continuity: number | null; hardness: number | null },
  fresh: ReturnType<typeof computeWorkoutHardnessPatch>,
): string[] {
  const eps = 1e-9;
  const numDiff = (a: number | null, b: number | null) => (a === null || b === null ? a !== b : Math.abs(a - b) > eps);
  const out: string[] = [];
  if (current.measure_unit !== fresh.measure_unit) out.push("measure_unit");
  if (numDiff(current.zone_amount, fresh.zone_amount)) out.push("zone_amount");
  if (numDiff(current.recovery_amount, fresh.recovery_amount)) out.push("recovery_amount");
  if (numDiff(current.longest_bout, fresh.longest_bout)) out.push("longest_bout");
  if (numDiff(current.pieces, fresh.pieces)) out.push("pieces");
  if (numDiff(current.density, fresh.density)) out.push("density");
  if (numDiff(current.continuity, fresh.continuity)) out.push("continuity");
  if (numDiff(current.hardness, fresh.hardness)) out.push("hardness");
  return out;
}

async function main() {
  const supabase = buildSupabaseClient();

  console.log("═══════════════════════════════════════════════════════════════════════");
  console.log("GUARD ANTI-OBSOLESCENCIA — métricas de dureza (D4.3)");
  console.log("═══════════════════════════════════════════════════════════════════════");

  const workouts = await fetchAllWorkouts(supabase);
  const blocks = await fetchAllBlocks(supabase);
  const cellZones = await fetchBlockCellZones(supabase);
  console.log(`\nWorkouts: ${workouts.length} · workout_blocks: ${blocks.length}`);

  /* ── 1. Workouts: lo persistido vs. measureHardness(structure) fresco ──── */
  let inSync = 0;
  let pending = 0;
  const mismatches: Array<{ id: number; block_id: number; fields: string[] }> = [];

  const byBlock = new Map<number, Array<{ variationIndex: number; metrics: HardnessMetrics }>>();

  for (const row of workouts) {
    const structure = row.structure as WorkoutStructure | null;
    const cellZone = cellZones.get(row.block_id);
    const metrics = measureHardness(structure, { cellZone });
    const fresh = computeWorkoutHardnessPatch(structure, { cellZone });

    if (row.metrics_computed_at == null) {
      pending++;
    } else {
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
      if (workoutHardnessPatchesEqual(current, fresh)) {
        inSync++;
      } else {
        mismatches.push({ id: row.id, block_id: row.block_id, fields: diffFields(current, fresh) });
      }
    }

    const list = byBlock.get(row.block_id) ?? [];
    list.push({ variationIndex: row.variation_index, metrics });
    byBlock.set(row.block_id, list);
  }

  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("WORKOUTS");
  console.log("───────────────────────────────────────────────────────────────────────");
  console.log(`En sincro:      ${inSync}`);
  console.log(`Pendientes:     ${pending}  (metrics_computed_at NULL — corre el backfill)`);
  console.log(`Desincronizados: ${mismatches.length}`);
  for (const m of mismatches.slice(0, MAX_SAMPLES)) {
    console.log(`  ✗ workout ${m.id} (block ${m.block_id}): ${m.fields.join(", ")}`);
  }
  if (mismatches.length > MAX_SAMPLES) {
    console.log(`  … y ${mismatches.length - MAX_SAMPLES} más.`);
  }

  /* ── 2. Blocks: mecánica dominante esperada vs. persistida ──────────────── */
  let blocksInSync = 0;
  const blockMismatches: Array<{ id: number; expected: LadderMechanicResult | null; stored: LadderMechanicResult | null }> = [];

  for (const block of blocks) {
    const peldanos = byBlock.get(block.id) ?? [];
    const ordered = [...peldanos].sort((a, b) => a.variationIndex - b.variationIndex).map((p) => p.metrics);
    const expected = computeLadderMechanic(ordered);

    const stored: LadderMechanicResult | null =
      block.progression_mechanic != null && block.hardness_span != null
        ? { mechanic: block.progression_mechanic as ProgressionMechanic, hardnessSpan: block.hardness_span }
        : null;

    if (ladderMechanicResultsEqual(expected, stored)) {
      blocksInSync++;
    } else {
      blockMismatches.push({ id: block.id, expected, stored });
    }
  }

  console.log("\n───────────────────────────────────────────────────────────────────────");
  console.log("WORKOUT_BLOCKS — mecánica dominante de la escalera");
  console.log("───────────────────────────────────────────────────────────────────────");
  console.log(`En sincro:       ${blocksInSync}`);
  console.log(`Desincronizados: ${blockMismatches.length}`);
  for (const m of blockMismatches.slice(0, MAX_SAMPLES)) {
    const fmt = (r: LadderMechanicResult | null) => (r ? `${r.mechanic} (span ${r.hardnessSpan.toFixed(3)})` : "NULL");
    console.log(`  ✗ block ${m.id}: persistido=${fmt(m.stored)} · esperado=${fmt(m.expected)}`);
  }
  if (blockMismatches.length > MAX_SAMPLES) {
    console.log(`  … y ${blockMismatches.length - MAX_SAMPLES} más.`);
  }

  const hasDrift = mismatches.length > 0 || blockMismatches.length > 0;

  console.log("\n═══════════════════════════════════════════════════════════════════════");
  if (hasDrift) {
    console.log(
      `DESINCRONÍA DETECTADA: ${mismatches.length} workouts + ${blockMismatches.length} blocks. Relanza scripts/backfill-hardness-metrics.ts.`,
    );
  } else if (pending > 0) {
    console.log(`Sin desincronías. ${pending} workouts siguen PENDIENTES del backfill inicial.`);
  } else {
    console.log("Todo en sincro. Sin desincronías ni pendientes.");
  }
  console.log("═══════════════════════════════════════════════════════════════════════\n");

  process.exit(hasDrift ? 1 : 0);
}

main().catch((err) => {
  console.error("\nError fatal:", err);
  process.exit(1);
});
