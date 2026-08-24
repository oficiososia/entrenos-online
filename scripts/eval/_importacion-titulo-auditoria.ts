/**
 * AUDITORÍA DE LA IMPORTACIÓN POR TÍTULO — contra sus exports reales.
 *
 * No comprueba que el código "compile": comprueba las tres cosas que, si
 * fallan, meten su biblioteca en la celda equivocada o le cambian el texto.
 *
 *   1. **EL TEXTO, BYTE A BYTE.** El campo `WorkoutDescription` se saca dos
 *      veces: con el lector de la app y con un lector de CSV escrito aquí, sin
 *      compartir una línea con el otro. Si difieren, el lector de la app está
 *      tocando su texto. Se comparan CÓDIGOS DE PUNTO, no cadenas: un
 *      apóstrofo U+2019 cambiado por el recto no se ve mirando.
 *   2. **LA COORDENADA.** Cuántos títulos del export coloca la gramática y
 *      cuántos deja fuera, con el motivo y la lista.
 *   3. **EL MD5 PARA CRUZAR CON LA BASE.** Imprime un `VALUES` de SQL con
 *      (nivel, peldaño, md5 del texto). La pasada en seco dice «70 ya están
 *      igual»; ese SQL lo comprueba POR OTRA VÍA — Postgres calculando el md5
 *      de lo guardado contra el md5 de lo pegado, sin pasar por el plan.
 *
 * SOLO LECTURA: lee CSV del disco. No abre la base ni escribe nada.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.v2.json \
 *     scripts/eval/_importacion-titulo-auditoria.ts <ruta.csv> [más.csv...]
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { parseTrainingPeaksPaste } from "@/lib/workouts/import-trainingpeaks";
import { leerCoordenadaDelTitulo } from "@/lib/workouts/tp-title-coordinate";

/* -------------------------------------------------------------------------- */
/* Lector de CSV INDEPENDIENTE — a propósito no reusa el de la app             */
/* -------------------------------------------------------------------------- */

/**
 * RFC 4180 y nada más: comillas dobles, `""` como comilla escapada, y el salto
 * de línea DENTRO de comillas es parte del campo. No normaliza nada.
 */
function csvIndependiente(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let dentro = false;
  let i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (dentro) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 2;
          continue;
        }
        dentro = false;
        i++;
        continue;
      }
      campo += c;
      i++;
      continue;
    }
    if (c === '"') {
      dentro = true;
      i++;
      continue;
    }
    if (c === ",") {
      fila.push(campo);
      campo = "";
      i++;
      continue;
    }
    if (c === "\r" && texto[i + 1] === "\n") {
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
      i += 2;
      continue;
    }
    if (c === "\n" || c === "\r") {
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
      i++;
      continue;
    }
    campo += c;
    i++;
  }
  if (campo !== "" || fila.length > 0) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}

const md5 = (s: string) => createHash("md5").update(Buffer.from(s, "utf8")).digest("hex");

