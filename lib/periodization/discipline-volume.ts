/**
 * discipline-volume.ts — Deterministic resolver for weekly sessions per discipline.
 *
 * The "regla determinista" half of the hybrid (rule + AI-refines) discipline
 * volume system. Given the event modality/distance, the plan phase, the athlete
 * level and (optionally) the weakest discipline, it returns how many sessions per
 * week of natación / ciclismo / carrera — the canonical reference being the
 * age-grouper COMPETITIVO tier.
 *
 * Doctrine source + numbers: docs/REPARTO-disciplinas-investigacion.md
 * (investigación + corrección del entrenador: natación mínimo 3 por frecuencia).
 *
 * Pure (no DB, no LLM, deterministic) → unit-tested directly and reused by the
 * macro-accept plan_volume seeder (seed-plan-volume-core.ts).
 */

export type Modality = "triathlon" | "running";

/** athlete_goal_events.distance values. */
export type EventDistance =
  | "sprint"
  | "olympic"
  | "70.3"
  | "ironman"
  | "5k"
  | "10k"
  | "half_marathon"
  | "marathon"
  | "ultra"
  | "custom";

/** Plan phase derived from the mesocycle's training phase. */
export type PlanPhase = "base" | "build" | "peak" | "taper";

export type Discipline = "natacion" | "ciclismo" | "carrera";

export interface DisciplineSessions {
  natacion: number;
  ciclismo: number;
  carrera: number;
}

export interface ResolveVolumeInput {
  modality: Modality;
  distance: EventDistance;
  phase: PlanPhase;
  /** Athlete level N on the 1–10 scale (athlete_levels.n). Default 5 (competitive). */
  level_n: number;
  /** Weakest discipline (limiter) — gets +1 frequency. Optional. */
  weakest_discipline?: Discipline | null;
}

// ── Canonical reference table (age-grouper COMPETITIVO), sessions/week ──────────
// Bike-heavy in long course, run rises toward peak, swim ≥ 3 (frequency) except
// taper. Build is the highest-volume phase. Tunable; lives here as the single
// source for the deterministic envelope. See docs/REPARTO-disciplinas-investigacion.md.

const TRI_TABLE: Record<
  "sprint" | "olympic" | "70.3" | "ironman",
  Record<PlanPhase, DisciplineSessions>
> = {
  sprint: {
    base: { natacion: 3, ciclismo: 3, carrera: 3 },
    build: { natacion: 3, ciclismo: 3, carrera: 3 },
    peak: { natacion: 3, ciclismo: 3, carrera: 3 },
    taper: { natacion: 2, ciclismo: 2, carrera: 2 },
  },
  olympic: {
    base: { natacion: 3, ciclismo: 3, carrera: 3 },
    build: { natacion: 3, ciclismo: 3, carrera: 3 },
    peak: { natacion: 3, ciclismo: 3, carrera: 3 },
    taper: { natacion: 2, ciclismo: 2, carrera: 2 },
  },
  "70.3": {
    base: { natacion: 3, ciclismo: 3, carrera: 3 },
    build: { natacion: 4, ciclismo: 4, carrera: 4 },
    peak: { natacion: 3, ciclismo: 3, carrera: 4 },
    taper: { natacion: 2, ciclismo: 2, carrera: 2 },
  },
  ironman: {
    base: { natacion: 3, ciclismo: 4, carrera: 3 },
    build: { natacion: 4, ciclismo: 4, carrera: 4 },
    peak: { natacion: 3, ciclismo: 3, carrera: 4 },
    taper: { natacion: 2, ciclismo: 2, carrera: 3 },
  },
};

// Pure-running total run sessions/week by distance × phase (natación/bici = 0).
const RUN_TABLE: Record<string, Record<PlanPhase, number>> = {
  "5k": { base: 4, build: 5, peak: 5, taper: 3 },
  "10k": { base: 4, build: 5, peak: 5, taper: 3 },
  half_marathon: { base: 4, build: 5, peak: 5, taper: 4 },
  marathon: { base: 5, build: 6, peak: 6, taper: 4 },
  ultra: { base: 5, build: 6, peak: 6, taper: 4 },
};

