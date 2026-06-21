/**
 * Vuelca generaciones REALES (config de prod) junto a la versión del coach, para
 * juicio manual (Opus) sin ruido de LLM-judge.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/dump-generations.ts
 */

import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { generateColumnProposal, generateLadderProposal } from "@/lib/ai/catalog-generators";
import type { DisciplineCode } from "@/lib/workouts/parser";

function sb(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

async function fetchColumn(c: SupabaseClient<Database>, disc: string, zone: string, obj: string) {
  const { data } = await c
    .from("workout_blocks")
    .select(
      "athlete_levels!inner(n), disciplines!inner(code), zones!inner(code), objectives!inner(code), workouts(description, variation_index)",
    )
    .eq("disciplines.code", disc)
    .eq("zones.code", zone)
    .eq("objectives.code", obj);
  const byLevel = new Map<number, { base: string; ladder: Array<{ idx: number; text: string }> }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const r of (data ?? []) as any[]) {
    const n = (Array.isArray(r.athlete_levels) ? r.athlete_levels[0] : r.athlete_levels)?.n;
    const ws = (Array.isArray(r.workouts) ? r.workouts : [])
      .map((w: any) => ({ idx: w.variation_index, text: (w.description ?? "").trim() }))
      .filter((w: any) => w.text)
      .sort((a: any, b: any) => a.idx - b.idx);
    if (n) byLevel.set(n, { base: ws[0]?.text ?? "", ladder: ws });
  }
  return byLevel;
}

async function main() {
  const c = sb();

  // ---- COLUMNA: carrera Z4 desarrollo_habilidad ----
  console.log("\n████████ COLUMNA · carrera Z4 desarrollo_habilidad (modelo: gpt-5-mini) ████████");
  const col = await fetchColumn(c, "carrera", "Z4", "desarrollo_habilidad");
  const max = col.get(10)?.base ?? "";
  console.log(`N10 (ancla dada): ${max}\n`);
  const colGen = await generateColumnProposal(c, {
    discipline_code: "carrera",
    zone_code: "Z4",
    objective_code: "desarrollo_habilidad",
    max_text: max,
  });
  const genByLevel = new Map(colGen.levels.map((l) => [l.level_n, l.text]));
  console.log("Nivel | REAL coach                         | GENERADO IA");
  for (let n = 1; n <= 9; n++) {
    console.log(`N${n.toString().padEnd(2)} | ${(col.get(n)?.base ?? "(vacío)").padEnd(34)} | ${genByLevel.get(n) ?? "(falta)"}`);
  }
  console.log(`\nrationale: ${colGen.rationale}`);

  // ---- ESCALERAS ----
  const ladders: Array<[DisciplineCode, string, string, number]> = [
    ["carrera", "Z4", "desarrollo_habilidad", 10],
    ["natacion", "Z6", "desarrollo_habilidad", 10],
  ];
  for (const [disc, zone, obj, level] of ladders) {
    console.log(`\n████████ ESCALERA · ${disc} ${zone} ${obj} N${level} (modelo: gpt-5) ████████`);
    const column = await fetchColumn(c, disc, zone, obj);
    const cell = column.get(level);
    if (!cell) {
      console.log("(celda sin datos)");
      continue;
    }
    const target = cell.ladder[0]?.text ?? cell.base;
    console.log(`Referencia (peldaño 1): ${target}\n`);
    const gen = await generateLadderProposal(
      c,
      {
        discipline_code: disc,
        zone_code: zone,
        objective_code: obj,
        level_n: level,
        target_text: target,
      },
      { modelId: process.env.LADDER_MODEL || undefined, timeoutMs: 150_000 },
    );
    const genByP = new Map(gen.peldanos.map((p) => [p.peldano, p.text]));
    const maxP = Math.max(cell.ladder.length, ...gen.peldanos.map((p) => p.peldano));
    console.log("Peld | REAL coach                              | GENERADO IA");
    for (let p = 1; p <= maxP; p++) {
      const real = cell.ladder.find((w) => w.idx === p)?.text ?? "—";
      console.log(`P${p.toString().padEnd(2)} | ${real.padEnd(40)} | ${genByP.get(p) ?? "—"}`);
    }
    console.log(`\nrationale: ${gen.rationale}`);
  }
  console.log("\nDump completado.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
