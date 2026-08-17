/** ¿Cuántos peldaños tiene la espina de verdad, y cuántos ve el barrido? Solo lectura. */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { count, error } = await db
  .from("workouts")
  .select("id", { count: "exact", head: true })
  .not("variation_index", "is", null);
if (error) throw error;
console.log(`peldaños con variation_index en TODA la base: ${count}`);

const { data, error: e2 } = await db
  .from("workouts")
  .select("id, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code))")
  .not("variation_index", "is", null)
  .limit(20000);
if (e2) throw e2;
console.log(`filas que devuelve la consulta del barrido:   ${data.length}`);

for (const b of [69, 70, 71, 72]) {
  const { data: d, error: e3 } = await db
    .from("workouts")
    .select("id, variation_index, description")
    .eq("block_id", b)
    .not("variation_index", "is", null)
    .order("variation_index");
  if (e3) throw e3;
  console.log(`\nbloque ${b}: ${d.length} peldaños`);
  for (const r of d) console.log(`   idx=${r.variation_index} w${r.id} «${r.description}»`);
}
