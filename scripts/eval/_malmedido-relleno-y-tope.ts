/**
 * DOS BARRIDOS que se apoyan el uno en el otro. SOLO LECTURA.
 *
 *  A) EL RELLENO `distance_m: 1` — un descanso metido en METROS dentro de una
 *     sesión que va en SEGUNDOS. No es una medida: es un hueco con forma de
 *     número. Cuenta cuántos hay y qué le pasa a la densidad por su culpa.
 *
 *  B) LA DUREZA AL TOPE — `hardness >= 0.9995` es "una sola pieza continua sin
 *     descanso", y `select-rung-by-hardness` RESERVA ese peldaño para el pico.
 *     Si la cifra miente, el pico de esa celda es un entreno inventado.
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

/* ── A) el relleno de 1 metro ─────────────────────────────────────────────── */
function contarRelleno(st: any): { relleno: number; tieneSegundos: boolean; totalRest: number } {
  let relleno = 0;
  let tieneSegundos = false;
  let totalRest = 0;
  const anda = (steps: any[]) => {
    for (const s of steps ?? []) {
      if (s.type === "repeat") {
        anda(s.children ?? []);
        continue;
      }
      if (s.duration_s != null) tieneSegundos = true;
      if (s.type === "rest") {
        totalRest++;
        if (s.distance_m === 1) relleno++;
      }
      if (s.children) anda(s.children);
    }
  };
  anda(st?.steps ?? []);
  return { relleno, tieneSegundos, totalRest };
}

const conRelleno = workouts.filter((w: any) => contarRelleno(w.structure).relleno > 0);
const rellenoEnTiempo = conRelleno.filter((w: any) => contarRelleno(w.structure).tieneSegundos);

console.log("═══ A) EL RELLENO `distance_m: 1` ═══");
console.log(`entrenos con al menos un descanso de 1 metro: ${conRelleno.length} de ${workouts.length}`);
console.log(`   de ellos, en sesiones medidas en SEGUNDOS: ${rellenoEnTiempo.length}`);
const porUnidad = new Map<string, number>();
for (const w of conRelleno) porUnidad.set(String(w.measure_unit), (porUnidad.get(String(w.measure_unit)) ?? 0) + 1);
console.log(`   measure_unit persistido: ${[...porUnidad].map(([k, v]) => `${k}=${v}`).join("  ")}`);
const cds = new Map<string, number>();
for (const w of conRelleno) {
  const k = co(w).split("·").slice(0, 3).join("·");
  cds.set(k, (cds.get(k) ?? 0) + 1);
}
console.log(`   coordenadas: ${[...cds].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}(${v})`).join("  ")}`);
// ¿cuántos de ésos tienen el descanso ESCRITO con número en el texto?
const APOS = /[‘’ʼ´`]/g;
const conNumeroEnTexto = conRelleno.filter((w: any) => {
  const t = String(w.description).replace(APOS, "'");
  return /r'?\s*[=:]\s*\d/i.test(t) || /r\s*=\s*\d/i.test(t);
});
console.log(`   ...y el texto SÍ escribe un número de descanso: ${conNumeroEnTexto.length}`);
for (const w of conNumeroEnTexto.slice(0, 10)) {
  console.log(`      #${w.id} ${co(w)} rec=${w.recovery_amount} · ${String(w.description).replace(/\s+/g, " ").slice(0, 78)}`);
}

/* ── B) la dureza al tope ─────────────────────────────────────────────────── */
const TOPE = 0.9995;
const tope = workouts.filter((w: any) => (w.hardness ?? 0) >= TOPE);
console.log(`\n═══ B) DUREZA AL TOPE (>= ${TOPE}) ═══`);
console.log(`entrenos con la dureza al tope: ${tope.length} de ${workouts.length}`);

/** ¿el texto describe VARIOS esfuerzos? (Nx…, o separadores + / ;) */
function textoDiceVarios(t0: string): string | null {
  const t = t0.replace(APOS, "'").replace(/\s+/g, " ");
  const m = t.match(/(\d+)\s*[x×]\s*[\d(]/i);
  if (m && Number(m[1]) > 1) return `el texto dice ${m[0].trim()}`;
  if ((t.match(/;/g) ?? []).length >= 1) return "el texto encadena piezas con ;";
  if ((t.match(/\+/g) ?? []).length >= 1) return "el texto encadena piezas con +";
  return null;
}

const topeSospechoso = tope
  .map((w: any) => ({ w, motivo: textoDiceVarios(String(w.description)) }))
  .filter((x) => x.motivo);
console.log(`   ...cuyo TEXTO describe más de una pieza: ${topeSospechoso.length}`);
const porCoord = new Map<string, any[]>();
for (const x of topeSospechoso) {
  const k = co(x.w).split("·").slice(0, 3).join("·");
  if (!porCoord.has(k)) porCoord.set(k, []);
  porCoord.get(k)!.push(x);
}
for (const [k, xs] of [...porCoord].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n   ${k}  (${xs.length})`);
  for (const x of xs) {
    console.log(
      `      #${x.w.id} N${co(x.w).split("N")[1]} pz=${x.w.pieces} lb=${x.w.longest_bout} zona=${x.w.zone_amount} · ${x.motivo}`,
    );
    console.log(`         ${String(x.w.description).replace(/\s+/g, " ").slice(0, 92)}`);
  }
}
