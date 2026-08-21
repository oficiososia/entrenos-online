/**
 * SOLO LECTURA. Cuánto detecta el pegado DESPUÉS del arreglo, sobre su corpus.
 *
 * ## Aviso de método, para no medirme a mí mismo
 *
 * El 2,2 % / 0,0 % de recall del léxico viejo (`ACCESSORY_HINTS`) se midió
 * contra los papeles que asigna el segmentador. Como el pegado AHORA usa ese
 * mismo segmentador, medir su recall contra la misma referencia daría 100 % por
 * construcción y no probaría nada.
 *
 * Así que aquí se mide otra cosa, que sí es independiente y observable: **qué
 * saca el pegado de punta a punta**. Antes, un pegado de sesión completa
 * producía UNA fila con la serie principal (o, si la etiqueta lo rompía, con el
 * calentamiento) y las demás partes no llegaban nunca a la pantalla. Ahora cada
 * parte es una fila.
 *
 * Lo que respalda que los papeles sean los buenos NO es este número, es que el
 * segmentador portado da 604/604 resultados idénticos al módulo calibrado
 * contra sus dos años (`_tp-port-equivalencia.ts`).
 */
import fs from "node:fs";
import path from "node:path";

import { parseTrainingPeaksPaste, piezasAccesorias } from "@/lib/workouts/import-trainingpeaks";
import { sportToDiscipline } from "@/lib/workouts/import-trainingpeaks";
import type { DisciplineCode } from "@/lib/workouts/parser";

const ORIGEN = "C:/Users/migue/Desktop/historico-tp";

/** `ACCESSORY_HINTS`, LITERAL del importador ANTES del arreglo. */
const ACCESSORY_HINTS_VIEJO =
  /\b(calentamiento|calentar|calienta|warm[\s-]?up|\bwu\b|\bcal\b|vuelta\s+a\s+la\s+calma|enfriamiento|cool[\s-]?down|\bcd\b|soltar|aflojar|t[eé]cnica|drills?|educativos?|estiramientos?)\b/i;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      /* nada */
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const casos: Array<{ desc: string; disc: DisciplineCode }> = [];
for (const anio of ["y2425", "y2526"]) {
  const f = path.join(ORIGEN, anio, "workouts.csv");
  if (!fs.existsSync(f)) {
    console.log(`FALLO: no existe ${f} — la cifra de abajo NO es sobre el corpus entero`);
    continue;
  }
  const tabla = parseCsv(fs.readFileSync(f, "utf8"));
  const head = tabla[0] ?? [];
  const iDesc = head.findIndex((h) => h.trim() === "WorkoutDescription");
  const iType = head.findIndex((h) => h.trim() === "WorkoutType");
  for (const r of tabla.slice(1)) {
    const desc = (r[iDesc] ?? "").trim();
    const disc = sportToDiscipline(r[iType] ?? "");
    if (!desc || !disc) continue;
    casos.push({ desc, disc });
  }
}

console.log(`POBLACIÓN: ${casos.length} descripciones de nado/bici/carrera`);
console.log(`  fuente: historico-tp/{y2425,y2526}/workouts.csv, solo las columnas de la lista blanca\n`);

let conAccesorias = 0;
let totalAccesorias = 0;
let totalPartes = 0;
let cazabaElLexicoViejo = 0;
const porDisc = new Map<string, { n: number; conAcc: number; acc: number }>();

for (const { desc, disc } of casos) {
  const r = parseTrainingPeaksPaste(desc, { discipline: disc });
  const acc = r.workouts.flatMap((w) => piezasAccesorias(w));
  const partes = r.workouts.reduce((a, w) => a + w.lines.length, 0);
  totalPartes += partes;
  totalAccesorias += acc.length;
  if (acc.length > 0) conAccesorias++;
  if (ACCESSORY_HINTS_VIEJO.test(desc)) cazabaElLexicoViejo++;

  const d = porDisc.get(disc) ?? { n: 0, conAcc: 0, acc: 0 };
  d.n++;
  if (acc.length > 0) d.conAcc++;
  d.acc += acc.length;
  porDisc.set(disc, d);
}

const pct = (a: number, b: number) => (b ? ((a / b) * 100).toFixed(1) + " %" : "—");

console.log("DE PUNTA A PUNTA — qué saca el pegado ahora");
console.log("-".repeat(70));
console.log(`  entrenos con al menos una parte accesoria recuperada: ${conAccesorias}/${casos.length} (${pct(conAccesorias, casos.length)})`);
console.log(`  partes accesorias recuperadas en total:               ${totalAccesorias}`);
console.log(`  partes totales que llegan a la pantalla:              ${totalPartes}`);
console.log(`  ANTES llegaban a la pantalla:                         ${casos.length} (una fila por entreno, solo la principal)`);
console.log();

console.log("POR DISCIPLINA");
console.log("-".repeat(70));
for (const [d, v] of [...porDisc].sort()) {
  console.log(`  ${d.padEnd(10)} n=${String(v.n).padStart(4)}  con accesorias: ${String(v.conAcc).padStart(4)} (${pct(v.conAcc, v.n)})  partes accesorias: ${v.acc}`);
}
console.log();

console.log("EL LÉXICO VIEJO, PARA COMPARAR");
console.log("-".repeat(70));
console.log(`  descripciones donde ACCESSORY_HINTS encontraba ALGUNA palabra suya: ${cazabaElLexicoViejo}/${casos.length} (${pct(cazabaElLexicoViejo, casos.length)})`);
console.log(`  y aun encontrándola, solo servía para decidir «esto es una sesión»:`);
console.log(`  las partes accesorias no llegaban a la pantalla NUNCA (0), porque`);
console.log(`  la fila pintaba una sola cadena, la de la serie principal.`);
