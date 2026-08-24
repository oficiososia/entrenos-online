/**
 * TEMPORAL / SOLO LECTURA — deriva y mide un VOCABULARIO DE PAPELES sobre los
 * calentamientos de natación del histórico. No toca BD, no llama al LLM.
 *
 *   node scripts/eval/_semantica-papeles.mjs           # informe
 *   node scripts/eval/_semantica-papeles.mjs --tsv     # tabla de tramos
 *   node scripts/eval/_semantica-papeles.mjs --muestra # muestra para etiquetar
 */

import {
  loadAll,
  TYPE_TO_DISC,
} from "../../../historico-tp/extraccion/_script/csvlib.mjs";
import {
  classifySession,
  estimateVolume,
  maxZone,
} from "../../../historico-tp/extraccion/_script/segmenta.mjs";

const DISC = "natacion";

/* ───────── recomposición idéntica al script hermano ───────── */
const RE_CABEZA_COLGANTE = /^\d+\s*[xX]\s*\d+(?:\s*\/\s*\d+\s*["']?)?\s*[.,;:]*\s*$/;
function reagrupar(islas) {
  let lista = islas.map((x) => ({ texto: x.texto, roles: [x.rol] }));
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (let i = lista.length - 2; i >= 0; i--) {
      if (!RE_CABEZA_COLGANTE.test(lista[i].texto)) continue;
      const cur = lista[i];
      const nxt = lista[i + 1];
      lista.splice(i, 2, { texto: `${cur.texto} ${nxt.texto}`, roles: [...cur.roles, ...nxt.roles] });
      cambio = true;
    }
  }
  return lista;
}
const RE_SET = /(\d+\s*[xX]\s*\d+)/g;
function partirSetsPegados(series) {
  const salida = [];
  for (const s of series) {
    const marcas = [...s.texto.matchAll(RE_SET)].map((m) => m.index);
    if (marcas.length < 2) { salida.push(s); continue; }
    let prev = 0;
    const trozos = [];
    for (const idx of marcas.slice(1)) { trozos.push(s.texto.slice(prev, idx).trim()); prev = idx; }
    trozos.push(s.texto.slice(prev).trim());
    const validos = trozos.filter((t) => t.length > 0 && estimateVolume(t, DISC)?.cantidad);
    if (validos.length !== trozos.length) { salida.push(s); continue; }
    for (const t of trozos) salida.push({ texto: t, roles: s.roles });
  }
  return salida;
}
const RE_TIEMPO = /\d+\s*[xX]\s*\d+\s*'/;

/* ───────── señales léxicas (su vocabulario, no uno inventado) ───────── */

/**
 * BORDE DE TOKEN CORRECTO PARA SU NOTACIÓN.
 *
 * `\b` NO sirve: él escribe `25DESC`, `5CLPROG`, `25tope` — sin separador entre
 * el número y la palabra. `\bDESC\b` no casa con `25DESC` porque entre `5` y `D`
 * no hay frontera de palabra (ambos son \w). Es la MISMA avería que ya se
 * documentó con `5CLPROG` y `\bCL\b`, y se come 5 de cada 10 errores.
 * El borde bueno es "no hay una LETRA pegada", no "no hay un \w pegado".
 */
const B0 = "(?<![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])"; // antes del token
const B1 = "(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])"; // después del token
const tok = (...alts) => new RegExp(`${B0}(?:${alts.join("|")})${B1}`, "i");

/**
 * Y ni siquiera eso basta: `5CLPROG` pega DOS tokens suyos (`CL` + `PROG`) sin
 * separador, así que ningún borde los separa. Antes de mirar nada hay que
 * DESPEGAR el vocabulario cerrado. Sin esto, el eje de ciclos desaparece entero.
 */
const PEGADOS = [
  "PROG", "PORG", "DESC", "TOPE", "TECNICA", "TEC", "TCA", "CL", "POS", "SUB",
  "REM", "RESP", "ESP", "BZ", "PMD", "PM", "PN", "PS", "PA", "AL", "BR", "VR",
  "TUBO", "TABLA", "OK", "EST", "LAT",
];
const RE_PEGADOS = new RegExp(`(?<=[0-9A-Za-z])(${PEGADOS.join("|")})(?=[0-9A-Za-z])`, "gi");
function despegar(t) {
  let prev = null;
  let out = t;
  while (out !== prev) { prev = out; out = out.replace(RE_PEGADOS, " $1 "); }
  return out.replace(/\s+/g, " ");
}

// Habilidades técnicas: cada entrada es UNA habilidad distinta, no un cajón.
const TECNICA = {
  agarre:        tok("pu[ñn]os?", "OK", "PMD?", "PM\\s*LAT", "manoplas?", "agarre", "catch[- ]?up", "punto\\s*muerto", "sculling", "rem(?:ada|adas|as)?", "REM"),
  recobro:       tok("recobro", "gambrill\\w*", "roce\\s*(?:de\\s*)?agua", "tocando\\s*(?:el\\s*)?agua", "descompensad\\w*", "DESC"),
  respiracion:   tok("respirando", "resp\\.?\\s*c\\s*\\d", "C3[-\\/]?C5", "respiraci[oó]n", "bilateral", "RESP"),
  patada:        tok("tablas?", "POS", "posicion(?:es)?", "ondulator\\w*", "subacuatic\\w*", "SUB", "pat(?:ada|adas)?", "c\\/\\s*\\d\\s*pat"),
  ciclos:        tok("CL", "ciclos?", "brazadas?", "m[ií]nimas"),
  generico:      tok("t[eé]cnic\\w*", "TCA", "TEC", "estir\\w*", "lat"),
};
const RE_TECNICA_ANY = new RegExp(Object.values(TECNICA).map((r) => r.source).join("|"), "i");

const RE_MATERIAL = tok("AL", "ALETAS?", "PA", "PALAS?", "TUBO", "TABLA", "MAT\\.?\\s*CRUZ\\w*");
const RE_MODO     = tok("PN", "PS", "PIES", "BR", "PULL", "BRAZOS");
const RE_VARIEDAD = tok("vr", "variad\\w*", "variando", "estilos?", "EST", "ESP", "BZ", "CR", "estilo\\s*propio");

const RE_PROG_RANGO = /prog\w*\s*\.?\s*(?:de\s*la\s*)?\d\s*-\s*\d/i;
const RE_PROG_SUELTO= tok("prog(?:resiv\\w*|resion\\w*)?", "PORG");
const RE_SALIDAS    = tok("salidas?", "arrancad\\w*", "virajes?", "llegadas?", "poyete", "empujes?");
/**
 * `tope` = a fondo. `RT200` = ritmo de 200, que es una REFERENCIA de ritmo, no
 * un all-out. Meterlos en el mismo cajón se comía 2 de los 4 fallos restantes.
 */
const RE_TOPE       = new RegExp(`${B0}(?:tope|al\\s*100\\s*%|all\\s*out)`, "i");
const RE_RITMO      = new RegExp(`${B0}(?:RT\\s*\\d+|rt\\d+)`, "i");
const RE_CALENT_LIT = tok("calentamiento", "calentar");

function distRep(t) {
  const m = /\b(\d+)\s*[xX]\s*(\d+)(?:\s*[xX]\s*(\d+))?(?!\s*['"])/.exec(t);
  if (m) return Number(m[3] ?? m[2]);
  const s = /(?<![xX\/\d])\b(\d{2,4})(?!\s*['"])(?!\d)/.exec(t);
  return s ? Number(s[1]) : null;
}

function señales(crudo) {
  const texto = despegar(crudo);
  const habilidades = Object.entries(TECNICA).filter(([, re]) => re.test(texto)).map(([k]) => k);
  return {
    zmax: maxZone(texto),
    tec: RE_TECNICA_ANY.test(texto),
    habilidades,
    material: RE_MATERIAL.test(texto),
    modo: RE_MODO.test(texto),
    variedad: RE_VARIEDAD.test(texto),
    progRango: RE_PROG_RANGO.test(texto),
    progSuelto: RE_PROG_SUELTO.test(texto),
    salidas: RE_SALIDAS.test(texto),
    tope: RE_TOPE.test(texto),
    ritmo: RE_RITMO.test(texto),
    calentLit: RE_CALENT_LIT.test(texto),
    dist: distRep(texto),
  };
}

/* ───────── EL DETECTOR ─────────
 *
 * MODELO A (4 papeles): entrada · tecnica · aproximacion · activacion
 * MODELO B (3 papeles + etiqueta): entrada · aproximacion · activacion,
 *          y `foco` (la habilidad técnica) como ETIQUETA que cabalga encima.
 *
 * Se calculan los dos sobre las MISMAS señales para poder compararlos.
 */
export function detectarPapel(texto, { esUltimo }) {
  const s = señales(texto);
  const corto = (s.dist ?? 999) <= 100;

  // --- ACTIVACIÓN: el toque. Idéntico en los dos modelos. ---
  let act = null;
  if (s.progRango) act = "prog-rango";
  else if (s.salidas && corto) act = "salidas";
  else if (s.tope && corto) act = "tope";
  else if ((s.zmax ?? 0) >= 6 && corto) act = "zona-alta-corto";
  else if (s.progSuelto && !s.tec && (s.dist ?? 999) <= 50 && esUltimo) act = "prog-corto-final";
  if (act) return { papel: "activacion", papelB: "activacion", por: act, foco: s.habilidades };

  // --- MODELO A: técnica como papel propio ---
  let papelA, porA;
  if (s.tec && corto) { papelA = "tecnica"; porA = "habilidad-corta"; }
  else if ((s.zmax ?? 0) >= 2 || s.ritmo) { papelA = "aproximacion"; porA = s.ritmo ? "ritmo" : "z2+"; }
  else if (s.tec) { papelA = "tecnica"; porA = "habilidad-larga"; }
  else if (s.progSuelto) { papelA = "aproximacion"; porA = "prog"; }
  else { papelA = "entrada"; porA = s.calentLit ? "literal" : "resto"; }

  // --- MODELO B: solo sube o no sube; la técnica es etiqueta ---
  const papelB = (s.zmax ?? 0) >= 2 || s.progSuelto || s.ritmo ? "aproximacion" : "entrada";

  return { papel: papelA, papelB, por: porA, foco: s.habilidades };
}

/* ───────── recolección ───────── */
const filas = loadAll().filter((r) => TYPE_TO_DISC[r.workoutType] === DISC && r.description);
const casos = [];
for (const r of filas) {
  const res = classifySession(r.description, DISC);
  if (!(res.forma === "completa" || res.forma === "ritual_activacion")) continue;
  const islasCal = [];
  const islasMain = [];
  for (let i = 0; i < res.islands.length; i++) {
    const rol = res.roles[i];
    if (rol === "preparation" || rol === "activation") islasCal.push({ texto: res.islands[i].text, rol });
    else if (rol === "main") islasMain.push(res.islands[i].text);
  }
  if (islasCal.length === 0) continue;
  const series = partirSetsPegados(reagrupar(islasCal)).map((s) => ({
    texto: s.texto,
    metros: estimateVolume(s.texto, DISC)?.cantidad ?? null,
    rolSeg: s.roles.includes("activation") ? "activacion" : "preparacion",
  }));
  if (series.some((s) => s.metros === null)) continue;
  if (series.some((s) => RE_TIEMPO.test(s.texto))) continue;
  if (series.some((s) => s.metros < 100)) continue;
  const calM = series.reduce((a, s) => a + s.metros, 0);
  if (r.plannedDistanceM != null && r.plannedDistanceM > 0 && calM > r.plannedDistanceM) continue;

  const tramos = series.map((s, i) => ({
    ...s,
    ...señales(s.texto),
    ...detectarPapel(s.texto, { esUltimo: i === series.length - 1 }),
    pos: i,
  }));
  casos.push({
    day: r.day, calM, tramos,
    zonaMain: maxZone(islasMain.join(" ")),
    sesionM: r.plannedDistanceM ?? null,
  });
}

/* ───────── salidas ───────── */
const ORD = { entrada: "E", tecnica: "T", aproximacion: "A", activacion: "X" };

if (process.argv.includes("--tsv")) {
  console.log(["cal", "pos", "n", "papel", "por", "metros", "dist", "zmax", "tec", "habs", "mat", "modo", "var", "texto"].join("\t"));
  casos.forEach((c, ci) => c.tramos.forEach((t) => {
    console.log([ci, t.pos, c.tramos.length, t.papel, t.por, t.metros, t.dist ?? "", t.zmax ?? "",
      t.tec ? 1 : 0, t.foco.join("|"), t.material ? 1 : 0, t.modo ? 1 : 0, t.variedad ? 1 : 0,
      t.texto.replace(/\t/g, " ")].join("\t"));
  }));
  process.exit(0);
}

if (process.argv.includes("--muestra")) {
  // muestra determinista: 1 de cada 3 tramos, en orden
  const todos = casos.flatMap((c, ci) => c.tramos.map((t) => ({ ci, ...t, nTramos: c.tramos.length })));
  todos.filter((_, i) => i % 3 === 0).forEach((t, k) => {
    console.log(`${String(k).padStart(3)}  cal${String(t.ci).padStart(2)} t${t.pos}/${t.nTramos - 1}  ${String(t.metros).padStart(4)}m  det=${t.papel.padEnd(12)}(${t.por})  |  ${t.texto}`);
  });
  process.exit(0);
}

const todos = casos.flatMap((c) => c.tramos);
console.log(`=== ${casos.length} calentamientos · ${todos.length} tramos ===\n`);

console.log("--- 1. FRECUENCIA DE CADA PAPEL ---");
for (const p of ["entrada", "tecnica", "aproximacion", "activacion"]) {
  const sub = todos.filter((t) => t.papel === p);
  const ms = sub.map((t) => t.metros).sort((a, b) => a - b);
  const calsCon = casos.filter((c) => c.tramos.some((t) => t.papel === p)).length;
  console.log(`  ${p.padEnd(13)} tramos=${String(sub.length).padStart(3)} (${((100 * sub.length) / todos.length).toFixed(1)}%)  ·  en ${calsCon}/${casos.length} calentamientos (${((100 * calsCon) / casos.length).toFixed(0)}%)  ·  metros mediana=${ms[Math.floor(ms.length / 2)]}  min=${ms[0]} max=${ms[ms.length - 1]}`);
}

console.log("\n--- 1b. por qué se decidió (regla que disparó) ---");
const porRegla = new Map();
for (const t of todos) {
  const k = `${t.papel} ← ${t.por}`;
  porRegla.set(k, (porRegla.get(k) ?? 0) + 1);
}
[...porRegla.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${String(v).padStart(3)}  ${k}`));

console.log("\n--- 2. ¿CUÁNTOS PAPELES POR CALENTAMIENTO? ---");
const nPap = new Map();
for (const c of casos) {
  const k = new Set(c.tramos.map((t) => t.papel)).size;
  nPap.set(k, (nPap.get(k) ?? 0) + 1);
}
[...nPap.entries()].sort().forEach(([k, v]) => console.log(`  ${k} papel(es) distintos: ${v} calentamientos (${((100 * v) / casos.length).toFixed(0)}%)`));
const nTr = new Map();
for (const c of casos) nTr.set(c.tramos.length, (nTr.get(c.tramos.length) ?? 0) + 1);
console.log("  tramos por calentamiento: " + [...nTr.entries()].sort().map(([k, v]) => `${k}→${v}`).join("  "));

console.log("\n--- 3. LA SECUENCIA (E=entrada T=tecnica A=aproximacion X=activacion) ---");
const seqs = new Map();
for (const c of casos) {
  const s = c.tramos.map((t) => ORD[t.papel]).join("");
  seqs.set(s, (seqs.get(s) ?? 0) + 1);
}
[...seqs.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${k.padEnd(6)} ${v}`));

console.log("\n--- 4. ¿EL ORDEN ES FIJO? posición relativa media de cada papel ---");
for (const p of ["entrada", "tecnica", "aproximacion", "activacion"]) {
  const sub = casos.flatMap((c) => c.tramos.filter((t) => t.papel === p).map((t) => (c.tramos.length === 1 ? 0.5 : t.pos / (c.tramos.length - 1))));
  if (!sub.length) continue;
  const media = sub.reduce((a, b) => a + b, 0) / sub.length;
  const prim = casos.flatMap((c) => c.tramos.filter((t) => t.papel === p).map((t) => t.pos === 0)).filter(Boolean).length;
  const ult = casos.flatMap((c) => c.tramos.filter((t) => t.papel === p).map((t) => t.pos === c.tramos.length - 1)).filter(Boolean).length;
  console.log(`  ${p.padEnd(13)} pos.relativa media=${media.toFixed(2)}  ·  va primero ${prim}/${sub.length} (${((100 * prim) / sub.length).toFixed(0)}%)  ·  va último ${ult}/${sub.length} (${((100 * ult) / sub.length).toFixed(0)}%)`);
}

console.log("\n--- 5. PARES ORDENADOS: ¿quién va antes que quién? ---");
const pares = new Map();
for (const c of casos) {
  for (let i = 0; i < c.tramos.length - 1; i++) {
    const k = `${ORD[c.tramos[i].papel]}→${ORD[c.tramos[i + 1].papel]}`;
    pares.set(k, (pares.get(k) ?? 0) + 1);
  }
}
[...pares.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${k}  ${v}`));

console.log("\n--- 6. ¿EL ORDEN ES MONÓTONO? los dos modelos, mismos datos ---");
function monotonia(key, rank) {
  let ok = 0;
  const rotos = [];
  for (const c of casos) {
    const r = c.tramos.map((t) => rank[t[key]]);
    if (r.every((v, i) => i === 0 || v >= r[i - 1])) ok++;
    else rotos.push(c);
  }
  return { ok, rotos };
}
const mA = monotonia("papel", { entrada: 0, tecnica: 1, aproximacion: 2, activacion: 3 });
const mB = monotonia("papelB", { entrada: 0, aproximacion: 1, activacion: 2 });
console.log(`  MODELO A (E<T<A<X):  ${mA.ok}/${casos.length} = ${((100 * mA.ok) / casos.length).toFixed(1)}% monótonos`);
console.log(`  MODELO B (E<A<X):    ${mB.ok}/${casos.length} = ${((100 * mB.ok) / casos.length).toFixed(1)}% monótonos`);
console.log("  rotos en el MODELO B:");
for (const c of mB.rotos) console.log(`    ${c.day}  ${c.tramos.map((t) => ORD[t.papelB]).join("")}  ::  ${c.tramos.map((t) => t.texto.slice(0, 32)).join("  |  ")}`);

console.log("\n--- 6b. ¿Y SI EL ORDEN LO DA OTRA COSA? la ESCALERA de la repetición ---");
let escOk = 0, escMed = 0, conDist = 0;
for (const c of casos) {
  if (c.tramos.length < 2) continue;
  const d = c.tramos.map((t) => t.dist).filter((x) => x != null);
  if (d.length !== c.tramos.length) continue;
  conDist++;
  if (d.every((v, i) => i === 0 || v >= d[i - 1])) escOk++;
  // sin el último tramo (que suele ser la activación, corta por definición)
  const sinUlt = d.slice(0, -1);
  if (sinUlt.every((v, i) => i === 0 || v >= sinUlt[i - 1])) escMed++;
}
console.log(`  distancia de la repetición NO DECRECIENTE: ${escOk}/${conDist} (${((100 * escOk) / conDist).toFixed(1)}%)`);
console.log(`  … ignorando el último tramo:               ${escMed}/${conDist} (${((100 * escMed) / conDist).toFixed(1)}%)`);
let volOk = 0;
for (const c of casos) {
  if (c.tramos.length < 2) continue;
  const v = c.tramos.slice(0, -1).map((t) => t.metros);
  if (v.every((x, i) => i === 0 || x >= v[i - 1])) volOk++;
}
console.log(`  metros del tramo no decrecientes (sin el último): ${volOk}/${casos.filter((c) => c.tramos.length >= 2).length}`);

console.log("\n--- 6c. LA ETIQUETA TÉCNICA, ¿de qué papel cuelga? (modelo B) ---");
const focoPorB = new Map();
for (const t of todos) {
  if (!t.foco.length) continue;
  focoPorB.set(t.papelB, (focoPorB.get(t.papelB) ?? 0) + 1);
}
const totalB = new Map();
for (const t of todos) totalB.set(t.papelB, (totalB.get(t.papelB) ?? 0) + 1);
for (const [p, n] of [...totalB.entries()].sort()) {
  const f = focoPorB.get(p) ?? 0;
  console.log(`  ${p.padEnd(13)} ${String(f).padStart(3)}/${String(n).padStart(3)} tramos llevan foco técnico (${((100 * f) / n).toFixed(0)}%)`);
}

console.log("\n--- 7. ACTIVACIÓN vs ZONA DEL PRINCIPAL (solo texto del principal) ---");
const porZona = new Map();
for (const c of casos) {
  const k = c.zonaMain == null ? "sin zona" : "Z" + c.zonaMain;
  if (!porZona.has(k)) porZona.set(k, []);
  porZona.get(k).push(c);
}
[...porZona.entries()].sort().forEach(([k, v]) => {
  const con = v.filter((c) => c.tramos.some((t) => t.papel === "activacion")).length;
  console.log(`  ${k.padEnd(9)} n=${String(v.length).padStart(2)}  con activación=${String(con).padStart(2)} (${((100 * con) / v.length).toFixed(0)}%)`);
});

console.log("\n--- 8. HABILIDADES TÉCNICAS: cuáles y dónde ---");
const habs = new Map();
for (const t of todos) for (const h of t.foco) {
  if (!habs.has(h)) habs.set(h, { n: 0, porPapel: new Map() });
  const e = habs.get(h);
  e.n++;
  e.porPapel.set(t.papel, (e.porPapel.get(t.papel) ?? 0) + 1);
}
[...habs.entries()].sort((a, b) => b[1].n - a[1].n).forEach(([h, e]) => {
  console.log(`  ${h.padEnd(13)} ${String(e.n).padStart(3)} tramos  ·  ${[...e.porPapel.entries()].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p}:${n}`).join(" ")}`);
});
const conTec = casos.filter((c) => c.tramos.some((t) => t.foco.length > 0)).length;
console.log(`  → ${conTec}/${casos.length} calentamientos (${((100 * conTec) / casos.length).toFixed(0)}%) tienen ALGUNA habilidad técnica escrita`);

console.log("\n--- 9. CONTRASTE con el rol que da el segmentador (binario) ---");
const cruce = new Map();
for (const t of todos) {
  const k = `${t.rolSeg} × ${t.papel}`;
  cruce.set(k, (cruce.get(k) ?? 0) + 1);
}
[...cruce.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${String(v).padStart(3)}  ${k}`));

/* ───────── 10. FIABILIDAD contra el etiquetado a mano ───────── */
if (process.argv.includes("--score")) {
  const fs = await import("node:fs");
  const gold = fs.readFileSync(new URL("./_semantica-gold.txt", import.meta.url), "utf8")
    .split("\n").filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => { const [i, p] = l.split("\t"); return { i: Number(i), papel: p.trim() }; });

  const muestra = casos.flatMap((c, ci) => c.tramos.map((t) => ({ ci, ...t, nTramos: c.tramos.length })))
    .filter((_, i) => i % 3 === 0);

  let okA = 0, okB = 0, nLab = 0, bordes = 0;
  const fallos = [];
  for (const g of gold) {
    const t = muestra[g.i];
    if (!t) continue;
    if (g.papel === "borde") { bordes++; continue; }
    nLab++;
    if (t.papel === g.papel) okA++; else fallos.push({ ...g, det: t.papel, por: t.por, texto: t.texto });
    // MODELO B: la técnica no es papel; el gold "tecnica" se colapsa a entrada
    // o aproximacion según si el tramo sube. Se compara solo el eje de subida.
    const goldB = g.papel === "tecnica" ? null : g.papel;
    if (goldB && t.papelB === goldB) okB++;
  }
  const nB = gold.filter((g) => g.papel !== "borde" && g.papel !== "tecnica").length;
  console.log("\n=== 10. FIABILIDAD DEL DETECTOR (contra etiquetado a mano) ===");
  console.log(`  muestra: ${gold.length} tramos  ·  ${bordes} descartados por BORDE MAL PUESTO (${((100 * bordes) / gold.length).toFixed(1)}%)`);
  console.log(`  MODELO A (4 papeles): ${okA}/${nLab} = ${((100 * okA) / nLab).toFixed(1)}% sobre tramos bien delimitados`);
  console.log(`                        ${okA}/${gold.length} = ${((100 * okA) / gold.length).toFixed(1)}% de punta a punta (contando los bordes como fallo)`);
  console.log(`  MODELO B (3 papeles): ${okB}/${nB} = ${((100 * okB) / nB).toFixed(1)}% (solo el eje sube/no sube)`);
  console.log("\n  fallos del MODELO A:");
  for (const f of fallos) console.log(`    a mano=${f.papel.padEnd(13)} detectado=${f.det.padEnd(13)}(${f.por})  ${f.texto.slice(0, 60)}`);
}

/* ── 11. Los que ROMPEN el orden de papeles, ¿siguen la ESCALERA? ── */
if (process.argv.includes("--escalera")) {
  const RANKB = { entrada: 0, aproximacion: 1, activacion: 2 };
  const rotos = casos.filter((c) => { const r = c.tramos.map((t) => RANKB[t.papelB]); return !r.every((v, i) => i === 0 || v >= r[i - 1]); });
  let esc = 0;
  console.log(`\n=== 11. ¿LA ESCALERA explica los ${rotos.length} que rompen el orden? ===`);
  for (const c of rotos) {
    const d = c.tramos.map((t) => t.dist);
    const ok = d.every((v, i) => i === 0 || (v != null && d[i - 1] != null && v >= d[i - 1]));
    if (ok) esc++;
    console.log(`  ${ok ? "ESCALERA " : "ni una ni"}  ${c.day}  distancias=${d.join("→")}  papeles=${c.tramos.map((t) => ORD[t.papelB]).join("")}`);
  }
  console.log(`  → ${esc}/${rotos.length} de los que rompen el orden de PAPELES respetan la escalera de DISTANCIA`);
}
