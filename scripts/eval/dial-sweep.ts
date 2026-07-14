/**
 * dial-sweep.ts — A/B de los 3 diales del coach (min/mid/max) sobre vectores de
 * zona canónicos de una semana BUILD, corto (olímpico) y largo (IM). PURO (sin
 * BD, sin IA): mide el EFECTO REAL de cada dial para decidir si es útil y si está
 * bien calibrado. Llena el hueco que los otros harnesses no cubrían
 * (macro-quality / profile-divergence NO varían coach_dial_overrides).
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/dial-sweep.ts
 *
 * Nota: aísla el efecto del dial comparando cada valor contra el NEUTRO (dial=0)
 * DEL MISMO escenario, así el phase_sequence_factor (que ya está en ambos) se
 * cancela y solo queda el delta del dial.
 */
import {
  applyZoneEmphasis,
  DIAL_SCALE,
  DIAL_HARD_CAP,
  type DialName,
  type DialValues,
} from "@/lib/periodization/zone-emphasis";

type Row = { zone_code: string; target_pct: number };

// Vectores base representativos de una semana BUILD (ANTES de fase/dial), con las
// 3 bandas pobladas. No salen de la BD: sirven para aislar el efecto del dial.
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

function sweepZoneDial(label: string, base: Row[], distanceBand: "short" | "long", dial: DialName) {
  console.log(`\n### ${label} · ${dial}`);
  const neutral = bandSum(
    applyZoneEmphasis({ baseZoneTargets: base, phase: "build", distanceBand, dials: { [dial]: 0 } as DialValues })
      .zoneTargets,
  );
  for (const v of [-1, 0, 1] as const) {
    const b = bandSum(
      applyZoneEmphasis({ baseZoneTargets: base, phase: "build", distanceBand, dials: { [dial]: v } as DialValues })
        .zoneTargets,
    );
    console.log(
      `  ${dial}=${sign(v)}${v}  low(Z1-2)=${pad(b.low)}  mid(Z3-4)=${pad(b.mid)}  high(Z5+)=${pad(b.high)}` +
        `   Δvs0: low ${sign(b.low - neutral.low)}${(b.low - neutral.low).toFixed(1)}` +
        ` · mid ${sign(b.mid - neutral.mid)}${(b.mid - neutral.mid).toFixed(1)}` +
        ` · high ${sign(b.high - neutral.high)}${(b.high - neutral.high).toFixed(1)}`,
    );
  }
}

console.log(`=== A/B DE DIALES DEL COACH (build week, puro applyZoneEmphasis) ===`);
console.log(`DIAL_SCALE=${DIAL_SCALE} (swing por punto)  DIAL_HARD_CAP=${DIAL_HARD_CAP} (tope combinado)`);

for (const [label, base, db] of [
  ["OLÍMPICO (short)", BASE_SHORT, "short"],
  ["IRONMAN (long)", BASE_LONG, "long"],
] as const) {
  for (const dial of ["volume_vs_intensity", "progresion_base_vs_especifico"] as DialName[]) {
    sweepZoneDial(label, base, db, dial);
  }
}

// volume_vs_intensity ADEMÁS mueve las HORAS ±12% (seed-plan-volume-core.ts:323).
console.log(`\n### volume_vs_intensity · efecto en HORAS (±12%, [heurística])`);
for (const v of [-1, 0, 1]) console.log(`  dial=${sign(v)}${v}  horas × ${(1 + v * 0.12).toFixed(2)}`);

// limiter_emphasis escala k del sesgo del limitador: 0 → 0.10 → 0.20.
console.log(`\n### limiter_emphasis · escala k del sesgo del limitador (bonus_pp ≈ k×gap×100)`);
const kOf = (d: number) => Math.max(0, Math.min(0.2, ((Math.max(-1, Math.min(1, d)) + 1) / 2) * 0.2));
for (const v of [-1, 0, 1]) {
  const k = kOf(v);
  console.log(`  dial=${sign(v)}${v}  k=${k.toFixed(3)}  → con gap=0.4: bonus ≈ ${(k * 0.4 * 100).toFixed(1)}pp hacia Z2`);
}
