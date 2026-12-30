/**
 * Integration test de la ruta de ESCRITURA del catálogo (catalog-cell-core),
 * round-trip real contra la BD con service-role, sobre CELDAS VACÍAS (Z1/Z2)
 * para no chocar con el catálogo real. Deja la BD limpia al final.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/catalog-actions-integration.ts
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  escribirPeldanoCore,
  upsertCellsBatchCore,
  clearCellCore,
  clearCellsBatchCore,
  setLadderCore,
  resolveCellIds,
  type CellCoord,
} from "@/lib/library/catalog-cell-core";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`);
  }
}

function buildClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

/** Lee el estado de una celda: block id + workouts (idx, desc). null si vacía. */
async function getCell(sb: SupabaseClient<Database>, coord: CellCoord) {
  const r = await resolveCellIds(sb, coord);
  if (!r.ok) throw new Error(r.error);
  const { data: block } = await sb
    .from("workout_blocks")
    .select("id, target_volume_meters, target_duration_seconds")
    .eq("discipline_id", r.ids.discipline_id)
    .eq("zone_id", r.ids.zone_id)
    .eq("objective_id", r.ids.objective_id)
    .eq("level_id", r.ids.level_id)
    .maybeSingle();
  if (!block) return null;
  const { data: workouts } = await sb
    .from("workouts")
    .select("variation_index, description")
    .eq("block_id", block.id)
    .order("variation_index");
  return { block, workouts: workouts ?? [] };
}

async function main() {
  const sb = buildClient();

  const { data: coach } = await sb.from("profiles").select("id").eq("role", "coach").single();
  if (!coach) throw new Error("No hay coach en profiles");
  const userId = coach.id;

  // Celdas VACÍAS para el test (Z1/Z2 están vacías en el catálogo real).
  const A: CellCoord = { discipline_code: "carrera", zone_code: "Z1", objective_code: "desarrollo_activar", level_n: 1 };
  const B: CellCoord = { discipline_code: "carrera", zone_code: "Z1", objective_code: "desarrollo_activar", level_n: 2 };
  const C: CellCoord = { discipline_code: "carrera", zone_code: "Z1", objective_code: "desarrollo_habilidad", level_n: 1 };
  const L: CellCoord = { discipline_code: "carrera", zone_code: "Z2", objective_code: "desarrollo_activar", level_n: 1 };
  const all = [A, B, C, L];

  // Pre-condición: deben estar vacías. Si no, abortar (no tocar datos reales).
  console.log("Pre-check: celdas de test vacías…");
  for (const c of all) {
    const cur = await getCell(sb, c);
    if (cur) {
      console.error(`ABORTADO: la celda ${c.zone_code}/${c.objective_code}/N${c.level_n} NO está vacía.`);
      process.exit(1);
    }
  }
  console.log("OK, vacías.\n");

  try {
    // 1) escribir el peldaño 1 de una celda vacía
    console.log("1) escribirPeldanoCore (crear)");
    const u1 = await escribirPeldanoCore(sb, userId, A, 1, "4x400Z4 r=1'", "coach_authored");
    check("ok", u1.ok);
    const a1 = await getCell(sb, A);
    check("bloque creado", !!a1);
    check("variación base = notación", a1?.workouts[0]?.description === "4x400Z4 r=1'");
    check("target_volume derivado (1600m)", a1?.block.target_volume_meters === 1600);

    // 2) el mismo peldaño otra vez (editar) → no duplica, actualiza
    console.log("2) escribirPeldanoCore (editar)");
    await escribirPeldanoCore(sb, userId, A, 1, "6x400Z4 r=1'", "coach_authored");
    const a2 = await getCell(sb, A);
    check("descripción actualizada", a2?.workouts[0]?.description === "6x400Z4 r=1'");
    check("sigue 1 sola variación", a2?.workouts.length === 1);
    check("target recalculado (2400m)", a2?.block.target_volume_meters === 2400);

    // 3) batch (fill-down / paste)
    console.log("3) upsertCellsBatchCore");
    const ub = await upsertCellsBatchCore(sb, userId, "carrera", [
      { zone_code: "Z1", objective_code: "desarrollo_activar", level_n: 2, text: "5x400Z4 r=1'" },
      { zone_code: "Z1", objective_code: "desarrollo_habilidad", level_n: 1, text: "8x200Z4 r=30\"" },
    ], "coach_authored");
    check("ok", ub.ok && ub.data.count === 2);
    check("celda B creada", !!(await getCell(sb, B)));
    check("celda C creada", !!(await getCell(sb, C)));

    // 4) setLadder (peldaños)
    console.log("4) setLadderCore");
    const sl = await setLadderCore(sb, userId, L, [
      { peldano: 1, text: "8x200Z4 r=30\"" },
      { peldano: 2, text: "4x400Z4 r=1'" },
      { peldano: 3, text: "1600Z4" },
    ], "coach_authored");
    check("ok", sl.ok && sl.data.count === 3);
    const lcell = await getCell(sb, L);
    check("3 peldaños escritos", lcell?.workouts.length === 3);
    check("variation_index 1..3 ordenados", JSON.stringify(lcell?.workouts.map((w) => w.variation_index)) === "[1,2,3]");

    // 5) clear (lote + individual)
    console.log("5) clearCellsBatchCore + clearCellCore");
    const cb = await clearCellsBatchCore(sb, "carrera", [
      { zone_code: "Z1", objective_code: "desarrollo_activar", level_n: 2 },
      { zone_code: "Z1", objective_code: "desarrollo_habilidad", level_n: 1 },
    ]);
    check("batch clear ok", cb.ok && cb.data.count === 2);
    await clearCellCore(sb, A);
    await clearCellCore(sb, L);
    check("A vaciada", !(await getCell(sb, A)));
    check("L vaciada (peldaños borrados en cascada)", !(await getCell(sb, L)));
  } finally {
    // Cleanup defensivo: asegurar que todo queda limpio.
    for (const c of all) await clearCellCore(sb, c);
  }

  console.log(`\nRESULTADO: ${pass} ✓ / ${fail} ✗`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
