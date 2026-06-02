/**
 * Comparativa "planeado vs hecho" entre la estructura del entreno asignado
 * por el coach y la actividad real de Strava.
 *
 * v1 (heurístico, sin streams):
 *   - mismatch de disciplina → ❌
 *   - sin actividad → null (no aplica)
 *   - si hay actividad pero no hay buckets de zona → ⚠️ "actividad registrada"
 *   - si hay buckets, mira las zonas pedidas en la estructura y comprueba si
 *     se ha pasado al menos algo de tiempo apreciable en esa zona (>= 5min o
 *     >= 30% del tiempo total, lo que sea menor).
 *
 * Si llega potencia/FC más detallado vía streams, en un futuro podemos
 * afinar (por ejemplo verificar series específicas).
 */

import type { WorkoutStructure, Step } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/stringify";
import type { ZoneBucket } from "./zones";

export type VerdictKind = "ok" | "partial" | "off" | "mismatch" | "no-data";

export interface Verdict {
  kind: VerdictKind;
  label: string;
  reasons: string[];
  /** Zonas esperadas por la estructura (Z1..Z7) sin duplicados. */
  expectedZones: string[];
}

function collectZones(steps: Step[], out: Set<string>) {
  for (const step of steps) {
    if (step.target?.zone) out.add(step.target.zone);
    if (step.ramp_from?.zone) out.add(step.ramp_from.zone);
    if (step.ramp_to?.zone) out.add(step.ramp_to.zone);
    if (step.children?.length) collectZones(step.children, out);
  }
}

export function expectedZonesFromStructure(
  structure: WorkoutStructure | null,
): string[] {
  if (!structure) return [];
  const set = new Set<string>();
  collectZones(structure.steps, set);
  return Array.from(set).sort();
}

/**
 * Calcula el veredicto. `actualDiscipline`/`expectedDiscipline` se comparan;
 * `hrZoneBuckets` son los buckets de FC de la actividad (mismo orden que las
 * zonas Z1..Z5). El total se infiere de la suma de time de los buckets.
 */
export function computeVerdict(args: {
  expectedStructure: WorkoutStructure | null;
  expectedDiscipline: DisciplineCode | null;
  actualDiscipline: DisciplineCode | null;
  /** En el mismo orden que las zonas del atleta (Z1..Z5). */
  hrZoneBuckets?: ZoneBucket[] | null;
  /** Tiempo total de la actividad en segundos. */
  actualMovingTime?: number | null;
}): Verdict {
  const expected = expectedZonesFromStructure(args.expectedStructure);

  // 1) Disciplina distinta → mismatch
  if (
    args.expectedDiscipline &&
    args.actualDiscipline &&
    args.expectedDiscipline !== args.actualDiscipline
  ) {
    return {
      kind: "mismatch",
      label: "Disciplina distinta",
      reasons: [
        `Pedido: ${args.expectedDiscipline}. Hecho: ${args.actualDiscipline}.`,
      ],
      expectedZones: expected,
    };
  }

  // 2) No hay buckets de zona disponibles → sin datos finos
  if (!args.hrZoneBuckets || args.hrZoneBuckets.length === 0) {
    return {
      kind: "no-data",
      label: "Registrado",
      reasons: ["Falta detalle de zonas para juzgar — sincroniza el detalle."],
      expectedZones: expected,
    };
  }

  // 3) Sin zonas pedidas en la estructura (custom/manual) → registrado
  if (expected.length === 0) {
    return {
      kind: "no-data",
      label: "Registrado",
      reasons: ["Sin zonas en el entreno planeado para comparar."],
      expectedZones: expected,
    };
  }

  const total = args.hrZoneBuckets.reduce((s, b) => s + (b.time ?? 0), 0);
  if (total <= 0) {
    return {
      kind: "no-data",
      label: "Sin tiempo en zonas",
      reasons: ["La actividad no aportó tiempo en zonas de FC."],
      expectedZones: expected,
    };
  }

  // 4) Mira los buckets de las zonas pedidas (1-indexadas en label Z1..Z5)
  const meetsThreshold = (zoneLabel: string) => {
    const n = parseInt(zoneLabel.replace(/[^0-9]/g, ""), 10);
    if (!Number.isFinite(n) || n < 1 || n > args.hrZoneBuckets!.length)
      return false;
    const t = args.hrZoneBuckets![n - 1]?.time ?? 0;
    // umbral: >=5min ó >=30% del total, lo menor
    const min = Math.min(5 * 60, total * 0.3);
    return t >= min;
  };

  const hits = expected.filter(meetsThreshold);
  const reasons: string[] = [];
  reasons.push(
    `Zonas pedidas: ${expected.join(", ")}. Cumplidas con tiempo significativo: ${hits.length}/${expected.length}.`,
  );

  if (hits.length === expected.length) {
    return {
      kind: "ok",
      label: "Cumplido",
      reasons,
      expectedZones: expected,
    };
  }
  if (hits.length > 0) {
    return {
      kind: "partial",
      label: "Parcial",
      reasons,
      expectedZones: expected,
    };
  }
  return {
    kind: "off",
    label: "No cumplido",
    reasons,
    expectedZones: expected,
  };
}

export const VERDICT_STYLE: Record<
  VerdictKind,
  { bg: string; fg: string; ring: string; icon: string }
> = {
  ok: { bg: "bg-emerald-100", fg: "text-emerald-800", ring: "ring-emerald-300", icon: "✓" },
  partial: { bg: "bg-amber-100", fg: "text-amber-800", ring: "ring-amber-300", icon: "~" },
  off: { bg: "bg-red-100", fg: "text-red-800", ring: "ring-red-300", icon: "×" },
  mismatch: { bg: "bg-amber-100", fg: "text-amber-800", ring: "ring-amber-300", icon: "≠" },
  "no-data": { bg: "bg-neutral-100", fg: "text-neutral-700", ring: "ring-neutral-300", icon: "·" },
};
