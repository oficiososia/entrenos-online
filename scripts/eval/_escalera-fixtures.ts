/**
 * Vuelca las estructuras REALES que usan los tests colocados de la escalera,
 * para que las pruebas midan sobre datos suyos y no sobre inventos.
 * SOLO LECTURA — 0 escrituras.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_escalera-fixtures.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function volcar(blockId: number, variationIndex: number) {
  const { data, error } = await db
    .from("workouts")
    .select("id, block_id, variation_index, description, structure, structure_status")
    .eq("block_id", blockId)
    .eq("variation_index", variationIndex)
    .single();
  if (error) throw error;
  console.log(`\n/* bloque ${blockId} peldaño ${variationIndex} */`);
  console.log(JSON.stringify(data, null, 2));
}

async function main() {
  await volcar(69, 1); // natación: 3.200 m por distancia, la duración «1 min»
  await volcar(165, 3); // ciclismo: todo cronometrado, multi-zona Z2+Z6
  await volcar(175, 1); // volumen parcial: esfuerzo por tiempo mezclado
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

/* El caso de VOLUMEN parcial vive en un peldaño concreto, no en el primero:
   `npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_escalera-fixtures.ts w1401` */
if (process.argv[2]?.startsWith("w")) {
  const id = Number(process.argv[2].slice(1));
  db.from("workouts")
    .select("id, block_id, variation_index, description, structure, structure_status")
    .eq("id", id)
    .single()
    .then(({ data, error }) => {
      if (error) throw error;
      console.log(`\n/* workout ${id} */`);
      console.log(JSON.stringify(data, null, 2));
    });
}
