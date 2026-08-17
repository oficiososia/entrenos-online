/**
 * ¿La estructura guardada de los entrenos que no miden es SUYA o es un parseo
 * viejo? Es la pregunta que decide si la lectura puede caer al texto.
 *
 * `structure_status = 'manual'` significa que la sembró él a mano PRECISAMENTE
 * porque el parser no entendía el texto: ahí reparsear destruye un dato bueno
 * (es el aviso de `parser.ts` sobre los 90 `continuo`). Cualquier otro estado
 * es un parseo, y un parseo viejo se puede volver a hacer.
 *
 * Solo lectura.
 */
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const ids = [
  759, 1099, 1167, 1235, 1324, 327, 335, 343, 351, 358, 365, 379, 386, 393, 400, 409, 427, 435, 443,
  475, 501, 510, 526, 534, 542, 550, 558, 575, 584, 593, 601, 609, 633, 641,
];

const { data, error } = await db
  .from("workouts")
  .select(
    "id, block_id, variation_index, structure_status, source, zone_amount, measure_unit, pieces, continuity, hardness, metrics_computed_at, description",
  )
  .in("id", ids)
  .order("block_id")
  .order("variation_index");
if (error) throw error;

for (const r of data) {
  console.log(
    `b${r.block_id} w${r.id} idx=${r.variation_index} status=${r.structure_status} source=${r.source} zone_amount=${r.zone_amount} unit=${r.measure_unit} pieces=${r.pieces} cont=${r.continuity} hard=${r.hardness} calc=${r.metrics_computed_at?.slice(0, 10)}`,
  );
}

console.log("\n--- structure_status en TODA la espina del catálogo ---");
const { data: d2, error: e2 } = await db
  .from("workouts")
  .select("structure_status")
  .not("variation_index", "is", null)
  .limit(20000);
if (e2) throw e2;
const c = {};
for (const r of d2) c[r.structure_status] = (c[r.structure_status] ?? 0) + 1;
console.log(JSON.stringify(c));
