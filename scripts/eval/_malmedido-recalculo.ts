/**
 * RECÁLCULO EN SECO de las 8 columnas de métrica contra lo persistido.
 *
 * NO escribe NADA — ni siquiera importa el cliente de escritura: lee el
 * volcado local (`_malmedido-catalogo.json`) y mide con la MISMA función viva
 * (`computeWorkoutHardnessPatch`) que usa producción, pasándole la zona de la
 * celda igual que hace `scripts/backfill-hardness-metrics.ts`.
 *
 * SOLO LECTURA. No toca la base.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { measureHardness } from "@/lib/workouts/hardness";
import {
  computeWorkoutHardnessPatch,
  workoutHardnessPatchesEqual,
} from "@/lib/workouts/hardness-metrics";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const { workouts, blocks } = JSON.parse(
  readFileSync("scripts/eval/_malmedido-catalogo.json", "utf8"),
) as { workouts: any[]; blocks: any[] };

const zonaDeCelda = new Map<number, string>();
const coord = new Map<number, string>();
for (const b of blocks) {
  zonaDeCelda.set(b.id, b.zones.code);
  coord.set(b.id, `${b.disciplines.code}·${b.zones.code}·${b.objectives.code}·N${b.athlete_levels.n}`);
}

const COLS = ["measure_unit", "zone_amount", "recovery_amount", "longest_bout", "pieces", "density", "continuity", "hardness"] as const;

const difieren: any[] = [];
let iguales = 0;
let noMedibles = 0;
const motivos = new Map<string, number>();

for (const w of workouts) {
  const st = w.structure as WorkoutStructure | null;
  const cellZone = zonaDeCelda.get(w.block_id);
  const patch = computeWorkoutHardnessPatch(st, { cellZone });
  const m = measureHardness(st, { cellZone });
  if (!m.measurable) {
    noMedibles++;
    const razon = !st?.steps?.length ? "sin estructura" : "sin unidad dominante o sin trabajo cuantificable";
    motivos.set(razon, (motivos.get(razon) ?? 0) + 1);
  }
  const actual: any = {};
  for (const c of COLS) actual[c] = w[c];
  if (workoutHardnessPatchesEqual(actual, patch as any)) {
    iguales++;
    continue;
  }
  const cambios: Record<string, [unknown, unknown]> = {};
  for (const c of COLS) {
    const a = actual[c];
    const b = (patch as any)[c];
    const igual =
      a === b ||
      (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 1e-6);
    if (!igual) cambios[c] = [a, b];
  }
  difieren.push({
    id: w.id,
    coord: coord.get(w.block_id) ?? `bloque ${w.block_id}`,
    vi: w.variation_index,
    texto: String(w.description).replace(/\s+/g, " "),
    sello: w.metrics_computed_at,
    cambios,
  });
}

console.log(`entrenos                      : ${workouts.length}`);
console.log(`persistido == recalculado     : ${iguales}`);
console.log(`persistido != recalculado     : ${difieren.length}`);
console.log(`no medibles por la función viva: ${noMedibles}  ${[...motivos].map(([k,v])=>`(${k}: ${v})`).join(" ")}`);
console.log();

// ¿Qué columna se mueve más?
const porCol = new Map<string, number>();
for (const d of difieren) for (const c of Object.keys(d.cambios)) porCol.set(c, (porCol.get(c) ?? 0) + 1);
console.log("columnas que se mueven:", [...porCol].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join("  "));
console.log();

// Agrupar por FIRMA de columnas que cambian
const porFirma = new Map<string, any[]>();
for (const d of difieren) {
  const f = Object.keys(d.cambios).sort().join("+") || "(solo sello)";
  if (!porFirma.has(f)) porFirma.set(f, []);
  porFirma.get(f)!.push(d);
}
console.log("── por firma de cambio ──");
for (const [f, ds] of [...porFirma].sort((a, b) => b[1].length - a[1].length)) {
  const cs = [...new Set(ds.map((d) => d.coord.split("·").slice(0, 3).join("·")))];
  console.log(`  ${String(ds.length).padStart(4)}×  ${f}`);
  console.log(`         coords (${cs.length}): ${cs.slice(0, 6).join(" | ")}${cs.length > 6 ? " …" : ""}`);
  for (const d of ds.slice(0, 4)) {
    console.log(`         #${d.id} ${d.coord} · ${d.texto.slice(0, 70)}`);
    console.log(`            ${Object.entries(d.cambios).map(([k, [a, b]]) => `${k}: ${a} → ${b}`).join(" · ")}`);
  }
}

writeFileSync("scripts/eval/_malmedido-recalculo.json", JSON.stringify(difieren, null, 1), "utf8");
console.log(`\n(detalle en scripts/eval/_malmedido-recalculo.json)`);
