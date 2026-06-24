/**
 * foto-fill.ts — Deterministic engine that fills the periodization "foto" grid
 * (sessions per zone × discipline × week) from the methodology's per-zone %
 * targets and a per-discipline weekly session count.
 *
 * Design principles (coach doctrine — see engram feedback-entrenador-directrices):
 *   - DETERMINISTIC. No LLM. Same input → same output.
 *   - The ZONE split is NOT invented here: it comes from the coach's methodology
 *     (microcycle_zone_targets, seeded from methodology_zone_templates). This
 *     engine only does the mechanical distribution + integer rounding.
 *   - The only tunable assumptions are the BASELINE weekly session counts per
 *     discipline and the per-type load factors, exported below as named
 *     constants so they are visible, testable, and easy to replace with the
 *     coach's real numbers (e.g. from the methodology questionnaire). When the
 *     coach has entered real per-week session counts (microcycle_plan_volume),
 *     those ALWAYS take precedence over the baseline.
 *
 * The engine is pure (no DB, no `server-only`) so it is unit-tested directly and
 * reused by the `fillFotoGrid` server action.
 */

/** Endurance disciplines that participate in the zone grid (gym is excluded). */
export const ENDURANCE_DISCIPLINES = ["natacion", "ciclismo", "carrera"] as const;
export type EnduranceDiscipline = (typeof ENDURANCE_DISCIPLINES)[number];

/**
 * Returns the endurance disciplines that participate in the zone grid for the
 * given sport code. Sport codes follow the `athlete_goal_events.sport` convention:
 *   'bike'      → ['ciclismo']
 *   'swim'      → ['natacion']
 *   'run'       → ['carrera']
 *   'duathlon'  → ['ciclismo', 'carrera']
 *   'triathlon' / null / other → all three disciplines (default)
 *
 * `ENDURANCE_DISCIPLINES` is kept as the default for backwards compatibility.
 */
export function getEnduranceDisciplines(sport?: string | null): readonly string[] {
  if (sport === "bike") return ["ciclismo"] as const;
  if (sport === "swim") return ["natacion"] as const;
  if (sport === "run") return ["carrera"] as const;
  if (sport === "duathlon") return ["ciclismo", "carrera"] as const;
  return ENDURANCE_DISCIPLINES;
}

/**
 * BASELINE sessions/week per discipline, used ONLY when the coach has not
 * entered a real session count for that (week, discipline). Tunable — this is a
 * provisional triathlon default, not fixed doctrine.
 */
export const DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE: Record<string, number> = {
  natacion: 3,
  ciclismo: 3,
  carrera: 4,
};

/**
 * Load factor applied to the BASELINE weekly sessions per microcycle type.
 * CARGA/IMPACTO are full/overload weeks; recovery weeks carry fewer sessions.
 * Only affects the baseline — never overrides coach-entered session counts.
 */
export const MICROCYCLE_TYPE_FACTORS: Record<string, number> = {
  AJUSTE: 0.8,
  CARGA: 1.0,
  IMPACTO: 1.1,
  REC: 0.5,
  RECU: 0.4,
};

export interface FotoFillWeekInput {
  microcycle_id: string;
  microcycle_type: string | null;
  /** Per-zone % targets for this week (the coach's methodology). 0..100. */
  zone_targets: Array<{ zone_code: string; target_pct: number }>;
  /**
   * Coach-entered planned sessions per discipline for this week, if any
   * (microcycle_plan_volume.planned_sessions_count). When present for a
   * discipline, it overrides the baseline.
   */
  planned_sessions_by_discipline?: Record<string, number>;
}

export interface FotoFillOptions {
  /** Endurance discipline codes to distribute (defaults to ENDURANCE_DISCIPLINES). */
  disciplines?: readonly string[];
  /** Baseline weekly sessions per discipline (defaults to the constant above). */
  baselineWeeklySessions?: Record<string, number>;
  /** Per-type load factors (defaults to the constant above). */
  typeFactors?: Record<string, number>;
}

export interface FotoFillCell {
  microcycle_id: string;
  zone_code: string;
  discipline_code: string;
  sessions: number;
}

/**
 * Distributes `total` integer units across buckets proportional to `weights`,
 * using the largest-remainder method so the sum of the result is EXACTLY
 * `total` (no rounding drift) and zero-weight buckets get zero.
 */
export function allocateByWeights(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const t = Math.max(0, Math.round(total));
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (t === 0 || sumW <= 0) return new Array(n).fill(0);

  const raw = weights.map((w) => (t * Math.max(0, w)) / sumW);
  const floor = raw.map((r) => Math.floor(r));
  let remainder = t - floor.reduce((a, b) => a + b, 0);

  const byFrac = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac);

  const result = [...floor];
  let k = 0;
  while (remainder > 0 && byFrac.length > 0) {
    result[byFrac[k % byFrac.length]!.i] += 1;
    remainder -= 1;
    k += 1;
  }
  return result;
}

/** Resolves the weekly session count for one discipline in one week. */
function weeklySessionsFor(
  week: FotoFillWeekInput,
  discipline: string,
  baseline: Record<string, number>,
  typeFactors: Record<string, number>,
): number {
  const coachValue = week.planned_sessions_by_discipline?.[discipline];
  if (coachValue != null && Number.isFinite(coachValue) && coachValue >= 0) {
    return Math.round(coachValue);
  }
  const base = baseline[discipline] ?? 0;
  const factor =
    week.microcycle_type != null ? (typeFactors[week.microcycle_type] ?? 1.0) : 1.0;
  return Math.max(0, Math.round(base * factor));
}

/**
 * Computes the full foto grid: one cell per (microcycle, zone, discipline) with
 * a non-zero session count. Cells with zero sessions are omitted.
 */
export function computeZoneDistribution(
  weeks: FotoFillWeekInput[],
  options: FotoFillOptions = {},
): FotoFillCell[] {
  const disciplines = options.disciplines ?? ENDURANCE_DISCIPLINES;
  const baseline = options.baselineWeeklySessions ?? DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE;
  const typeFactors = options.typeFactors ?? MICROCYCLE_TYPE_FACTORS;

  const cells: FotoFillCell[] = [];

  for (const week of weeks) {
    // Only zones with a positive % target participate.
    const activeZones = week.zone_targets
      .filter((z) => Number.isFinite(z.target_pct) && z.target_pct > 0)
      .map((z) => ({ zone_code: z.zone_code, weight: z.target_pct }));
    if (activeZones.length === 0) continue;

    for (const discipline of disciplines) {
      const sessions = weeklySessionsFor(week, discipline, baseline, typeFactors);
      if (sessions <= 0) continue;

      const allocation = allocateByWeights(
        sessions,
        activeZones.map((z) => z.weight),
      );

      for (let i = 0; i < activeZones.length; i += 1) {
        const count = allocation[i] ?? 0;
        if (count <= 0) continue;
        cells.push({
          microcycle_id: week.microcycle_id,
          zone_code: activeZones[i]!.zone_code,
          discipline_code: discipline,
          sessions: count,
        });
      }
    }
  }

  return cells;
}
