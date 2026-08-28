/**
 * LA BAJADA, DESPEJADA DE SUS DATOS — sobre su biblioteca exportada.
 *
 * Corre `derivarDescansoAbierto` (lib/workouts/descanso-derivado.ts) contra el
 * export del calendario de TrainingPeaks y enseña, fila a fila:
 *
 *   · el CONTROL: donde el descanso está escrito, el residuo tiene que ser 0
 *   · el RESCATE: donde pone «bajada», cuántos segundos salen por hueco
 *   · lo que NO se puede despejar, con su motivo
 *   · cómo queda la medida ANTES y DESPUÉS de meter el descanso derivado
 *
 * SOLO LECTURA: lee un CSV del disco y no toca la base ni escribe nada.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.v2.json scripts/eval/_bajada-derivada.ts [ruta.csv]
 */
import { readFileSync } from "node:fs";

import { measureHardness } from "@/lib/workouts/hardness";
import {
  derivarDescansoAbierto,
  textoDescansoDerivado,
} from "@/lib/workouts/descanso-derivado";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

const RUTA =
  process.argv[2] ??
  "C:/Users/migue/Desktop/historico-tp/biblioteca/2026-08-17_a_21_ciclismo-Z6-D.MA_50.csv";

/** CSV con comillas dobles escapadas por duplicación — el formato del export. */
function leerCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let campo = "";
  let fila: string[] = [];
  let enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else enComillas = false;
      } else campo += c;
    } else if (c === '"') enComillas = true;
    else if (c === ",") {
      fila.push(campo);
      campo = "";
    } else if (c === "\n") {
      fila.push(campo);
      campo = "";
      filas.push(fila);
      fila = [];
    } else if (c !== "\r") campo += c;
  }
  if (campo.length > 0 || fila.length > 0) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}

const mmss = (s: number) => `${Math.floor(s / 60)}’${String(Math.round(s % 60)).padStart(2, "0")}`;

function main() {
  const filas = leerCsv(readFileSync(RUTA, "utf8"));
  const cab = filas[0]!;
  const iTitle = cab.indexOf("Title");
  const iDesc = cab.indexOf("WorkoutDescription");
  const iDur = cab.indexOf("PlannedDuration");
  const iTipo = cab.indexOf("WorkoutType");

  console.log(`FUENTE: ${RUTA}`);
  console.log(`FILAS: ${filas.length - 1}\n`);

  const controles: string[] = [];
  const derivados: string[] = [];
  const rechazados: string[] = [];
  /** Segundos por hueco agrupados por texto, para ver la consistencia. */
  const porTexto = new Map<string, number[]>();

  for (const f of filas.slice(1)) {
    const desc = f[iDesc];
    if (!desc) continue;
    const titulo = f[iTitle] ?? "?";
    const plannedS = Number(f[iDur] ?? 0) * 3600;
    const disciplina =
      f[iTipo] === "Bike" ? "ciclismo" : f[iTipo] === "Run" ? "carrera" : "natacion";
    const p = parseWorkoutDescription(desc, disciplina);
    const d = derivarDescansoAbierto(p.structure, plannedS);
    const etiqueta = `${titulo.padEnd(16)} ${JSON.stringify(desc).slice(0, 62)}`;

    if (d.estado === "derivado") {
      derivados.push(
        `  ${etiqueta}\n` +
          `      planned ${mmss(plannedS)} − trabajo ${mmss(d.trabajoS)} − descanso escrito ${mmss(d.descansoEscritoS)}` +
          ` = ${mmss(d.residuoS)} / ${d.huecos} huecos = ${textoDescansoDerivado(d.segundosPorHueco)}`,
      );
      const lista = porTexto.get(desc) ?? [];
      lista.push(d.segundosPorHueco);
      porTexto.set(desc, lista);
    } else if (d.motivo === "sin-huecos") {
      const residuo = plannedS - d.trabajoS - d.descansoEscritoS;
      controles.push(
        `  ${etiqueta}\n` +
          `      planned ${mmss(plannedS)} − trabajo ${mmss(d.trabajoS)} − descanso ${mmss(d.descansoEscritoS)}` +
          ` = ${residuo.toFixed(1)} s  ${Math.abs(residuo) < 1 ? "✓ CUADRA" : "← no cuadra"}`,
      );
    } else {
      rechazados.push(
        `  ${etiqueta}\n      motivo: ${d.motivo}` +
          (d.residuoS !== undefined
            ? `  (residuo ${mmss(d.residuoS)} entre ${d.huecos} huecos = ${mmss(d.residuoS / d.huecos)} cada uno)`
            : ""),
      );
    }
  }

  console.log(`── EL CONTROL: sin huecos, la resta tiene que dar 0 (${controles.length} filas)`);
  for (const c of controles) console.log(c);

  console.log(`\n── EL RESCATE: donde pone «bajada» (${derivados.length} filas)`);
  for (const c of derivados) console.log(c);

  console.log(`\n── NO DERIVABLE (${rechazados.length} filas)`);
  for (const c of rechazados) console.log(c);

  console.log(`\n── CONSISTENCIA por texto (el mismo texto debe dar el mismo número)`);
  for (const [texto, valores] of porTexto) {
    const unicos = [...new Set(valores.map((v) => Math.round(v)))];
    const marca = unicos.length === 1 ? "✓" : "⚠ DISCREPAN";
    console.log(`  ${marca} ${unicos.map((v) => mmss(v)).join(" / ")}   ${JSON.stringify(texto).slice(0, 62)}`);
  }

  // ── Cómo queda la medida, antes y después ────────────────────────────────
  console.log(`\n── LA MEDIDA con y sin el descanso derivado (un caso de cada forma)`);
  const vistos = new Set<string>();
  for (const f of filas.slice(1)) {
    const desc = f[iDesc];
    if (!desc || vistos.has(desc)) continue;
    vistos.add(desc);
    const plannedS = Number(f[iDur] ?? 0) * 3600;
    const p = parseWorkoutDescription(desc, "ciclismo");
    const d = derivarDescansoAbierto(p.structure, plannedS);
    if (d.estado !== "derivado") continue;
    const sin = measureHardness(p.structure, { cellZone: "Z6" });
    const con = measureHardness(p.structure, {
      cellZone: "Z6",
      descansoAbiertoS: d.segundosPorHueco,
    });
    console.log(`  ${JSON.stringify(desc).slice(0, 66)}`);
    console.log(
      `      Z6 ${sin.zoneSeconds}  piezas ${sin.pieces} (trabajo ${sin.piezasDeTrabajo})  cont ${sin.continuity.toFixed(3)}` +
        `   ·   SIN derivar: dens ${sin.density.toFixed(3)} fiable=${sin.densityReliable} dureza ${sin.hardness.toFixed(3)}` +
        `   ·   CON derivar: dens ${con.density.toFixed(3)} fiable=${con.densityReliable} dureza ${con.hardness.toFixed(3)}`,
    );
  }
}

main();
