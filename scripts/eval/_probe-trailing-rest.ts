/**
 * TEMPORAL (análisis D4.4): ¿N o N-1 recuperaciones para N repeticiones?
 *
 * El parser coloca la recuperación como último hijo del repeat, así que se
 * cuentan N (la última cae tras la última repetición y, en rigor, ya no se
 * hace). La alternativa "solo ENTRE repeticiones" (N-1) se emula aquí con una
 * transformación PURA de la estructura — `repeat(N)[...cuerpo, rest]` pasa a
 * `[repeat(N-1)[...cuerpo, rest], ...cuerpo]` — para poder medir las dos con
 * el MISMO `measureHardness`, sin tocar código de producción.
 *
 * Compara ambas contra el orden real del coach (Spearman sobre las escaleras
 * de >=8 peldaños), que es la única vara que decide.
 */
import { readFileSync } from "node:fs";

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const MIN_RUNGS = 8;

interface Row {
  id: number;
  block_id: number;
  variation_index: number;
  description: string | null;
  disc: string;
}

/** Spearman entre el índice del peldaño (1..n) y el valor medido. */
function spearman(values: number[]): number {
  const n = values.length;
  if (n < 3) return NaN;
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && sorted[j + 1]!.v === sorted[i]!.v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[sorted[k]!.i] = avg;
    i = j + 1;
  }
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let k = 0; k < n; k++) {
    num += (k + 1 - (n + 1) / 2) * (ranks[k]! - (n + 1) / 2);
    dx += (k + 1 - (n + 1) / 2) ** 2;
    dy += (ranks[k]! - (n + 1) / 2) ** 2;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : NaN;
}

function inversions(v: number[]): number {
  let inv = 0;
  for (let i = 1; i < v.length; i++) if (v[i]! < v[i - 1]!) inv++;
  return inv;
}

/** `repeat(N)[...cuerpo, rest]` → `[repeat(N-1)[...cuerpo, rest], ...cuerpo]`. */
function dropTrailing(steps: readonly Step[]): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    if (s.type !== "repeat" || !s.children || s.children.length === 0) {
      out.push(s);
      continue;
    }
    const kids = dropTrailing(s.children);
    const reps = Math.max(1, s.reps ?? 1);
    const last = kids[kids.length - 1]!;
    if (last.type !== "rest") {
      out.push({ ...s, children: kids });
      continue;
    }
    const body = kids.slice(0, -1);
    if (reps > 1) out.push({ ...s, reps: reps - 1, children: kids });
    out.push(...body);
  }
  return out;
}

const rows = JSON.parse(readFileSync(process.argv[2]!, "utf-8")) as Row[];

const byBlock = new Map<number, Array<{ vi: number; st: WorkoutStructure | null }>>();
for (const r of rows) {
  const desc = (r.description ?? "").trim();
  const res = desc ? parseWorkoutDescription(desc, r.disc as DisciplineCode) : null;
  const list = byBlock.get(r.block_id) ?? [];
  list.push({ vi: r.variation_index, st: res?.structure ?? null });
  byBlock.set(r.block_id, list);
}

for (const [etiqueta, transform] of [
  ["N   (última incluida, lo implementado)", (s: WorkoutStructure) => s],
  ["N-1 (solo entre repeticiones)", (s: WorkoutStructure) => ({ ...s, steps: dropTrailing(s.steps) })],
] as const) {
  const rhos: number[] = [];
  let perfect = 0;
  let ladders = 0;
  for (const [, listRaw] of byBlock) {
    const list = [...listRaw].sort((a, b) => a.vi - b.vi);
    if (list.length < MIN_RUNGS) continue;
    const ms = list.map((x) => measureHardness(x.st ? transform(x.st) : null));
    if (ms.filter((m) => m.measurable).length < MIN_RUNGS) continue;
    ladders++;
    const hs = ms.map((m) => m.hardness);
    const rho = spearman(hs);
    if (Number.isFinite(rho)) rhos.push(rho);
    if (inversions(hs) === 0) perfect++;
  }
  const media = rhos.reduce((s, x) => s + x, 0) / rhos.length;
  console.log(
    `${etiqueta.padEnd(40)} escaleras ${ladders} · Spearman medio ${media.toFixed(4)} · sin inversiones ${perfect}`,
  );
}
