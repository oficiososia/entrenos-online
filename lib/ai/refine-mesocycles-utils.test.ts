import { describe, it, expect } from "vitest";
import {
  repairMesocycleWeeks,
  totalWeeksBetween,
} from "@/lib/ai/refine-mesocycles-utils";

// ---------------------------------------------------------------------------
// repairMesocycleWeeks
// ---------------------------------------------------------------------------

describe("repairMesocycleWeeks — no adjustment needed", () => {
  it("returns the list unchanged when sum already equals expected", () => {
    const input = [
      { phase_code: "base", weeks: 6 },
      { phase_code: "build", weeks: 4 },
      { phase_code: "peak", weeks: 2 },
    ];
    const result = repairMesocycleWeeks(input, 12);
    expect(result.map((m) => m.weeks)).toEqual([6, 4, 2]);
    expect(result).not.toBe(input); // always returns new array
  });

  it("single mesocycle exactly matching expected → unchanged", () => {
    const input = [{ phase_code: "base", weeks: 8 }];
    const result = repairMesocycleWeeks(input, 8);
    expect(result[0].weeks).toBe(8);
  });
});

describe("repairMesocycleWeeks — under-count: AI returned fewer weeks", () => {
  it("12 expected, AI returns 11 → last phase +1", () => {
    const input = [
      { phase_code: "base", weeks: 6 },
      { phase_code: "build", weeks: 4 },
      { phase_code: "peak", weeks: 1 }, // should be 2
    ];
    const result = repairMesocycleWeeks(input, 12);
    expect(result[2].weeks).toBe(2);
    expect(result.reduce((s, m) => s + m.weeks, 0)).toBe(12);
  });

  it("adds multiple weeks to last phase when delta > 1", () => {
    const input = [
      { phase_code: "base", weeks: 6 },
      { phase_code: "build", weeks: 3 }, // sum = 9, expected 12 → last +3
    ];
    const result = repairMesocycleWeeks(input, 12);
    expect(result[1].weeks).toBe(6);
  });

  it("preserves all other mesocycles unchanged", () => {
    const input = [
      { phase_code: "base", weeks: 6, notes: "keep me" },
      { phase_code: "build", weeks: 3, notes: "keep me too" },
      { phase_code: "peak", weeks: 2, notes: "i will change" },
    ];
    const result = repairMesocycleWeeks(input, 12);
    expect(result[0].notes).toBe("keep me");
    expect(result[1].notes).toBe("keep me too");
    expect(result[2].weeks).toBe(3); // 2 + 1 = 3 (delta=1)
  });
});

describe("repairMesocycleWeeks — over-count: AI returned more weeks", () => {
  it("12 expected, AI returns 13 → last phase -1", () => {
    const input = [
      { phase_code: "base", weeks: 6 },
      { phase_code: "build", weeks: 4 },
      { phase_code: "peak", weeks: 3 }, // sum=13, expected=12 → should be 2
    ];
    const result = repairMesocycleWeeks(input, 12);
    expect(result[2].weeks).toBe(2);
    expect(result.reduce((s, m) => s + m.weeks, 0)).toBe(12);
  });

  it("removes multiple weeks from last phase when delta < -1", () => {
    const input = [
      { phase_code: "base", weeks: 6 },
      { phase_code: "build", weeks: 4 },
      { phase_code: "peak", weeks: 5 }, // sum=15, expected=12 → should be 2
    ];
    const result = repairMesocycleWeeks(input, 12);
    expect(result[2].weeks).toBe(2);
  });
});

describe("repairMesocycleWeeks — error cases", () => {
  it("throws when adjustment leaves last phase with 0 weeks", () => {
    const input = [
      { phase_code: "base", weeks: 11 },
      { phase_code: "build", weeks: 2 }, // sum=13, expected=12 → last -1 → 1 ok... use tighter case
    ];
    // sum=13 expected=12 → last.weeks = 2-1 = 1 → still valid. Need last.weeks=1, expected=11
    const input2 = [
      { phase_code: "base", weeks: 10 },
      { phase_code: "build", weeks: 1 }, // sum=11, expected=9 → last -2 → -1 → error
    ];
    expect(() => repairMesocycleWeeks(input2, 9)).toThrow(
      /adjustment would leave last mesocycle with -1 weeks/,
    );
  });

  it("throws when adjustment leaves last phase with exactly 0 weeks", () => {
    const input = [
      { phase_code: "base", weeks: 6 },
      { phase_code: "peak", weeks: 1 }, // sum=7, expected=6 → last 0 → error
    ];
    expect(() => repairMesocycleWeeks(input, 6)).toThrow(
      /adjustment would leave last mesocycle with 0 weeks/,
    );
  });

  it("throws for empty array", () => {
    expect(() => repairMesocycleWeeks([], 12)).toThrow(
      /empty mesocycle list/,
    );
  });

  it("does NOT mutate the original array", () => {
    const input = [
      { phase_code: "base", weeks: 5 },
      { phase_code: "peak", weeks: 5 },
    ];
    repairMesocycleWeeks(input, 12);
    expect(input[1].weeks).toBe(5); // untouched
  });
});

describe("repairMesocycleWeeks — extra field preservation", () => {
  it("preserves extra fields on all mesocycles", () => {
    const input = [
      {
        phase_code: "base",
        meta_phase: "base" as const,
        start_date: "2026-01-05",
        end_date: "2026-02-08",
        weeks: 5,
        notes: "base block",
        rationale: "solid base",
      },
      {
        phase_code: "especifico",
        meta_phase: "build" as const,
        start_date: "2026-02-09",
        end_date: "2026-03-01",
        weeks: 3,
        notes: "build block",
        rationale: "threshold work",
      },
    ];
    const result = repairMesocycleWeeks(input, 10);
    expect(result[0].meta_phase).toBe("base");
    expect(result[0].start_date).toBe("2026-01-05");
    expect(result[1].meta_phase).toBe("build");
    expect(result[1].rationale).toBe("threshold work");
    expect(result[1].weeks).toBe(5); // 3 + 2
  });
});

// ---------------------------------------------------------------------------
// totalWeeksBetween
// ---------------------------------------------------------------------------

describe("totalWeeksBetween", () => {
  it("exactly 12 weeks apart", () => {
    expect(totalWeeksBetween("2026-01-05", "2026-03-29")).toBe(12);
  });

  it("exactly 4 weeks apart", () => {
    expect(totalWeeksBetween("2026-01-05", "2026-02-01")).toBe(4);
  });

  it("same day → 0 weeks", () => {
    expect(totalWeeksBetween("2026-01-05", "2026-01-05")).toBe(0);
  });

  it("1 week apart", () => {
    expect(totalWeeksBetween("2026-01-05", "2026-01-12")).toBe(1);
  });

  it("24 weeks", () => {
    expect(totalWeeksBetween("2026-01-05", "2026-06-28")).toBe(25);
  });
});
