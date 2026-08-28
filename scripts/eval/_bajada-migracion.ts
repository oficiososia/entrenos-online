/**
 * GENERA la migración que devuelve a las 10 filas de puerto el valor que la
 * fórmula VIVA calcula — el que la migración del reparto de la rampa
 * (20260824183458) ya les había escrito y que 20260827153607 pisó al aplicarse
 * DESPUÉS con valores calculados ANTES.
 *
 * SOLO LECTURA: imprime SQL por stdout, no escribe en la base.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_bajada-migracion.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const IDS = [677, 745, 813, 881, 949, 1017, 1085, 1153, 1221, 1304];

const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function main() {
  const { data, error } = await db
    .from("workouts")
    .select(
      "id, block_id, variation_index, description, structure, zone_amount, recovery_amount, longest_bout, pieces, density, continuity, hardness",
    )
    .in("id", IDS)
    .order("id");
  if (error) throw new Error(error.message);

  const { data: bloques } = await db.from("workout_blocks").select("id, zone_id, athlete_levels!inner(n)");
  const { data: zonas } = await db.from("zones").select("id, code");
  const zc = new Map((zonas ?? []).map((z) => [z.id, z.code]));
  const meta = new Map(
    (bloques ?? []).map((b) => {
      const lv = Array.isArray(b.athlete_levels) ? b.athlete_levels[0] : b.athlete_levels;
      return [b.id, { zona: b.zone_id != null ? zc.get(b.zone_id) : undefined, n: (lv as { n: number } | null)?.n }];
    }),
  );

  console.log("-- IDA");
  for (const r of data ?? []) {
    const m = meta.get(r.block_id);
    const p = computeWorkoutHardnessPatch(r.structure as WorkoutStructure | null, { cellZone: m?.zona });
    console.log(
      `-- ciclismo·${m?.zona}·desarrollo_habilidad·N${m?.n}  recup ${r.recovery_amount}→${p.recovery_amount} · dens ${Number(r.density).toFixed(4)}→${p.density?.toFixed(4)} · dureza ${Number(r.hardness).toFixed(4)}→${p.hardness?.toFixed(4)}  «${r.description}»`,
    );
    console.log(
      `update public.workouts set recovery_amount = ${p.recovery_amount}, density = ${p.density}, metrics_computed_at = now()\n` +
        `  where id = ${r.id} and (abs(coalesce(recovery_amount, -1) - ${p.recovery_amount}) > 1e-6 or abs(coalesce(density, -1) - ${p.density}) > 1e-9);`,
    );
  }
  console.log("\n-- VUELTA ATRAS (los valores de HOY, los que 20260827153607 dejo)");
  for (const r of data ?? []) {
    console.log(
      `update public.workouts set recovery_amount = ${r.recovery_amount}, density = ${r.density} where id = ${r.id};`,
    );
  }
  console.log("\n-- lo que NO se mueve en ninguna de las 10:");
  for (const r of data ?? []) {
    const m = meta.get(r.block_id);
    const p = computeWorkoutHardnessPatch(r.structure as WorkoutStructure | null, { cellZone: m?.zona });
    const igual =
      r.zone_amount === p.zone_amount &&
      r.longest_bout === p.longest_bout &&
      r.pieces === p.pieces &&
      Math.abs(Number(r.continuity) - (p.continuity ?? -1)) < 1e-9 &&
      Math.abs(Number(r.hardness) - (p.hardness ?? -1)) < 1e-9;
    console.log(
      `--   ${r.id}: zona ${r.zone_amount}=${p.zone_amount} · larg ${r.longest_bout}=${p.longest_bout} · piezas ${r.pieces}=${p.pieces} · cont ${Number(r.continuity).toFixed(4)}=${p.continuity?.toFixed(4)} · dureza ${Number(r.hardness).toFixed(4)}=${p.hardness?.toFixed(4)}  ${igual ? "IDENTICO" : "<< CAMBIA"}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
