/**
 * TEMPORAL (análisis D4.4): vuelca el catálogo entero a un JSON local para poder
 * iterar el parser/medida sin golpear la BD en cada prueba.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_dump-catalog.ts <ruta.json>
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("uso: _dump-catalog.ts <ruta.json>");
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const all: unknown[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from("workouts")
      .select(
        "id, block_id, variation_index, description, structure, structure_status, workout_blocks!inner(level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    const one = (x: unknown): Record<string, unknown> | undefined =>
      (Array.isArray(x) ? x[0] : x) as Record<string, unknown> | undefined;
    for (const r of page as unknown as Array<Record<string, unknown>>) {
      const wb = one(r.workout_blocks);
      all.push({
        id: r.id,
        block_id: r.block_id,
        variation_index: r.variation_index,
        description: r.description ?? null,
        structure: r.structure,
        structure_status: r.structure_status ?? null,
        disc: one(wb?.disciplines)?.code ?? "?",
        zone: one(wb?.zones)?.code ?? "?",
        obj: one(wb?.objectives)?.code ?? "?",
        level_n: one(wb?.athlete_levels)?.n ?? 0,
      });
    }
    if (page.length < PAGE) break;
  }
  writeFileSync(out, JSON.stringify(all), "utf-8");
  console.log(`Volcadas ${all.length} filas en ${out}`);
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
