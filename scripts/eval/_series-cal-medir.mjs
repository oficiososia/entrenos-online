/**
 * CUÁNTAS SERIES LLEVA UN CALENTAMIENTO SUYO — la medición, reproducible.
 *
 * Es la procedencia de los números de `lib/ai/swim/warmup-series.ts`. SOLO
 * LECTURA: no toca la BD, no escribe en el corpus, no llama a ningún modelo.
 *
 *   node scripts/eval/_series-cal-medir.mjs
 *
 * ── DE DÓNDE SALE EL MATERIAL ────────────────────────────────────────────────
 * De `scripts/tmp-calentamientos-recompuestos.json`, que recompone SUS
 * calentamientos del histórico crudo (`Desktop/historico-tp/`, temporadas 2425
 * y 2526) serie a serie. Cada "forma" trae sus `usos`: aquí se PONDERA por
 * usos, porque la pregunta es "cuántas series lleva un calentamiento suyo", no
 * "cuántas lleva una forma distinta".
 *
 * ── LOS 5 QUE SE DESCARTAN, Y POR QUÉ ────────────────────────────────────────
 * Cinco entradas no son prescripciones sino un volumen escrito a secas:
 * "2400 calentamiento", "1000 vr", "1000 calentamiento", "600 calentamiento",
 * "600 vr 600al". No tienen forma que contar. Dejarlos dentro no era neutral:
 * el de 2.400 m "en una serie" tiraba del divisor él solo y empeoraba el
 * ajuste de 0,53 a 0,58 de error medio. El filtro es explícito y estrecho —
 * una sola serie, sin repeticiones (`NxM`) y sin zona escrita.
 */

import { readFileSync } from "node:fs";

const FUENTE = "scripts/tmp-calentamientos-recompuestos.json";

const mediana = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n === 0 ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const media = (a) => a.reduce((x, y) => x + y, 0) / a.length;

/** ¿Es solo un volumen escrito, sin forma? (ver cabecera) */
const soloVolumen = (f) =>
  f.n_series === 1 &&
  !/\d+\s*[xX]\s*\d+/.test(f.series[0].texto) &&
  !/Z\d/i.test(f.series[0].texto);

const { formas } = JSON.parse(readFileSync(FUENTE, "utf8"));

const todos = [];
for (const f of formas) for (let i = 0; i < f.usos; i++) todos.push(f);
const descartados = todos.filter(soloVolumen);
const cal = todos.filter((f) => !soloVolumen(f));

console.log("=== POBLACIÓN ===");
console.log(`  calentamientos suyos recompuestos : ${todos.length}`);
console.log(`  descartados (solo un volumen)     : ${descartados.length}`);
for (const d of new Set(descartados.map((f) => f.series[0].texto))) {
  console.log(`      · ${JSON.stringify(d)}`);
}
console.log(`  POBLACIÓN MEDIDA                  : ${cal.length}`);

const ns = cal.map((f) => f.n_series);
const ms = cal.map((f) => f.metros_total);
const mps = cal.map((f) => f.metros_total / f.n_series);

console.log("\n=== SERIES POR CALENTAMIENTO ===");
console.log(
  `  mediana ${mediana(ns)} · media ${media(ns).toFixed(2)} · min ${Math.min(...ns)} · max ${Math.max(...ns)}`,
);
const reparto = {};
for (const n of ns) reparto[n] = (reparto[n] ?? 0) + 1;
for (const [k, v] of Object.entries(reparto).sort((a, b) => a[0] - b[0])) {
  console.log(`    ${k} serie(s): ${String(v).padStart(2)}  (${((100 * v) / cal.length).toFixed(0)}%)`);
}
console.log(`  con 2 o más: ${((100 * ns.filter((n) => n >= 2).length) / ns.length).toFixed(0)}%`);
console.log(`  con 3 o más: ${((100 * ns.filter((n) => n >= 3).length) / ns.length).toFixed(0)}%`);

console.log("\n=== METROS ===");
console.log(`  total    : mediana ${mediana(ms)} · media ${media(ms).toFixed(0)}`);
console.log(`  por serie: mediana ${mediana(mps).toFixed(0)} · media ${media(mps).toFixed(0)}`);

