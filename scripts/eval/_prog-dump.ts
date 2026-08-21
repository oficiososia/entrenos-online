/**
 * SOLO LECTURA. Vuelca la espina completa (bloques + peldaños) a un JSON en el
 * scratchpad para poder medir muchas veces sin volver a pegarle a la base.
 * Pagina con .range(): PostgREST corta en 1.000 filas y .limit() no lo levanta.
 */
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";

const OUT = process.env.PROG_OUT!;

async function paginar<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

async function main() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

  const blocks = await paginar<Record<string, unknown>>((f, t) =>
    db.from("workout_blocks").select("id,discipline_id,zone_id,objective_id,level_id,family_id,name,notes,progression_mechanic,progression_semantics,progression_rules,progression_proposal_source,progression_rules_accepted_at,swim_role,hardness_span,target_volume_meters,target_duration_seconds,zone_volume_meters,zone_volume_seconds,level_locked,structure").order("id").range(f, t),
  );
  const workouts = await paginar<Record<string, unknown>>((f, t) =>
    db.from("workouts").select("id,block_id,description,variation_index,structure_status,zone_amount,measure_unit,continuity,density,pieces,longest_bout,recovery_amount,hardness,source,parent_workout_id,peldano_locked,metrics_computed_at").order("id").range(f, t),
  );
  const families = await paginar<Record<string, unknown>>((f, t) =>
    db.from("workout_families").select("id,discipline_id,zone_id,objective_id,name,canonical_block_id,scaling_rule,notes").order("id").range(f, t),
  );
  const disciplines = (await db.from("disciplines").select("*")).data;
  const zones = (await db.from("zones").select("*")).data;
  const objectives = (await db.from("objectives").select("*")).data;

  writeFileSync(OUT, JSON.stringify({ blocks, workouts, families, disciplines, zones, objectives }));
  console.log("bloques", blocks.length, "peldanos", workouts.length, "familias", families.length);
  console.log("disciplinas", disciplines?.length, "zonas", zones?.length, "objetivos", objectives?.length);
}
void main();
