/** Mira la estructura cruda de unos ids concretos. SOLO LECTURA. */
import { readFileSync } from "node:fs";
const { workouts } = JSON.parse(readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8")) as { workouts: any[] };
const ids = process.argv.slice(2).map(Number);
for (const id of ids) {
  const w = workouts.find((x) => x.id === id);
  if (!w) { console.log(`#${id} NO ESTÁ`); continue; }
  console.log(`\n===== #${w.id} block=${w.block_id} st=${w.structure_status} vi=${w.variation_index} hard=${w.hardness} pieces=${w.pieces} unit=${w.measure_unit} zone=${w.zone_amount} rec=${w.recovery_amount} lb=${w.longest_bout} dens=${w.density} cont=${w.continuity}`);
  console.log(`TEXTO: ${w.description}`);
  console.log(JSON.stringify(w.structure, null, 1));
}
