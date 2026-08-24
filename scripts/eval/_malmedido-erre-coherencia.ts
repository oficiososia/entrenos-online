/**
 * ¿ES COHERENTE LA `R=` DE CIERRE?
 *
 * Que la `R=` de cierre se guarde DENTRO de la repetición puede ser su
 * doctrina — no lo decido yo. Pero hay una pregunta que NO depende de su
 * doctrina y que sí es un defecto se conteste lo que se conteste: **¿la misma
 * forma de texto se guarda siempre igual?**
 *
 * Si `3x(A)R=200Z1` unas veces se guarda con la R dentro y otras fuera, dos
 * entrenos que él escribió igual miden distinto — y eso está mal bajo
 * cualquier lectura.
 *
 * SOLO LECTURA.
 */
import { readFileSync } from "node:fs";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const B = new Map<number, any>(blocks.map((b: any) => [b.id, b]));
const co = (w: any) => {
  const b = B.get(w.block_id);
  return b ? `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}` : `bloque ${w.block_id}`;
};
const APOS = /[‘’ʼ´`]/g;

function erreFuera(t0: string): boolean {
  const t = t0.replace(APOS, "'").replace(/\s+/g, " ");
  return /\)\s*[rR]?['’]?\s*[=:;]?\s*(\d+\s*(?:m)?\s*Z\d|\d+\s*'[\s\d]*"?|\d+\s*")/.test(t);
}

/** dentro = el último hijo de la repetición externa es un rest. fuera = el rest es hermano de la repetición. */
function donde(st: any): "dentro" | "fuera" | "ninguno" {
  const steps = st?.steps ?? [];
  // repetición de nivel superior con >1 vuelta
  const rep = steps.find((s: any) => s.type === "repeat" && (s.reps ?? 1) > 1);
  if (!rep) return "ninguno";
  const hijos = rep.children ?? [];
  const dentro = hijos[hijos.length - 1]?.type === "rest";
  const i = steps.indexOf(rep);
  const fuera = steps.slice(i + 1).some((s: any) => s.type === "rest");
  if (dentro && !fuera) return "dentro";
  if (fuera && !dentro) return "fuera";
  if (dentro && fuera) return "dentro";
  return "ninguno";
}

const forma = (t: string) =>
  t
    .replace(APOS, "'")
    .replace(/\s+/g, " ")
    .replace(/\d+/g, "#")
    .trim();

const grupos = new Map<string, { dentro: any[]; fuera: any[]; ninguno: any[] }>();
for (const w of workouts) {
  if (!w.structure) continue;
  if (!erreFuera(String(w.description))) continue;
  const k = forma(String(w.description));
  if (!grupos.has(k)) grupos.set(k, { dentro: [], fuera: [], ninguno: [] });
  grupos.get(k)![donde(w.structure)].push(w);
}

let total = 0;
let incoherentes = 0;
const listaIncoherentes: Array<[string, any]> = [];
for (const [k, g] of grupos) {
  const n = g.dentro.length + g.fuera.length + g.ninguno.length;
  total += n;
  const clases = [g.dentro.length > 0, g.fuera.length > 0, g.ninguno.length > 0].filter(Boolean).length;
  if (clases > 1) {
    incoherentes += n;
    listaIncoherentes.push([k, g]);
  }
}

const todos = [...grupos.values()];
const dentroN = todos.reduce((a, g) => a + g.dentro.length, 0);
const fueraN = todos.reduce((a, g) => a + g.fuera.length, 0);
const ningunoN = todos.reduce((a, g) => a + g.ninguno.length, 0);

console.log("═══ COHERENCIA DE LA `R=` DE CIERRE ═══");
console.log(`entrenos cuyo texto escribe un descanso tras el paréntesis .... ${total}`);
console.log(`   guardado DENTRO de la repetición .......................... ${dentroN}`);
console.log(`   guardado FUERA (una sola vez) ............................. ${fueraN}`);
console.log(`   sin repetición externa de >1 vuelta ....................... ${ningunoN}`);
console.log(`formas de texto distintas .................................... ${grupos.size}`);
console.log(`entrenos en formas que NO se guardan siempre igual ............ ${incoherentes}`);
console.log(`formas incoherentes .......................................... ${listaIncoherentes.length}`);
console.log();

for (const [k, g] of listaIncoherentes.sort(
  (a, b) => b[1].dentro.length + b[1].fuera.length - (a[1].dentro.length + a[1].fuera.length),
).slice(0, 14)) {
  console.log(`  «${k.slice(0, 82)}»`);
  console.log(`     dentro ${g.dentro.length} · fuera ${g.fuera.length} · ninguno ${g.ninguno.length}`);
  const ej = (arr: any[], et: string) => {
    if (!arr.length) return;
    const w = arr[0];
    console.log(`     ${et}: #${w.id} ${co(w)} rec=${w.recovery_amount} dens=${String(w.density).slice(0, 5)} hard=${String(w.hardness).slice(0, 6)}`);
    console.log(`         ${String(w.description).replace(/\s+/g, " ").slice(0, 80)}`);
  };
  ej(g.dentro, "DENTRO");
  ej(g.fuera, "FUERA ");
  ej(g.ninguno, "NINGUN");
  console.log();
}
