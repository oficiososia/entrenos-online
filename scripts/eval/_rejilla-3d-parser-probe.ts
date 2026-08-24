/**
 * ¿POR QUÉ NO PARSEA LA CASILLA DE BICI·Z4·PUERTO? Aislamiento del fallo.
 *
 * En la tirada del 2026-08-17 las 15 casillas de ciclismo·Z4·desarrollo_activar·N10
 * salieron con `no parsea (status=partial)` — y las 15 tenían la FORMA correcta.
 * El modelo copió la notación del propio entrenador. Este probe separa qué parte
 * del texto rompe el parser, comparando el texto SUYO (que está en el catálogo
 * con estructura guardada y válida) con el que escribe el modelo.
 *
 * SOLO LEE. Sin LLM.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json scripts/eval/_rejilla-3d-parser-probe.ts
 */

import * as dotenv from "dotenv";
import * as path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { measureHardness } from "@/lib/workouts/hardness";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

const CASOS: Array<{ etiqueta: string; texto: string; disc: "ciclismo" | "carrera" | "natacion"; zona: string }> = [
  // Lo que él escribe, palabra por palabra (workout 1262, bloque 21).
  { etiqueta: "SUYO tal cual", texto: "6x8’ PZ4, subiendo puerto", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "SUYO, apóstrofo recto", texto: "6x8' PZ4, subiendo puerto", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "SUYO sin el contexto", texto: "6x8’ PZ4", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "SUYO sin la coma", texto: "6x8’ PZ4 subiendo puerto", disc: "ciclismo", zona: "Z4" },
  // Lo que escribió el modelo: lo suyo + el recupero (que es su único trabajo).
  { etiqueta: "MODELO (suyo + r=)", texto: "6x8’ PZ4 r=3’, subiendo puerto", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "MODELO sin contexto", texto: "6x8’ PZ4 r=3’", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "MODELO, r antes de coma quitada", texto: "6x8’ PZ4 r=3’ subiendo puerto", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "MODELO, zona sin P", texto: "6x8’Z4 r=3’", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "MODELO, pieza en segundos", texto: "6x480Z4 r=3’", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "continua suya", texto: "60’ PZ4, subiendo puerto", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "continua del modelo", texto: "1x48’ PZ4, subiendo puerto", disc: "ciclismo", zona: "Z4" },
  { etiqueta: "continua del modelo sin contexto", texto: "1x48’ PZ4", disc: "ciclismo", zona: "Z4" },
  // Control: carrera y nado, misma tirada, sí parsearon.
  { etiqueta: "CONTROL carrera Z3", texto: "26x500Z3 r=15\"Z1", disc: "carrera", zona: "Z3" },
  { etiqueta: "CONTROL carrera Z4 tiempo", texto: "10x3’Z4 r=2’Z1", disc: "carrera", zona: "Z4" },
];

for (const c of CASOS) {
  const p = parseWorkoutDescription(c.texto, c.disc);
  const valida = p.structure && isValidStructure(p.structure);
  let medida = "—";
  if (valida) {
    const m = measureHardness(p.structure as WorkoutStructure, { targetZone: c.zona });
    medida = m.measurable
      ? `${Math.round(m.zoneSeconds)} ${m.unit} · continuidad ${m.shapeContinuity.toFixed(3)} · ${m.pieces} piezas`
      : "NO medible en zona";
  }
  console.log(
    `${c.etiqueta.padEnd(34)} | ${c.texto.padEnd(34)} | status=${String(p.status).padEnd(8)} | ` +
      `estructura ${valida ? "OK " : "NO "} | ${medida}`,
  );
  if (p.status !== "parsed") {
    const extra = p as unknown as { warnings?: string[]; unparsed?: string[]; reason?: string };
    if (extra.warnings?.length) console.log(`${" ".repeat(36)}warnings: ${extra.warnings.join(" · ")}`);
    if (extra.unparsed?.length) console.log(`${" ".repeat(36)}sin parsear: ${extra.unparsed.join(" | ")}`);
    if (extra.reason) console.log(`${" ".repeat(36)}motivo: ${extra.reason}`);
  }
}
