/**
 * SOLO LECTURA. Comprobación de que la migración propuesta NO se ha aplicado.
 * Si estas tablas existieran, alguien la habría ejecutado — y no debe estarlo.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-migracion-no-aplicada.ts
 */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function main() {
  // OJO: `{ count: "exact", head: true }` NO da error con una tabla que no
  // existe — devuelve count nulo y error nulo, así que un nombre inventado
  // parece existir. Se probó: `block_usage`, `casilla_usos`, `progresiones` y
  // `progression_paths` (nombres que me saqué de la manga) contestaron igual.
  // La forma que SÍ distingue es un select normal, que devuelve
  // "Could not find the table ... in the schema cache".
  const control = ["cell_progressions", "cell_progression_steps", "workout_blocks", "tabla_que_no_existe_de_control"];
  for (const t of control) {
    const { data, error } = await db.from(t).select("*").limit(1);
    if (error) console.log(`  ${t}: NO EXISTE / sin acceso -> ${error.message.slice(0, 80)}`);
    else console.log(`  ${t}: EXISTE (devuelve ${data?.length ?? 0} fila de muestra)`);
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
