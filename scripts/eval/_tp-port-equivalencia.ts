/**
 * SOLO LECTURA. ¿El port a TypeScript se comporta EXACTAMENTE igual que el
 * `segmenta.mjs` original?
 *
 * Corre los dos sobre TODO el corpus de TrainingPeaks del entrenador y compara
 * islas, papeles, forma y texto del principal. Cualquier diferencia es un
 * descalibrado introducido al portar.
 */
import fs from "node:fs";
import path from "node:path";

import * as port from "@/lib/workouts/segmentar-sesion";
import type { DisciplineCode } from "@/lib/workouts/parser";

const ORIGEN = "C:/Users/migue/Desktop/historico-tp";

/* ── lectura del corpus (solo las columnas de la lista blanca) ──────────── */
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
      /* el salto real lo marca \n */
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

function discOf(t: string): DisciplineCode | null {
  const s = t.trim().toLowerCase();
  if (s === "swim") return "natacion";
  if (s === "bike") return "ciclismo";
  if (s === "run") return "carrera";
  return null;
}

async function main() {
  const orig = await import(`file:///${ORIGEN}/extraccion/_script/segmenta.mjs`);

  const casos: Array<{ desc: string; disc: DisciplineCode }> = [];
  for (const anio of ["y2425", "y2526"]) {
    const f = path.join(ORIGEN, anio, "workouts.csv");
    if (!fs.existsSync(f)) {
      console.log(`AVISO: no existe ${f}`);
      continue;
    }
    const tabla = parseCsv(fs.readFileSync(f, "utf8"));
    const head = tabla[0] ?? [];
    const iDesc = head.findIndex((h) => h.trim() === "WorkoutDescription");
    const iType = head.findIndex((h) => h.trim() === "WorkoutType");
    for (const r of tabla.slice(1)) {
      const desc = (r[iDesc] ?? "").trim();
      const disc = discOf(r[iType] ?? "");
      if (!desc || !disc) continue;
      casos.push({ desc, disc });
    }
  }

  console.log(`población: ${casos.length} descripciones de nado/bici/carrera\n`);

  let iguales = 0;
  const difs: string[] = [];
  for (const { desc, disc } of casos) {
    const a = orig.classifySession(desc, disc);
    const b = port.classifySession(desc, disc);

    const mismo =
      a.text === b.text &&
      a.islands.length === b.islands.length &&
      a.islands.every(
        (isl: { start: number; end: number; text: string }, i: number) =>
          isl.start === b.islands[i].start &&
          isl.end === b.islands[i].end &&
          isl.text === b.islands[i].text,
      ) &&
      JSON.stringify(a.roles) === JSON.stringify(b.roles) &&
      a.mainText === b.mainText &&
      a.forma === b.forma &&
      a.emitible === b.emitible &&
      a.nPrep === b.nPrep &&
      a.nAct === b.nAct &&
      a.nCool === b.nCool;

    if (mismo) iguales++;
    else if (difs.length < 8) {
      difs.push(
        [
          `disciplina: ${disc}`,
          `desc: ${JSON.stringify(desc.slice(0, 110))}`,
          `  islas   orig=${a.islands.length} port=${b.islands.length}`,
          `  roles   orig=${JSON.stringify(a.roles)}`,
          `          port=${JSON.stringify(b.roles)}`,
          `  forma   orig=${a.forma} port=${b.forma}`,
          `  main    orig=${JSON.stringify(a.mainText.slice(0, 70))}`,
          `          port=${JSON.stringify(b.mainText.slice(0, 70))}`,
        ].join("\n"),
      );
    }
  }

  const pct = casos.length ? ((iguales / casos.length) * 100).toFixed(2) : "—";
  console.log(`idénticas: ${iguales}/${casos.length} (${pct} %)`);
  if (iguales !== casos.length) {
    console.log(`\nDIFERENCIAS (primeras ${difs.length}):\n`);
    for (const d of difs) console.log(d + "\n");
    process.exitCode = 1;
  } else {
    console.log("\nEl port es EQUIVALENTE al original sobre todo el corpus.");
  }
}

void main();
