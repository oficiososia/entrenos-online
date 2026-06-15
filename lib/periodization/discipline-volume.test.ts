import { describe, it, expect } from "vitest";

import {
  resolveWeeklySessionsByDiscipline,
  planPhaseFromTrainingPhaseCode,
  isRunningDistance,
  type ResolveVolumeInput,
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

describe("planPhaseFromTrainingPhaseCode", () => {
  it("maps Spanish training-phase codes", () => {
    expect(planPhaseFromTrainingPhaseCode("base")).toBe("base");
    expect(planPhaseFromTrainingPhaseCode("especifico")).toBe("build");
    expect(planPhaseFromTrainingPhaseCode("pico")).toBe("peak");
    expect(planPhaseFromTrainingPhaseCode("descarga")).toBe("taper");
    expect(planPhaseFromTrainingPhaseCode("transicion")).toBe("base");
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
