/** SOLO LECTURA — dónde vive la fuerza en la BD hoy. */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

async function cnt(t: string, mod?: (q: any) => any) {
  let q: any = supa.from(t).select("*", { count: "exact", head: true });
  if (mod) q = mod(q);
  const { count, error } = await q;
  return error ? `ERR ${error.code}: ${error.message.slice(0, 60)}` : String(count);
}
async function main() {
  const tablas = ["assignments", "microcycles", "workouts", "workout_blocks", "strength_exercises", "strength_session_items", "athletes", "athlete_strength_records", "one_rm", "athlete_1rm", "strength_tests"];
  for (const t of tablas) console.log(`${t.padEnd(28)} ${await cnt(t)}`);
  console.log("\n-- gimnasio (discipline_id=4) --");
  console.log("workout_blocks disc=4:", await cnt("workout_blocks", (q: any) => q.eq("discipline_id", 4)));
  console.log("workouts (via blocks) disc=4:", await cnt("workouts", (q: any) => q.not("block_id", "is", null)));
  // assignments de gimnasio
  const { data: a, error: ae } = await supa.from("assignments").select("*").limit(1);
  if (ae) console.log("assignments ERR", ae.code, ae.message.slice(0, 80));
  else if (a?.[0]) console.log("assignments cols:", Object.keys(a[0]).join(", "));

  // athletes: columnas
  const { data: at } = await supa.from("athletes").select("*").limit(1);
  if (at?.[0]) console.log("\nathletes cols:", Object.keys(at[0]).join(", "));
}
main().catch((e) => { console.error(e); process.exit(1); });
