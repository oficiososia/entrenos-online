/** SOLO LECTURA — cuántas asignaciones de fuerza hay HOY (el "149" es de 2026-08-07). */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const RE = /^\s*\d+\s*x\s*\d+/i;
async function main() {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa.from("workout_assignments")
      .select("id, custom_description, workout_id, session_id, scheduled_date")
      .order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  console.log(`workout_assignments HOY: ${all.length} (paginado)`);
  const fuerza = all.filter((a) => a.custom_description && /1RM/i.test(a.custom_description));
  console.log(`  con "1RM" en custom_description (= dosis de fuerza): ${fuerza.length}`);
  fuerza.slice(0, 5).forEach((a) => console.log(`    ${a.scheduled_date}: ${a.custom_description}`));
  const { count: mc } = await supa.from("microcycles").select("*", { count: "exact", head: true });
  console.log(`  microciclos: ${mc}`);
  for (const t of ["periodizations", "mesocycles"]) {
    const { count, error } = await supa.from(t).select("*", { count: "exact", head: true });
    console.log(`  ${t}: ${error ? "ERR " + error.code : count}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