console.log("\n=== SU LEY: ¿crece AÑADIENDO series, o alargándolas? ===");
const bandas = [
  [0, 999, "<1.000"],
  [1000, 1499, "1.000-1.499"],
  [1500, 1999, "1.500-1.999"],
  [2000, 2499, "2.000-2.499"],
  [2500, 99999, ">=2.500"],
];
for (const [lo, hi, nom] of bandas) {
  const g = cal.filter((f) => f.metros_total >= lo && f.metros_total <= hi);
  if (g.length === 0) continue;
  console.log(
    `  ${nom.padEnd(12)} n=${String(g.length).padStart(2)} | series: mediana ${mediana(g.map((f) => f.n_series))} media ${media(g.map((f) => f.n_series)).toFixed(2)} | m/serie mediano ${mediana(g.map((f) => f.metros_total / f.n_series)).toFixed(0)}`,
  );
}
const mx = media(ms);
const my = media(ns);
const num = ms.map((x, i) => (x - mx) * (ns[i] - my)).reduce((a, b) => a + b, 0);
const den = Math.sqrt(
  ms.map((x) => (x - mx) ** 2).reduce((a, b) => a + b, 0) *
    ns.map((y) => (y - my) ** 2).reduce((a, b) => a + b, 0),
);
console.log(`  Pearson r(metros, nº series) = ${(num / den).toFixed(3)}`);
console.log(
  "  → crece en NÚMERO de series (r positivo y fuerte) mientras los m/serie se quedan casi planos.",
);

console.log("\n=== AJUSTE: qué divisor reproduce mejor su corpus ===");
console.log("  divisor |  MAE  | exacto |  ±1  | sesgo | en 1.300/1.600/2.100 m");
let mejor = { d: null, mae: Infinity };
for (let d = 500; d <= 800; d += 25) {
  const f = (m) => Math.max(2, Math.min(5, Math.round(m / d)));
  const err = cal.map((o) => Math.abs(f(o.metros_total) - o.n_series));
  const ses = media(cal.map((o) => f(o.metros_total) - o.n_series));
  const mae = media(err);
  if (mae < mejor.mae) mejor = { d, mae };
  console.log(
    `    ${String(d).padStart(5)} | ${mae.toFixed(3)} |  ${((100 * err.filter((e) => e === 0).length) / cal.length).toFixed(0).padStart(3)}%  | ${((100 * err.filter((e) => e <= 1).length) / cal.length).toFixed(0).padStart(3)}% | ${(ses >= 0 ? "+" : "") + ses.toFixed(2)} | ${f(1300)} ${f(1600)} ${f(2100)}`,
  );
}
console.log(`\n  MEJOR DIVISOR: ${mejor.d} (MAE ${mejor.mae.toFixed(3)})`);
console.log("  El óptimo es una MESETA plana: 650-700 son equivalentes dentro del ruido.");
console.log("  → `METROS_POR_SERIE` en lib/ai/swim/warmup-series.ts");

console.log("\n=== SU BANDA (1.300-2.100 m, la de SWIM_WARMUP_SCALING) ===");
const banda = cal.filter((f) => f.metros_total >= 1300 && f.metros_total <= 2100);
const rb = {};
for (const f of banda) rb[f.n_series] = (rb[f.n_series] ?? 0) + 1;
console.log(
  `  n=${banda.length} | mediana ${mediana(banda.map((f) => f.n_series))} · media ${media(banda.map((f) => f.n_series)).toFixed(2)} | reparto ${Object.entries(rb)
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => `${k}→${v}`)
    .join(" ")}`,
);

console.log("\n=== ¿TRAEN LA ACTIVACIÓN DENTRO? ===");
const pareceActivacion = (t) => /\bprog\b|\bprogresiv|salidas?\b|\bZ[5-9]\b/i.test(t);
const ultimaEsAct = cal.filter((f) => pareceActivacion(f.series[f.series.length - 1].texto));
console.log(
  `  su ÚLTIMA serie parece activación (PROG/salidas/Z5+) en ${ultimaEsAct.length}/${cal.length} = ${((100 * ultimaEsAct.length) / cal.length).toFixed(0)}%`,
);
console.log(
  "  → por eso `sessions-helper` NO le pega otra activación encima a una pieza compuesta.",
);
