import { describe, it, expect } from "vitest";

import {
  allocateByWeights,
  computeZoneDistribution,
  DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE,
  MICROCYCLE_TYPE_FACTORS,
  type FotoFillWeekInput,
} from "./foto-fill";

// ─── allocateByWeights ──────────────────────────────────────────────────────

describe("allocateByWeights", () => {
  it("preserves the total (largest-remainder, no drift)", () => {
    const out = allocateByWeights(10, [70, 20, 10]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it("gives more units to larger weights", () => {
    const out = allocateByWeights(10, [70, 20, 10]);
    expect(out[0]).toBeGreaterThan(out[1]!);
    expect(out[1]).toBeGreaterThanOrEqual(out[2]!);
  });

  it("zero-weight buckets get zero", () => {
    const out = allocateByWeights(5, [50, 0, 50]);
    expect(out[1]).toBe(0);
    expect(out.reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("total 0 → all zeros", () => {
    expect(allocateByWeights(0, [1, 2, 3])).toEqual([0, 0, 0]);
  });

  it("sum of weights 0 → all zeros", () => {
    expect(allocateByWeights(7, [0, 0])).toEqual([0, 0]);
  });

  it("distributes a single unit to the largest fractional remainder", () => {
    // 1 unit across equal thirds → exactly one bucket gets it
    const out = allocateByWeights(1, [1, 1, 1]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(1);
    expect(out.filter((x) => x === 1)).toHaveLength(1);
  });

  it("rounds a fractional total before allocating", () => {
    const out = allocateByWeights(4.6, [1, 1]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(5);
  });
});

// ─── computeZoneDistribution ────────────────────────────────────────────────

function week(overrides: Partial<FotoFillWeekInput> = {}): FotoFillWeekInput {
  return {
    microcycle_id: "mc-1",
    microcycle_type: "CARGA",
    zone_targets: [
      { zone_code: "Z1", target_pct: 50 },
      { zone_code: "Z2", target_pct: 30 },
      { zone_code: "Z4", target_pct: 20 },
    ],
    ...overrides,
  };
}

describe("computeZoneDistribution", () => {
  it("sum of a discipline's cells equals its weekly sessions", () => {
    const cells = computeZoneDistribution([week()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
      typeFactors: { CARGA: 1.0 },
    });
    const total = cells
      .filter((c) => c.discipline_code === "carrera")
      .reduce((a, c) => a + c.sessions, 0);
    expect(total).toBe(10);
  });

  it("allocates more sessions to higher-% zones", () => {
    const cells = computeZoneDistribution([week()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
      typeFactors: { CARGA: 1.0 },
    });
    const z1 = cells.find((c) => c.zone_code === "Z1")?.sessions ?? 0;
    const z4 = cells.find((c) => c.zone_code === "Z4")?.sessions ?? 0;
    expect(z1).toBeGreaterThan(z4);
  });

  it("emits no cell for a zone with 0% target", () => {
    const cells = computeZoneDistribution(
      [
        week({
          zone_targets: [
            { zone_code: "Z1", target_pct: 100 },
            { zone_code: "Z5", target_pct: 0 },
          ],
        }),
      ],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 5 } },
    );
    expect(cells.find((c) => c.zone_code === "Z5")).toBeUndefined();
    expect(cells.filter((c) => c.zone_code === "Z1")).toHaveLength(1);
  });

  it("coach-entered session counts override the baseline", () => {
    const cells = computeZoneDistribution(
      [
        week({
          microcycle_type: "REC", // factor 0.5 would normally halve baseline
          planned_sessions_by_discipline: { carrera: 8 },
        }),
      ],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 4 } },
    );
    const total = cells.reduce((a, c) => a + c.sessions, 0);
    expect(total).toBe(8); // used the coach value, not baseline*factor
  });

  it("scales the baseline by the microcycle-type factor (REC < CARGA)", () => {
    const carga = computeZoneDistribution([week({ microcycle_type: "CARGA" })], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
    });
    const rec = computeZoneDistribution([week({ microcycle_type: "REC" })], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
    });
    const sum = (cs: typeof carga) => cs.reduce((a, c) => a + c.sessions, 0);
    expect(sum(rec)).toBeLessThan(sum(carga));
  });

  it("returns no cells when there are no positive zone targets", () => {
    const cells = computeZoneDistribution(
      [week({ zone_targets: [{ zone_code: "Z1", target_pct: 0 }] })],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 5 } },
    );
    expect(cells).toHaveLength(0);
  });

  it("returns no cells when weekly sessions resolve to zero", () => {
    const cells = computeZoneDistribution([week()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 0 },
    });
    expect(cells).toHaveLength(0);
  });

  it("is deterministic (same input → identical output)", () => {
    const a = computeZoneDistribution([week()], { disciplines: ["natacion", "ciclismo", "carrera"] });
    const b = computeZoneDistribution([week()], { disciplines: ["natacion", "ciclismo", "carrera"] });
    expect(a).toEqual(b);
  });

  it("handles multiple disciplines and weeks independently", () => {
    const cells = computeZoneDistribution(
      [
        week({ microcycle_id: "mc-1" }),
        week({ microcycle_id: "mc-2", microcycle_type: "REC" }),
      ],
      {
        disciplines: ["natacion", "carrera"],
        baselineWeeklySessions: { natacion: 4, carrera: 6 },
      },
    );
    const mc1 = cells.filter((c) => c.microcycle_id === "mc-1");
    const mc2 = cells.filter((c) => c.microcycle_id === "mc-2");
    expect(mc1.length).toBeGreaterThan(0);
    expect(mc2.length).toBeGreaterThan(0);
    // never produces negative or fractional sessions
    for (const c of cells) {
      expect(Number.isInteger(c.sessions)).toBe(true);
      expect(c.sessions).toBeGreaterThan(0);
    }
  });

  it("exposes sane default constants", () => {
    expect(DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE.carrera).toBeGreaterThan(0);
    expect(MICROCYCLE_TYPE_FACTORS.REC).toBeLessThan(MICROCYCLE_TYPE_FACTORS.CARGA!);
  });
});
