/**
 * SOLO LECTURA. Los números exactos de la cadena que se dibuja en el lienzo,
 * para que el diseño no lleve ni una cifra inventada.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_prog-cadena-ejemplo.ts
 */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

async function main() {
  for (const [bloque, nivel] of [[142, "N8"], [144, "N10"]] as const) {
    const { data, error } = await db
      .from("workouts")
      .select("variation_index,description,zone_amount,recovery_amount,density,continuity")
      .eq("block_id", bloque)
      .in("variation_index", [1, 2, 3])
      .order("variation_index");
    if (error) { console.log(`bloque ${bloque}: ERROR ${error.message}`); continue; }
    console.log(`\n=== bloque ${bloque} (${nivel}) ===`);
    for (const w of data ?? []) {
      console.log(`  v${w.variation_index} · zona ${w.zone_amount} · descanso ${w.recovery_amount} · dens ${Number(w.density).toFixed(3)}`);
      console.log(`       ${w.description}`);
    }
  }
}
main().catch((e) => { console.error("FALLO:", e); process.exit(1); });
