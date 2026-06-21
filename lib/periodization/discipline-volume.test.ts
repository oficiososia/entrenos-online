import { describe, it, expect } from "vitest";

import {
  resolveWeeklySessionsByDiscipline,
  resolveDisciplineHours,
  planPhaseFromTrainingPhaseCode,
  isRunningDistance,
  type ResolveVolumeInput,
  type ResolveHoursInput,
} from "./discipline-volume";

function input(overrides: Partial<ResolveVolumeInput> = {}): ResolveVolumeInput {
  return {
    modality: "triathlon",
    distance: "olympic",
    phase: "base",
    level_n: 5,
    ...overrides,
  };
}

describe("resolveWeeklySessionsByDiscipline — triathlon", () => {
  it("competitive ironman build = 4·4·4", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 5 }),
    );
    expect(out).toEqual({ natacion: 4, ciclismo: 4, carrera: 4 });
  });

  it("keeps swim ≥ 3 for committed athletes (non-taper)", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 4 }),
    );
    expect(out.natacion).toBeGreaterThanOrEqual(3);
  });

  it("beginner (level ≤ 2) reduces each discipline, floor 2", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "sprint", phase: "base", level_n: 2 }),
    );
    expect(out).toEqual({ natacion: 2, ciclismo: 2, carrera: 2 });
  });

  it("elite (level ≥ 8) bumps frequency, capped", () => {
    const comp = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 5 }),
    );
    const elite = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 9 }),
    );
    expect(elite.natacion).toBeGreaterThan(comp.natacion);
    // never exceeds the elite swim cap of 6
    expect(elite.natacion).toBeLessThanOrEqual(6);
    expect(elite.ciclismo).toBeLessThanOrEqual(5);
    expect(elite.carrera).toBeLessThanOrEqual(5);
  });

  it("does NOT force swim floor in taper", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "taper", level_n: 5 }),
    );
    expect(out.natacion).toBe(2);
  });

  it("limiter adds +1 frequency to the weakest discipline", () => {
    const base = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 5 }),
    );
    const withLimiter = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 5, weakest_discipline: "natacion" }),
    );
    expect(withLimiter.natacion).toBe(base.natacion + 1);
  });

  it("limiter respects the elite cap", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 9, weakest_discipline: "natacion" }),
    );
    expect(out.natacion).toBeLessThanOrEqual(6);
  });

  it("custom distance falls back to olympic", () => {
    const custom = resolveWeeklySessionsByDiscipline(
      input({ distance: "custom", phase: "base", level_n: 5 }),
    );
    const olympic = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 5 }),
    );
    expect(custom).toEqual(olympic);
  });

  it("is deterministic", () => {
    const a = resolveWeeklySessionsByDiscipline(input({ distance: "70.3", phase: "peak", level_n: 5 }));
    const b = resolveWeeklySessionsByDiscipline(input({ distance: "70.3", phase: "peak", level_n: 5 }));
    expect(a).toEqual(b);
  });

  it("never returns negatives or non-integers", () => {
    for (const distance of ["sprint", "olympic", "70.3", "ironman"] as const) {
      for (const phase of ["base", "build", "peak", "taper"] as const) {
        for (const level_n of [1, 3, 5, 7, 9]) {
          const out = resolveWeeklySessionsByDiscipline(input({ distance, phase, level_n }));
          for (const v of Object.values(out)) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe("resolveWeeklySessionsByDiscipline — running", () => {
  it("running modality returns only carrera", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "build", level_n: 5 }),
    );
    expect(out.natacion).toBe(0);
    expect(out.ciclismo).toBe(0);
    expect(out.carrera).toBeGreaterThan(0);
  });

  it("marathon build has more run sessions than taper", () => {
    const build = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "build", level_n: 5 }),
    );
    const taper = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "taper", level_n: 5 }),
    );
    expect(build.carrera).toBeGreaterThan(taper.carrera);
  });
});

function hoursInput(overrides: Partial<ResolveHoursInput> = {}): ResolveHoursInput {
  return {
    modality: "triathlon",
    distance: "olympic",
    phase: "base",
    weekly_hours: 10,
    level_n: 5,
    ...overrides,
  };
}

const hoursSum = (x: { natacion: number; ciclismo: number; carrera: number }) =>
  x.natacion + x.ciclismo + x.carrera;

