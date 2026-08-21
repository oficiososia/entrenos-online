/**
 * SOLO LECTURA. Saca de su corpus casos reales para usarlos como fixture del
 * test del segmentador: uno por forma y disciplina, con su clasificación.
 */
import fs from "node:fs";
import path from "node:path";

import { classifySession, mergeRuns } from "@/lib/workouts/segmentar-sesion";
import type { DisciplineCode } from "@/lib/workouts/parser";

const ORIGEN = "C:/Users/migue/Desktop/historico-tp";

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

function discOf(t: string): DisciplineCode | null {
  const s = t.trim().toLowerCase();
  if (s === "swim") return "natacion";
  if (s === "bike") return "ciclismo";
  if (s === "run") return "carrera";
  return null;
}

const casos: Array<{ desc: string; disc: DisciplineCode }> = [];
for (const anio of ["y2425", "y2526"]) {
  const f = path.join(ORIGEN, anio, "workouts.csv");
  if (!fs.existsSync(f)) continue;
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

// Uno por (disciplina × forma), el MÁS CORTO que tenga los tres actos, para que
// el fixture sea legible sin dejar de ser suyo.
const elegidos = new Map<string, { desc: string; disc: DisciplineCode }>();
for (const c of casos) {
  const r = classifySession(c.desc, c.disc);
  const tresActos = r.nPrep > 0 && r.nCool > 0 && r.roles.includes("main");
  const clave = `${c.disc}|${r.forma}|${tresActos ? "3actos" : "parcial"}`;
  const prev = elegidos.get(clave);
  if (c.desc.length < 210 && (!prev || c.desc.length < prev.desc.length)) {
    elegidos.set(clave, c);
  }
}

for (const [clave, c] of [...elegidos.entries()].sort()) {
  const r = classifySession(c.desc, c.disc);
  console.log("=".repeat(78));
  console.log(clave);
  console.log("desc:", JSON.stringify(c.desc));
  console.log(`  forma=${r.forma} emitible=${r.emitible} nPrep=${r.nPrep} nAct=${r.nAct} nCool=${r.nCool}`);
  console.log("  tramos:");
  for (const t of mergeRuns(r)) console.log(`    ${String(t.role).padEnd(12)} ${JSON.stringify(t.text)}`);
}
