/**
 * mode-sweep.ts — A/B de los 4 MODOS DE BLOQUE legibles (base/calidad/descarga/
 * afinamiento) sobre vectores de zona canonicos de una semana BUILD, corto
 * (olimpico) y largo (IM). PURO (sin BD, sin IA): mide el EFECTO REAL de cada modo
 * sobre la distribucion de zona (bandas low/mid/high) y las horas, y DEMUESTRA que
 * calidad/afinamiento apuntan a la banda CORRECTA segun la distancia (Z5+ en
 * corta, Z3-Z4 en larga). Hermano de scripts/eval/dial-sweep.ts (que barre los
 * diales crudos); este barre la capa de modos que los envuelve.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/mode-sweep.ts
 *
 * Cada modo se compara contra el NEUTRO (applyZoneEmphasis sin modo) DEL MISMO
 * escenario (misma fase + misma distancia), asi el phase_sequence_factor (que ya
 * esta en ambos) se cancela y solo queda el delta del MODO.
 */
import { applyZoneEmphasis, type ZoneTargetRow } from "@/lib/periodization/zone-emphasis";
import {
  applyBlockMode,
  blockModeToEngineParams,
  BLOCK_MODES,
  distanceQualityBand,
  type BlockMode,
} from "@/lib/periodization/block-modes";

type Row = ZoneTargetRow;

// Vectores base representativos de una semana BUILD con las 3 bandas pobladas
// (identicos en espiritu a los de dial-sweep.ts para poder comparar de un vistazo).
const BASE_SHORT: Row[] = [
  { zone_code: "Z1", target_pct: 28 },
  { zone_code: "Z2", target_pct: 30 },
  { zone_code: "Z3", target_pct: 14 },
  { zone_code: "Z4", target_pct: 16 },
  { zone_code: "Z5", target_pct: 8 },
  { zone_code: "Z6", target_pct: 4 },
];
const BASE_LONG: Row[] = [
  { zone_code: "Z1", target_pct: 34 },
  { zone_code: "Z2", target_pct: 40 },
  { zone_code: "Z3", target_pct: 13 },
  { zone_code: "Z4", target_pct: 9 },
  { zone_code: "Z5", target_pct: 3 },
  { zone_code: "Z6", target_pct: 1 },
];

type Band = "low" | "mid" | "high";
const bandOf = (z: string): Band =>
  z === "Z1" || z === "Z2" ? "low" : z === "Z3" || z === "Z4" ? "mid" : "high";
const bandSum = (rows: Row[]) => {
  const acc = { low: 0, mid: 0, high: 0 };
  for (const r of rows) acc[bandOf(r.zone_code)] += r.target_pct;
  return acc;
};
const sign = (x: number) => (x >= 0 ? "+" : "");
const pad = (x: number, w = 5) => x.toFixed(1).padStart(w);
const padS = (s: string, w: number) => s.padEnd(w);

function sweepModes(label: string, base: Row[], distanceBand: "short" | "long") {
  const qBand = distanceQualityBand(distanceBand);
  console.log(`\n### ${label} · banda de calidad de esta distancia = ${qBand === "mid" ? "MEDIA (Z3-Z4)" : "ALTA (Z5+)"}`);
  const neutral = bandSum(applyZoneEmphasis({ baseZoneTargets: base, phase: "build", distanceBand }).zoneTargets);
  console.log(
    `  ${padS("neutro (sin modo)", 13)}  low(Z1-2)=${pad(neutral.low)}  mid(Z3-4)=${pad(neutral.mid)}  high(Z5+)=${pad(neutral.high)}   horas ×1.00`,
  );
  for (const mode of BLOCK_MODES as BlockMode[]) {
    const res = applyBlockMode({ baseZoneTargets: base, phase: "build", mode, distanceBand });
    const b = bandSum(res.zoneTargets);
    console.log(
      `  ${padS(mode, 13)}  low(Z1-2)=${pad(b.low)}  mid(Z3-4)=${pad(b.mid)}  high(Z5+)=${pad(b.high)}` +
        `   horas ×${res.hoursMultiplier.toFixed(2)}` +
        `   Δvs0: low ${sign(b.low - neutral.low)}${(b.low - neutral.low).toFixed(1)}` +
        ` · mid ${sign(b.mid - neutral.mid)}${(b.mid - neutral.mid).toFixed(1)}` +
        ` · high ${sign(b.high - neutral.high)}${(b.high - neutral.high).toFixed(1)}`,
    );
  }
}

console.log(`=== A/B DE MODOS DE BLOQUE (build week, puro applyBlockMode) ===`);
console.log(`Modos: ${BLOCK_MODES.join(" · ")}   |   calidad/afinamiento son distance-aware`);
console.log(`Lectura: cada fila = share (%) por banda tras aplicar el modo; Δvs0 = delta contra el neutro del MISMO escenario.`);

for (const [label, base, db] of [
  ["OLIMPICO (short)", BASE_SHORT, "short"],
  ["IRONMAN (long)", BASE_LONG, "long"],
] as const) {
  sweepModes(label, base, db);
}

// Traduccion modo->knobs (lo que consume la integracion futura): horas + diales + qualityBias.
console.log(`\n### Traduccion modo → knobs (blockModeToEngineParams)`);
for (const db of ["short", "long"] as const) {
  console.log(`  distancia = ${db}:`);
  for (const mode of BLOCK_MODES as BlockMode[]) {
    const p = blockModeToEngineParams(mode, db);
    const dials = Object.keys(p.dials).length ? JSON.stringify(p.dials) : "{}";
    const q = p.qualityBias.band
      ? `${p.qualityBias.band}×(1${p.qualityBias.strength >= 0 ? "+" : ""}${p.qualityBias.strength}·DIAL_SCALE)`
      : "—";
    console.log(`    ${padS(mode, 13)} horas ×${p.hoursMultiplier.toFixed(2)}  dials ${padS(dials, 30)} calidad ${q}`);
  }
}

// Resumen legible: que hace cada modo, en una linea.
console.log(`\n### Que hace cada modo (resumen coach-legible)`);
console.log(`  base        → mas volumen, distribucion a Z1/Z2 (base aerobica).`);
console.log(`  calidad     → volumen normal, sube la calidad de su distancia (Z3-Z4 larga / Z5+ corta).`);
console.log(`  descarga    → volumen bajo↓↓, CONSERVA la calidad: el recorte cae entero en el aerobico (P8).`);
console.log(`  afinamiento → volumen bajo↓, MANTIENE la calidad de su distancia (taper: recorta volumen, sostiene intensidad).`);
