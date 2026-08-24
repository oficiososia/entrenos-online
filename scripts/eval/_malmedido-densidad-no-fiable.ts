/**
 * LA DENSIDAD QUE EL CÓDIGO SABE QUE NO ES FIABLE, Y LA BASE GUARDA COMO UN
 * HECHO.
 *
 * `measureHardness` devuelve `densityReliable: false` cuando el entreno mezcla
 * unidades (trabajo en metros, descansos en segundos — su notación normal) o
 * cuando hay un descanso sin medida. En ese caso la propia función se protege:
 * `hardness` se apoya SOLO en la continuidad. Eso está bien hecho.
 *
 * El problema es lo que pasa después: `computeWorkoutHardnessPatch` persiste
 * OCHO columnas y `densityReliable` NO es una de ellas. No existe ninguna
 * columna `density_reliable` en el esquema. Así que en la base queda
 * `density = 1` y `recovery_amount = 0` — «no descansa nada, densidad máxima»—
 * para entrenos donde ÉL ESCRIBIÓ EL DESCANSO con todas sus letras.
 *
 * El aviso muere en la frontera de la base. Quien lea la columna no tiene
 * forma de saber que no debe creérsela.
 *
 * SOLO LECTURA.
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
const noFiables: any[] = [];
for (const w of workouts) {
  const b = B.get(w.block_id);
  const m = measureHardness(w.structure as WorkoutStructure | null, { cellZone: b?.zones.code });
  if (!m.measurable) continue;
  medibles++;
  if (!m.densityReliable)
    noFiables.push({ w, m });
}

const aUno = noFiables.filter((x) => Math.abs((x.w.density ?? 0) - 1) < 1e-9);
const recCero = noFiables.filter((x) => x.w.recovery_amount === 0);
const abiertos = noFiables.filter((x) => x.m.descansosAbiertos > 0);
const mezcla = noFiables.filter((x) => x.m.descansosAbiertos === 0);

console.log("═══ DENSIDAD DECLARADA NO FIABLE POR EL CÓDIGO Y GUARDADA COMO UN HECHO ═══");
console.log(`entrenos medibles ......................................... ${medibles} de ${workouts.length}`);
console.log(`con densityReliable = false ............................... ${noFiables.length}  (${((100 * noFiables.length) / medibles).toFixed(1)}%)`);
console.log(`   · por MEZCLA de unidades (trabajo en m, descanso en s) . ${mezcla.length}`);
console.log(`   · por DESCANSO SIN MEDIDA (r’:bajada) .................. ${abiertos.length}`);
console.log();
console.log(`de esos, la base guarda density = 1 («no descansa nada») .. ${aUno.length}`);
console.log(`de esos, la base guarda recovery_amount = 0 ............... ${recCero.length}`);
console.log();
console.log(`columna que avise de esto en el esquema .................. NINGUNA`);
console.log(`   (computeWorkoutHardnessPatch persiste 8 columnas y densityReliable no está)`);
console.log();

const m = new Map<string, any[]>();
for (const x of noFiables) {
  const k = co(x.w).split("·").slice(0, 2).join("·");
  if (!m.has(k)) m.set(k, []);
  m.get(k)!.push(x);
}
console.log("── por disciplina·zona (top 14) ──");
for (const [k, xs] of [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 14)) {
  const conUno = xs.filter((x) => Math.abs((x.w.density ?? 0) - 1) < 1e-9).length;
  console.log(`  ${String(xs.length).padStart(4)}×  ${k.padEnd(16)} · con density=1 guardada: ${conUno}`);
  const x = xs[0];
  console.log(
    `           ej #${x.w.id} density=${x.w.density} rec=${x.w.recovery_amount} · ${String(x.w.description).replace(/\s+/g, " ").slice(0, 62)}`,
  );
}
