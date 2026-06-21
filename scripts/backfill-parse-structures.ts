/**
 * Backfill: re-parsea TODAS las descripciones (peldaños) con el parser actual,
 * actualiza workouts.structure + structure_status, y recalcula los targets de
 * cada bloque a partir de su variación base (variation_index=1).
 *
 *   npx dotenvx run -f .env.local -- npx tsx scripts/backfill-parse-structures.ts
 *
 * Requiere SUPABASE_SERVICE_ROLE_KEY (write masivo, salta RLS). Idempotente.
 */

import { createClient } from "@supabase/supabase-js";
import { parseWorkoutDescription, type DisciplineCode } from "../lib/workouts/parser";
import { summarizeWorkload } from "../lib/workouts/progression";
import { isValidStructure } from "../lib/workouts/structure";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

function deriveTargets(s: { total_distance_m: number; total_duration_s: number }) {
  return {
    target_volume_meters: s.total_distance_m > 0 ? Math.round(s.total_distance_m) : null,
    target_duration_seconds:
      s.total_distance_m === 0 && s.total_duration_s > 0 ? Math.round(s.total_duration_s) : null,
  };
}

async function chunked<T>(items: T[], size: number, fn: (batch: T[]) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await fn(items.slice(i, i + size));
    process.stdout.write(`\r  ${Math.min(i + size, items.length)}/${items.length}`);
  }
  process.stdout.write("\n");
}

async function main() {
  if (!serviceKey) {
    console.error(
      "FALTA SUPABASE_SERVICE_ROLE_KEY. Claves SUPABASE_* disponibles:",
      Object.keys(process.env).filter((k) => /SUPABASE/i.test(k)),
    );
    process.exit(1);
  }
  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 1. Traer todos los workouts con disciplina del bloque.
  type Row = {
    id: number;
    block_id: number;
    variation_index: number;
    description: string | null;
    disc: DisciplineCode;
  };
  const rows: Row[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await sb
      .from("workouts")
      .select("id, block_id, variation_index, description, workout_blocks!inner(disciplines!inner(code))")
      .range(from, from + page - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const r of data as any[]) {
      rows.push({
        id: r.id,
        block_id: r.block_id,
        variation_index: r.variation_index,
        description: r.description,
        disc: r.workout_blocks?.disciplines?.code,
      });
    }
    if (data.length < page) break;
  }
  console.log(`Workouts: ${rows.length}`);

  // 2. Parsear cada workout y preparar updates.
  const stats = { parsed: 0, partial: 0, unparsed: 0 };
  const workoutUpdates: Array<{ id: number; structure: unknown; structure_status: string }> = [];
  const baseStructureByBlock = new Map<number, unknown>();

  for (const r of rows) {
    const desc = (r.description ?? "").trim();
    if (!desc || !r.disc) {
      workoutUpdates.push({ id: r.id, structure: null, structure_status: "unparsed" });
      stats.unparsed++;
      continue;
    }
    const res = parseWorkoutDescription(desc, r.disc);
    const structure = res.structure && isValidStructure(res.structure) ? res.structure : null;
    workoutUpdates.push({ id: r.id, structure, structure_status: res.status });
    stats[res.status]++;
    if (r.variation_index === 1 && structure) baseStructureByBlock.set(r.block_id, structure);
  }
  console.log("Parseo:", stats);

  // 3. Update workouts (uno a uno, en lotes con concurrencia).
  console.log("Actualizando workouts.structure / structure_status…");
  await chunked(workoutUpdates, 50, async (batch) => {
    await Promise.all(
      batch.map((u) =>
        sb
          .from("workouts")
          .update({ structure: u.structure, structure_status: u.structure_status })
          .eq("id", u.id),
      ),
    );
  });

  // 4. Recalcular targets de cada bloque desde su variación base.
  const blockUpdates: Array<{
    id: number;
    target_volume_meters: number | null;
    target_duration_seconds: number | null;
  }> = [];
  for (const [blockId, structure] of baseStructureByBlock) {
    const summary = summarizeWorkload(structure as any);
    const { target_volume_meters, target_duration_seconds } = deriveTargets(summary);
    blockUpdates.push({ id: blockId, target_volume_meters, target_duration_seconds });
  }
  console.log(`Actualizando targets de ${blockUpdates.length} bloques…`);
  await chunked(blockUpdates, 50, async (batch) => {
    await Promise.all(
      batch.map((b) =>
        sb
          .from("workout_blocks")
          .update({
            target_volume_meters: b.target_volume_meters,
            target_duration_seconds: b.target_duration_seconds,
          })
          .eq("id", b.id),
      ),
    );
  });

  console.log("Backfill completado.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
