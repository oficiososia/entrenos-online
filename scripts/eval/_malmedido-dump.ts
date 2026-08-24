/**
 * VOLCADO del catálogo entero a un JSON local, para barrerlo sin volver a
 * pegarle a la base. SOLO LECTURA.
 *
 * PostgREST corta en 1.000 filas (`db_max_rows`) y NO avisa: se pagina con
 * `.range()` y se contrasta con `count: exact`.
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

async function paginar(sel: string, tabla: string): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await (db as any)
      .from(tabla)
      .select(sel)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

async function main() {
  const { count: totalWorkouts } = await db
    .from("workouts")
    .select("*", { count: "exact", head: true });

  const workouts = await paginar(
    "id, block_id, description, structure, structure_status, hardness, pieces, density, continuity, longest_bout, zone_amount, recovery_amount, measure_unit, variation_index, peldano_locked, source, metrics_computed_at, execution_notes, parent_workout_id",
    "workouts",
  );

  const { count: totalBlocks } = await db
    .from("workout_blocks")
    .select("*", { count: "exact", head: true });

  const blocks = await paginar(
    "id, discipline_id, zone_id, objective_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    "workout_blocks",
  );

  console.log(`workouts leídos: ${workouts.length} / count exacto ${totalWorkouts}`);
  console.log(`blocks   leídos: ${blocks.length} / count exacto ${totalBlocks}`);
  if (workouts.length !== totalWorkouts) throw new Error("BARRIDO INCOMPLETO de workouts");
  if (blocks.length !== totalBlocks) throw new Error("BARRIDO INCOMPLETO de blocks");

  writeFileSync(
    process.argv[2] ?? "scripts/eval/_malmedido-catalogo.json",
    JSON.stringify({ workouts, blocks }, null, 0),
    "utf8",
  );
  console.log("escrito.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