/** Elite per-discipline caps (frequency ceilings). */
const ELITE_CAP: DisciplineSessions = { natacion: 6, ciclismo: 5, carrera: 5 };

type Tier = "beginner" | "competitive" | "elite";

function tierFromLevel(levelN: number): Tier {
  // athlete_levels.n is a 1–10 scale (verified against DB). N1–3 = beginner,
  // N4–7 = the competitive age-grouper reference, N8–10 = elite/pro.
  if (levelN <= 3) return "beginner";
  if (levelN >= 8) return "elite";
  return "competitive";
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Resolves the deterministic weekly session count per discipline.
 *
 * Steps: (1) base from the competitive reference table; (2) scale by level tier
 * (beginner −1/floor 2, competitive as-is, elite +1/capped); (3) keep swim ≥ 3
 * for non-beginners except taper (frequency rule); (4) +1 to the weakest
 * discipline (limiter), respecting caps. Running modality → only carrera.
 */
export function resolveWeeklySessionsByDiscipline(
  input: ResolveVolumeInput,
): DisciplineSessions {
  const tier = tierFromLevel(input.level_n);

  // ── Running modality: all carrera ──
  if (input.modality === "running") {
    const runByPhase = RUN_TABLE[input.distance] ?? RUN_TABLE["10k"]!;
    let run = runByPhase[input.phase];
    if (tier === "beginner") run = Math.max(2, run - 1);
    else if (tier === "elite") run = clamp(run + 1, 0, 7);
    return { natacion: 0, ciclismo: 0, carrera: run };
  }

  // ── Triathlon ──
  const distKey =
    input.distance === "sprint" ||
    input.distance === "olympic" ||
    input.distance === "70.3" ||
    input.distance === "ironman"
      ? input.distance
      : "olympic"; // custom / non-tri distance → olympic as the neutral default

  const baseRow = TRI_TABLE[distKey][input.phase];
  const out: DisciplineSessions = { ...baseRow };

  // (2) Level scaling.
  if (tier === "beginner") {
    out.natacion = Math.max(2, out.natacion - 1);
    out.ciclismo = Math.max(2, out.ciclismo - 1);
    out.carrera = Math.max(2, out.carrera - 1);
  } else if (tier === "elite") {
    out.natacion = clamp(out.natacion + 1, 0, ELITE_CAP.natacion);
    out.ciclismo = clamp(out.ciclismo + 1, 0, ELITE_CAP.ciclismo);
    out.carrera = clamp(out.carrera + 1, 0, ELITE_CAP.carrera);
  }

  // (3) Swim frequency floor: ≥ 3 for committed athletes except taper.
  if (tier !== "beginner" && input.phase !== "taper") {
    out.natacion = Math.max(out.natacion, 3);
  }

  // (4) Limiter: +1 frequency to the weakest discipline (cap at elite ceiling).
  if (input.weakest_discipline) {
    const d = input.weakest_discipline;
    out[d] = clamp(out[d] + 1, 0, ELITE_CAP[d]);
  }

  return out;
}

/**
 * Maps a training_phases code (Spanish) to the plan phase used by the table.
 *   base → base · especifico → build · pico → peak · descarga → taper ·
 *   transicion → base · (anything else → base)
 */
export function planPhaseFromTrainingPhaseCode(code: string | null | undefined): PlanPhase {
  if (!code) return "base";
  const c = code.toLowerCase();
  if (c.includes("especif") || c.includes("build")) return "build";
  if (c.includes("pico") || c.includes("peak")) return "peak";
  if (c.includes("descarga") || c.includes("taper") || c.includes("afil")) return "taper";
  return "base";
}

/** Maps athlete_goal_events.distance + modality to whether it's a running event. */
export function isRunningDistance(distance: EventDistance): boolean {
  return (
    distance === "5k" ||
    distance === "10k" ||
    distance === "half_marathon" ||
    distance === "marathon" ||
    distance === "ultra"
  );
}
