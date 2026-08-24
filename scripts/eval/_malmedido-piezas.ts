/**
 * `pieces` CUENTA TROZOS EN LA ZONA DE LA CELDA, NO ESFUERZOS.
 *
 * `lib/workouts/hardness.ts` ya lo dice en voz alta y por eso añadió
 * `piezasDeTrabajo` — pero ese segundo número NO está persistido: la columna
 * `workouts.pieces` sigue siendo la vieja, y es la que leen la rejilla, la
 * escalera y el plan. Aquí se mide el hueco: en cuántas filas los dos números
 * NO coinciden, y qué se está enseñando de menos.
 *
 * SOLO LECTURA — mide con la función viva sobre el volcado local.
 */
import { readFileSync } from "node:fs";

import { measureHardness } from "@/lib/workouts/hardness";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));
const co = (w: any) => {
  const b = B.get(w.block_id);
  return b ? `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}` : `bloque ${w.block_id}`;
};

let medibles = 0;
const distintos: any[] = [];
for (const w of workouts) {
  const b = B.get(w.block_id);
  const m = measureHardness(w.structure as WorkoutStructure | null, { cellZone: b?.zones.code });
  if (!m.measurable) continue;
  medibles++;
  if (m.piezasDeTrabajo !== m.pieces) {
    distintos.push({
      id: w.id,
      coord: co(w),
      texto: String(w.description).replace(/\s+/g, " "),
      pieces: m.pieces,
      piezasDeTrabajo: m.piezasDeTrabajo,
      persistido: w.pieces,
      hardness: w.hardness,
    });
  }
}

console.log(`entrenos medibles ......................................... ${medibles}`);
console.log(`con piezasDeTrabajo ≠ pieces .............................. ${distintos.length}`);
console.log(`   (la columna persistida `+"`pieces`"+` guarda SIEMPRE la de zona)`);
const desalineados = distintos.filter((d) => d.persistido !== d.pieces);
console.log(`   filas donde ni siquiera coincide con lo persistido ..... ${desalineados.length}`);
console.log();

const m = new Map<string, any[]>();
for (const d of distintos) {
  const k = d.coord.split("·").slice(0, 3).join("·");
  if (!m.has(k)) m.set(k, []);
  m.get(k)!.push(d);
}
for (const [k, ds] of [...m].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${String(ds.length).padStart(3)}×  ${k}`);
  for (const d of ds.slice(0, 3)) {
    console.log(
      `        #${d.id} pieces=${d.pieces} (persistido ${d.persistido}) · esfuerzos=${d.piezasDeTrabajo} · dureza=${String(d.hardness).slice(0, 6)}`,
    );
    console.log(`           ${d.texto.slice(0, 88)}`);
  }
  if (ds.length > 3) console.log(`        … y ${ds.length - 3} más`);
}
