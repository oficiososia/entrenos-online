/**
 * SONDA: ¿qué hay REALMENTE en las filas del bloque 69?
 * SOLO LECTURA — 0 escrituras.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_escalera-probe-69.ts
 *
 * Compara, peldaño a peldaño: el texto que tecleó el entrenador
 * (`workouts.description`) contra el texto que la pantalla RE-DIBUJA desde
 * `structure` (`structureToPlainText`). Y de paso mide la duración que
 * `summarizeWorkload` reporta frente al volumen real.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { structureToPlainText } from "@/components/library/block-ladder-view";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { summarizeWorkload } from "@/lib/workouts/progression";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const BLOQUE = Number(process.argv[2] ?? 69);

async function main() {
  const { data, error } = await db
    .from("workouts")
    .select("id, variation_index, description, structure, structure_status")
    .eq("block_id", BLOQUE)
    .not("variation_index", "is", null)
    .order("variation_index");
  if (error) throw error;

  console.log(`\n=== BLOQUE ${BLOQUE} — ${data!.length} peldaños ===\n`);
  for (const w of data!) {
    const redibujado = structureToPlainText(w.structure, w.description as string | null);
    const s = isValidStructure(w.structure)
      ? summarizeWorkload(w.structure as WorkoutStructure)
      : null;
    console.log(`#${w.variation_index}  [${w.structure_status}]`);
    console.log(`  SUYO      : ${w.description ?? "(null)"}`);
    console.log(`  REDIBUJADO: ${redibujado}`);
    console.log(`  IGUALES   : ${w.description === redibujado ? "sí" : "NO"}`);
    if (s) {
      console.log(
        `  carga     : ${s.total_distance_m} m · ${s.total_duration_s} s (${Math.round(s.total_duration_s / 60)} min) · ${s.total_reps} reps`,
      );
    }
    console.log();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