/** Dónde difieren dos cadenas, en código de punto y con nombre. */
function primeraDiferencia(a: string, b: string): string | null {
  const A = [...a];
  const B = [...b];
  const n = Math.max(A.length, B.length);
  for (let i = 0; i < n; i++) {
    if (A[i] === B[i]) continue;
    const pinta = (c: string | undefined) =>
      c === undefined ? "«nada»" : `«${c}» U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;
    return `posición ${i}: el CSV trae ${pinta(B[i])} y la app ${pinta(A[i])}`;
  }
  return null;
}

/* -------------------------------------------------------------------------- */

const rutas = process.argv.slice(2);
if (rutas.length === 0) {
  console.error("Dime al menos un CSV del export de TrainingPeaks.");
  process.exit(1);
}

let totalFilas = 0;
let totalIguales = 0;
const fugas: string[] = [];
const sinCoordenada: Array<{ fichero: string; title: string }> = [];
const conCoordenada: Array<{
  fichero: string;
  title: string;
  level: number | null;
  peldano: number | null;
  zoneCode: string | null;
  sufijo: string;
  prefijo: string;
  token: string;
  aviso: string | null;
  objetivo: string | null;
  falta: string[];
  md5: string;
}> = [];

for (const ruta of rutas) {
  const bruto = readFileSync(ruta, "utf8").replace(/^﻿/, "");
  const tabla = csvIndependiente(bruto).filter((f) => f.some((c) => c.trim() !== ""));
  const cab = tabla[0] ?? [];
  const iDesc = cab.findIndex((h) => h.trim() === "WorkoutDescription");
  const iTitle = cab.findIndex((h) => h.trim() === "Title");
  const mias = tabla.slice(1).map((f) => ({ title: f[iTitle] ?? "", desc: f[iDesc] ?? "" }));

  const suyo = parseTrainingPeaksPaste(bruto);

  console.log(`\n═══ ${ruta}`);
  console.log(`    filas en el CSV (lector propio): ${mias.length}`);
  console.log(`    entrenos que devuelve la app:    ${suyo.workouts.length}`);
  if (suyo.skipped.length > 0)
    console.log(`    descartadas por la app:          ${suyo.skipped.length} (${suyo.skipped[0]?.reason})`);

  /* ---- 1. El texto, byte a byte ---------------------------------------- */
  const porTitulo = new Map(mias.map((m) => [m.title, m.desc]));
  for (const w of suyo.workouts) {
    totalFilas++;
    const original = porTitulo.get(w.title ?? "");
    if (original === undefined) {
      fugas.push(`${ruta} · «${w.title}»: el lector propio no encuentra esa fila`);
      continue;
    }
    if (original === w.rawPaste) {
      totalIguales++;
      continue;
    }
    fugas.push(
      `${ruta} · «${w.title}»: ${primeraDiferencia(w.rawPaste, original) ?? "difieren en longitud"}` +
        `\n        CSV: ${JSON.stringify(original)}` +
        `\n        app: ${JSON.stringify(w.rawPaste)}`,
    );
  }

  /* ---- 2. La coordenada ------------------------------------------------ */
  for (const m of mias) {
    const c = leerCoordenadaDelTitulo(m.title);
    if (!c) {
      sinCoordenada.push({ fichero: ruta, title: m.title });
      continue;
    }
    conCoordenada.push({
      fichero: ruta,
      title: m.title,
      level: c.level,
      peldano: c.peldano,
      zoneCode: c.zoneCode,
      sufijo: c.objectiveSuffix,
      prefijo: c.objectivePrefix,
      token: c.objectiveToken,
      aviso: c.avisoObjetivo,
      objetivo: c.objectiveCode,
      falta: c.falta,
      md5: md5(m.desc),
    });
  }
}

console.log(`\n═══ 1. SU TEXTO, BYTE A BYTE`);
console.log(`    ${totalIguales} de ${totalFilas} idénticos código de punto a código de punto`);
if (fugas.length === 0) console.log(`    Ninguna fuga.`);
else {
  console.log(`    ⚠ ${fugas.length} FUGAS:`);
  for (const f of fugas.slice(0, 20)) console.log(`      · ${f}`);
}

console.log(`\n═══ 2. LA COORDENADA`);
console.log(`    con coordenada legible: ${conCoordenada.length}`);
console.log(`    SIN coordenada:         ${sinCoordenada.length}`);
if (sinCoordenada.length > 0) {
  const muestra = sinCoordenada.slice(0, 8).map((s) => s.title);
  console.log(`      ejemplos: ${muestra.join(" · ")}${sinCoordenada.length > 8 ? " …" : ""}`);
}
const incompletas = conCoordenada.filter((c) => c.falta.length > 0);
if (incompletas.length > 0) {
  console.log(`    con coordenada INCOMPLETA: ${incompletas.length}`);
  const motivos = new Map<string, number>();
  for (const c of incompletas) for (const f of c.falta) motivos.set(f, (motivos.get(f) ?? 0) + 1);
  for (const [m, n] of [...motivos].sort((a, b) => b[1] - a[1])) console.log(`      · ${n}× ${m}`);
}
const cuenta = (xs: string[]) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x || "(vacío)", (m.get(x || "(vacío)") ?? 0) + 1);
  return [...m].map(([s, n]) => `${s}×${n}`).join(" · ");
};
console.log(`    prefijos vistos: ${cuenta(conCoordenada.map((c) => c.prefijo))}`);
console.log(`    sufijos vistos:  ${cuenta(conCoordenada.map((c) => c.sufijo))}`);
console.log(`    el que MANDA:    ${cuenta(conCoordenada.map((c) => c.token))}`);
const conAviso = conCoordenada.filter((c) => c.aviso);
if (conAviso.length > 0) {
  console.log(`    ⚑ ${conAviso.length} títulos dicen el objetivo DOS veces:`);
  console.log(`      ${conAviso[0].aviso} (p. ej. ${conAviso[0].title})`);
}

console.log(`\n═══ 3. SQL PARA CRUZAR CON LA BASE (pégalo tal cual)`);
const colocables = conCoordenada.filter((c) => c.level !== null && c.peldano !== null);
console.log(`-- ${colocables.length} filas colocables`);
console.log(`with pegado(nivel, peldano, md5_pegado) as (values`);
console.log(
  colocables
    .map((c) => `  (${c.level}, ${c.peldano}, '${c.md5}')`)
    .join(",\n"),
);
console.log(`)`);
console.log(`select p.nivel, p.peldano,
  case when w.id is null then 'NO EXISTE en la base'
       when md5(w.description) = p.md5_pegado then 'idéntica'
       else 'DISTINTA' end as veredicto
from pegado p
left join workout_blocks b on b.level_id = p.nivel
  and b.discipline_id = (select id from disciplines where code = 'ciclismo')
  and b.zone_id = (select id from zones where code = 'Z6')
  and b.objective_id = (select id from objectives where code = '<PON_AQUI_EL_OBJETIVO>')
left join workouts w on w.block_id = b.id and w.variation_index = p.peldano
order by 1, 2;`);
