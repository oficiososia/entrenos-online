/**
 * SOLO LECTURA. Sonda de esquema: qué columnas traen workouts / workout_blocks
 * / workout_families, y si hay alguna fecha que ate un peldaño a su día.
 */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function cols(t: string) {
  const { data, error } = await db.from(t).select("*").limit(1);
  if (error) return console.log(`${t}: ERROR ${error.message}`);
  console.log(`\n=== ${t} ===`);
  console.log(Object.keys(data?.[0] ?? {}).join(", "));
  if (data?.[0]) console.log(JSON.stringify(data[0]).slice(0, 900));
}

async function main() {
  for (const t of ["workouts", "workout_blocks", "workout_families", "disciplines", "zones", "objectives", "levels"]) await cols(t);
  for (const t of ["workouts", "workout_blocks", "workout_families"]) {
    const { count } = await db.from(t).select("*", { count: "exact", head: true });
    console.log(`\ncount ${t} = ${count}`);
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
