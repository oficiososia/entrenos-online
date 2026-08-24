/**
 * EL PUNTO CIEGO DE LA COMPROBACIÓN DE SALUD.
 *
 * `lib/salud/comprobaciones/dureza.ts` pregunta A LA ESTRUCTURA si la
 * estructura repite. Los casos peores son justo aquéllos en los que **la
 * estructura es lo que está mal**: si el texto dice `6x8’` y la estructura
 * guardó un solo intervalo de 2.880 s, `estructuraRepite` dice «no repite» y
 * la fila no sale en el aviso.
 *
 * Aquí se pregunta AL TEXTO, y se cruzan las dos listas.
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
const TOPE = 0.9995;

/** Copia literal de lib/salud/comprobaciones/dureza.ts — para cruzar sin importarlo. */
function estructuraRepite(bruta: any): boolean {
  const st = bruta;
  if (!st || !Array.isArray(st.steps)) return false;
  const anda = (steps: any[]): boolean => {
    for (const s of steps) {
      if (s.type === "repeat" && (s.reps ?? 1) > 1) return true;
      if (s.children && anda(s.children)) return true;
    }
    return false;
  };
  return anda(st.steps);
}

/** ¿Cuántas PIEZAS DE TRABAJO describe el texto, leído llanamente? */
function piezasSegunTexto(t0: string): number {
  const t = t0.replace(APOS, "'").replace(/\s+/g, " ");
  // quita los descansos escritos para no contarlos como piezas
  const sinDescansos = t.replace(/[rR]'?\s*[=:]\s*[^;+)]*/g, " ");
  let n = 0;
  const m = sinDescansos.match(/(\d+)\s*[x×]\s*[\d(]/gi);
  if (m) for (const g of m) n += Number(g.match(/\d+/)![0]);
  // piezas encadenadas con ; o + que no llevan multiplicador
  const trozos = sinDescansos.split(/[;+]/).filter((s) => /\d/.test(s));
  return Math.max(n, trozos.length);
}

const tope = workouts.filter((w: any) => (w.hardness ?? 0) >= TOPE);
const repite = workouts.filter((w: any) => estructuraRepite(w.structure));
const salud18 = repite.filter((w: any) => (w.hardness ?? 0) >= TOPE);
const texto = tope.filter((w: any) => piezasSegunTexto(String(w.description)) > 1);

console.log(`entrenos                                   : ${workouts.length}`);
console.log(`con la dureza al tope (>=${TOPE})          : ${tope.length}`);
console.log(`  · los que la comprobación de salud VE    : ${salud18.length}   (estructura repite)`);
console.log(`  · los que el TEXTO delata (>1 pieza)     : ${texto.length}`);
const ids18 = new Set(salud18.map((w: any) => w.id));
const idsTx = new Set(texto.map((w: any) => w.id));
const soloTexto = texto.filter((w: any) => !ids18.has(w.id));
const soloSalud = salud18.filter((w: any) => !idsTx.has(w.id));
console.log(`  · SOLO los ve el texto (punto ciego)     : ${soloTexto.length}`);
console.log(`  · SOLO los ve salud                      : ${soloSalud.length}`);
console.log(`  · unión                                   : ${new Set([...ids18, ...idsTx]).size}`);

const agrupa = (ws: any[]) => {
  const m = new Map<string, any[]>();
  for (const w of ws) {
    const k = co(w).split("·").slice(0, 3).join("·");
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(w);
  }
  return [...m].sort((a, b) => b[1].length - a[1].length);
};

console.log("\n── LO QUE SOLO VE EL TEXTO (invisible para la comprobación de hoy) ──");
for (const [k, ws] of agrupa(soloTexto)) {
  console.log(`  ${String(ws.length).padStart(3)}×  ${k}`);
  for (const w of ws.slice(0, 3))
    console.log(`        #${w.id} pz=${w.pieces} lb=${w.longest_bout} · ${String(w.description).replace(/\s+/g, " ").slice(0, 80)}`);
}
console.log("\n── LO QUE VE SALUD (estructura repite y aun así dureza al tope) ──");
for (const [k, ws] of agrupa(salud18)) {
  console.log(`  ${String(ws.length).padStart(3)}×  ${k}`);
  for (const w of ws.slice(0, 3))
    console.log(`        #${w.id} pz=${w.pieces} lb=${w.longest_bout} · ${String(w.description).replace(/\s+/g, " ").slice(0, 80)}`);
}

console.log("\n── LOS DEMÁS AL TOPE (el texto no delata nada: ¿legítimos?) ──");
const resto = tope.filter((w: any) => !ids18.has(w.id) && !idsTx.has(w.id));
console.log(`  ${resto.length} entrenos`);
for (const [k, ws] of agrupa(resto)) {
  console.log(`  ${String(ws.length).padStart(3)}×  ${k}   ej: ${String(ws[0].description).replace(/\s+/g, " ").slice(0, 62)}`);
}