describe("resolveDisciplineHours — presupuesto de horas", () => {
  it("splits the weekly budget by the %-time table (olympic build = reference factor 1)", () => {
    const h = resolveDisciplineHours(hoursInput({ weekly_hours: 10, phase: "build" }));
    expect(h).toEqual({ natacion: 2.2, ciclismo: 5, carrera: 2.8 });
    expect(hoursSum(h)).toBeCloseTo(10, 5);
  });

  it("bike gets the most time, swim the least (long course)", () => {
    const h = resolveDisciplineHours(
      hoursInput({ distance: "ironman", phase: "build", weekly_hours: 12 }),
    );
    expect(h.ciclismo).toBeGreaterThan(h.carrera);
    expect(h.carrera).toBeGreaterThan(h.natacion);
    expect(hoursSum(h)).toBeCloseTo(12, 5);
  });

  it("swim share falls as the distance grows (sprint > ironman)", () => {
    const sprint = resolveDisciplineHours(
      hoursInput({ distance: "sprint", phase: "base", weekly_hours: 10 }),
    );
    const ironman = resolveDisciplineHours(
      hoursInput({ distance: "ironman", phase: "base", weekly_hours: 10 }),
    );
    expect(sprint.natacion).toBeGreaterThan(ironman.natacion);
    expect(ironman.ciclismo).toBeGreaterThan(sprint.ciclismo);
  });

  it("bike time share grows from base to peak (same distance)", () => {
    const base = resolveDisciplineHours(
      hoursInput({ distance: "70.3", phase: "base", weekly_hours: 10 }),
    );
    const peak = resolveDisciplineHours(
      hoursInput({ distance: "70.3", phase: "peak", weekly_hours: 10 }),
    );
    expect(peak.ciclismo).toBeGreaterThan(base.ciclismo);
    expect(peak.natacion).toBeLessThan(base.natacion);
  });

  it("scales by the microcycle load factor (recovery week halves the budget)", () => {
    const full = resolveDisciplineHours(hoursInput({ weekly_hours: 10, phase: "build", micro_type_factor: 1 }));
    const rec = resolveDisciplineHours(hoursInput({ weekly_hours: 10, phase: "build", micro_type_factor: 0.5 }));
    expect(rec.ciclismo).toBeCloseTo(full.ciclismo * 0.5, 5);
    expect(hoursSum(rec)).toBeCloseTo(5, 5);
  });

  it("running modality puts all hours on carrera", () => {
    const h = resolveDisciplineHours(
      hoursInput({ modality: "running", distance: "marathon", phase: "build", weekly_hours: 6 }),
    );
    expect(h.natacion).toBe(0);
    expect(h.ciclismo).toBe(0);
    expect(h.carrera).toBeCloseTo(6, 5);
  });

  it("falls back to a by-tier budget when weekly_hours is null (competitive ≈ 11h)", () => {
    const h = resolveDisciplineHours(hoursInput({ weekly_hours: null, level_n: 5, phase: "build" }));
    expect(hoursSum(h)).toBeCloseTo(11, 1);
    expect(h.ciclismo).toBeGreaterThan(0);
  });

  it("elite fallback budget is larger than beginner's", () => {
    const beginner = resolveDisciplineHours(hoursInput({ weekly_hours: null, level_n: 2 }));
    const elite = resolveDisciplineHours(hoursInput({ weekly_hours: null, level_n: 9 }));
    expect(hoursSum(elite)).toBeGreaterThan(hoursSum(beginner));
  });

  it("ignores non-positive weekly_hours (uses fallback)", () => {
    const zero = resolveDisciplineHours(hoursInput({ weekly_hours: 0, level_n: 5, phase: "build" }));
    expect(hoursSum(zero)).toBeCloseTo(11, 1);
  });

  it("custom distance falls back to olympic shares", () => {
    const custom = resolveDisciplineHours(hoursInput({ distance: "custom", weekly_hours: 10 }));
    const olympic = resolveDisciplineHours(hoursInput({ distance: "olympic", weekly_hours: 10 }));
    expect(custom).toEqual(olympic);
  });

  it("is deterministic", () => {
    const a = resolveDisciplineHours(hoursInput({ distance: "70.3", phase: "build", weekly_hours: 13 }));
    const b = resolveDisciplineHours(hoursInput({ distance: "70.3", phase: "build", weekly_hours: 13 }));
    expect(a).toEqual(b);
  });

  it("periodizes total volume by phase: base & peak < build, taper ~50%", () => {
    const base = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "base", weekly_hours: 14 }));
    const build = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "build", weekly_hours: 14 }));
    const peak = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "peak", weekly_hours: 14 }));
    const taper = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "taper", weekly_hours: 14 }));
    expect(hoursSum(build)).toBeCloseTo(14, 5); // build = reference (factor 1)
    expect(hoursSum(base)).toBeLessThan(hoursSum(build));
    expect(hoursSum(peak)).toBeLessThan(hoursSum(build));
    expect(hoursSum(taper)).toBeLessThan(hoursSum(peak));
    expect(hoursSum(taper) / hoursSum(build)).toBeCloseTo(0.5, 2); // ~50% taper cut
  });

  it("running volume also periodizes by phase (not flat)", () => {
    const build = resolveDisciplineHours(
      hoursInput({ modality: "running", distance: "marathon", phase: "build", weekly_hours: 8 }),
    );
    const taper = resolveDisciplineHours(
      hoursInput({ modality: "running", distance: "marathon", phase: "taper", weekly_hours: 8 }),
    );
    expect(taper.carrera).toBeLessThan(build.carrera);
    expect(taper.carrera).toBeCloseTo(4, 5); // 8 × 0.5 taper
  });
});

describe("planPhaseFromTrainingPhaseCode", () => {
  it("maps Spanish training-phase codes", () => {
    expect(planPhaseFromTrainingPhaseCode("base")).toBe("base");
    expect(planPhaseFromTrainingPhaseCode("especifico")).toBe("build");
    expect(planPhaseFromTrainingPhaseCode("pico")).toBe("peak");
    expect(planPhaseFromTrainingPhaseCode("descarga")).toBe("taper");
    // Phase 1 detraining (jun-2026): transicion → "transition" (NOT "base" anymore)
    expect(planPhaseFromTrainingPhaseCode("transicion")).toBe("transition");
    expect(planPhaseFromTrainingPhaseCode("mantenimiento")).toBe("maintenance");
    expect(planPhaseFromTrainingPhaseCode(null)).toBe("base");
  });
});

describe("isRunningDistance", () => {
  it("classifies running vs triathlon distances", () => {
    expect(isRunningDistance("marathon")).toBe(true);
    expect(isRunningDistance("10k")).toBe(true);
    expect(isRunningDistance("ironman")).toBe(false);
    expect(isRunningDistance("olympic")).toBe(false);
  });
});
