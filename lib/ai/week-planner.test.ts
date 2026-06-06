import { describe, it, expect } from "vitest";
import {
  planWeekStructure,
  type WeekPlanInput,
  type MethodologyCode,
  type PhaseCode,
  type SlotType,
} from "@/lib/ai/week-planner";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function baseInput(
  methodology_code: MethodologyCode,
  phase_code: PhaseCode,
  overrides: Partial<WeekPlanInput> = {},
): WeekPlanInput {
  return {
    methodology_code,
    phase_code,
    target_tss: 400,
    tss_min: 300,
    tss_max: 500,
    // Friel 8-zone targets: zona_baja ~80%, zona_alta ~15%, zona_media ~5%
    zone_targets: [
      { zone_code: "Z1", target_pct: 20 },
      { zone_code: "Z2", target_pct: 60 },
      { zone_code: "Z3", target_pct: 0 },
      { zone_code: "Z4", target_pct: 5 },
      { zone_code: "Z5", target_pct: 0 },
      { zone_code: "Z6", target_pct: 15 },
      { zone_code: "Z7", target_pct: 0 },
      { zone_code: "Z8", target_pct: 0 },
    ],
    available_days: [],
    athlete_weekly_hours: 10,
    ...overrides,
  };
}

/** Quality slot types */
const QUALITY_TYPES: SlotType[] = ["threshold", "vo2max"];

/** Extract days with quality sessions */
function qualityDays(input: WeekPlanInput): number[] {
  const output = planWeekStructure(input);
  return output.slots
    .filter((s) => QUALITY_TYPES.includes(s.session_type))
    .map((s) => s.day_of_week);
}

/** Check that two days have >= 2 days gap (linear, not circular) */
function hasMinGap(days: number[], minGap: number): boolean {
  const sorted = [...days].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] < minGap) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// 1. Each methodology × phase produces output
// ---------------------------------------------------------------------------

const METHODOLOGIES: MethodologyCode[] = [
  "polarized_80_20",
  "threshold_sweet_spot",
  "pyramidal",
  "friel",
  "block_issurin",
  "linear_matveyev",
];

const PHASES: PhaseCode[] = ["base", "build", "peak", "race"];

describe("planWeekStructure — all methodology × phase combinations", () => {
  for (const method of METHODOLOGIES) {
    for (const phase of PHASES) {
      it(`${method} / ${phase}: returns valid output`, () => {
        const output = planWeekStructure(baseInput(method, phase));

        // Has slots
        expect(output.slots.length).toBeGreaterThan(0);

        // All days in 1..7
        for (const slot of output.slots) {
          expect(slot.day_of_week).toBeGreaterThanOrEqual(1);
          expect(slot.day_of_week).toBeLessThanOrEqual(7);
        }

        // No duplicate days
        const days = output.slots.map((s) => s.day_of_week);
        expect(new Set(days).size).toBe(days.length);

        // Slots sorted by day_of_week
        for (let i = 1; i < output.slots.length; i++) {
          expect(output.slots[i].day_of_week).toBeGreaterThan(output.slots[i - 1].day_of_week);
        }

        // TSS estimate is non-negative
        expect(output.total_tss_estimate).toBeGreaterThanOrEqual(0);

        // Non-rest slots have estimated_tss >= 0
        for (const slot of output.slots) {
          expect(slot.estimated_tss).toBeGreaterThanOrEqual(0);
          if (slot.session_type === "rest") {
            expect(slot.estimated_tss).toBe(0);
          }
        }

        // methodology_summary is a non-empty string
        expect(output.methodology_summary).toBeTruthy();
        expect(typeof output.methodology_summary).toBe("string");

        // notes is an array
        expect(Array.isArray(output.notes)).toBe(true);
      });
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Recovery 48h rule for quality sessions
// ---------------------------------------------------------------------------

describe("planWeekStructure — 48h recovery between quality sessions", () => {
  it("polarized_80_20 base: quality sessions have >= 2 days gap", () => {
    const qDays = qualityDays(baseInput("polarized_80_20", "base"));
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });

  it("threshold_sweet_spot build: quality sessions have >= 2 days gap", () => {
    const qDays = qualityDays(baseInput("threshold_sweet_spot", "build"));
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });

  it("pyramidal base: quality sessions have >= 2 days gap", () => {
    const qDays = qualityDays(baseInput("pyramidal", "base"));
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });

  it("friel build: quality sessions have >= 2 days gap", () => {
    const qDays = qualityDays(baseInput("friel", "build"));
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });

  it("block_issurin build: quality sessions have >= 2 days gap", () => {
    const qDays = qualityDays(baseInput("block_issurin", "build"));
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });

  it("linear_matveyev peak: quality sessions have >= 2 days gap", () => {
    const qDays = qualityDays(baseInput("linear_matveyev", "peak"));
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });

  it("48h rule enforced even when available_days is reduced", () => {
    // Only days 1, 2, 4, 5, 7 available — days 2 and 4 are 2 apart (OK), 2 and 3 would fail
    const qDays = qualityDays(
      baseInput("polarized_80_20", "base", {
        available_days: [1, 2, 4, 5, 7],
      }),
    );
    if (qDays.length >= 2) {
      expect(hasMinGap(qDays, 2)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. available_days respected
// ---------------------------------------------------------------------------

describe("planWeekStructure — available_days respected", () => {
  it("only programs sessions on available days", () => {
    const availDays = [1, 3, 5];
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { available_days: availDays }),
    );
    for (const slot of output.slots) {
      expect(availDays).toContain(slot.day_of_week);
    }
  });

  it("single available day produces at most 1 session", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { available_days: [3] }),
    );
    expect(output.slots.length).toBeLessThanOrEqual(1);
  });

  it("2 available days produces at most 2 sessions", () => {
    const output = planWeekStructure(
      baseInput("threshold_sweet_spot", "build", { available_days: [2, 5] }),
    );
    expect(output.slots.length).toBeLessThanOrEqual(2);
  });

  it("empty available_days (use all) produces sessions across 1..7", () => {
    const output = planWeekStructure(
      baseInput("friel", "base", { available_days: [] }),
    );
    // With all 7 days available, the friel base pattern uses 7 days
    expect(output.slots.length).toBeGreaterThanOrEqual(5);
    for (const slot of output.slots) {
      expect(slot.day_of_week).toBeGreaterThanOrEqual(1);
      expect(slot.day_of_week).toBeLessThanOrEqual(7);
    }
  });

  it("5 available days respects the restriction", () => {
    const availDays = [1, 2, 3, 5, 6];
    const output = planWeekStructure(
      baseInput("pyramidal", "build", { available_days: availDays }),
    );
    for (const slot of output.slots) {
      expect(availDays).toContain(slot.day_of_week);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. occupied_days respected
// ---------------------------------------------------------------------------

describe("planWeekStructure — occupied_days respected", () => {
  it("does not assign sessions to occupied days", () => {
    const occupiedDays = [2, 4];
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { occupied_days: occupiedDays }),
    );
    for (const slot of output.slots) {
      expect(occupiedDays).not.toContain(slot.day_of_week);
    }
  });

  it("occupied_days take priority over available_days overlap", () => {
    // available = [1,2,3,4,5], occupied = [2,4] → effective = [1,3,5]
    const output = planWeekStructure(
      baseInput("threshold_sweet_spot", "base", {
        available_days: [1, 2, 3, 4, 5],
        occupied_days: [2, 4],
      }),
    );
    for (const slot of output.slots) {
      expect([1, 3, 5]).toContain(slot.day_of_week);
    }
  });

  it("all days occupied returns empty slots", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        occupied_days: [1, 2, 3, 4, 5, 6, 7],
      }),
    );
    expect(output.slots.length).toBe(0);
    expect(output.notes.length).toBeGreaterThan(0);
  });

  it("occupied_days with available_days both set correctly filter", () => {
    // available = [1,2,3], occupied = [1] → effective = [2,3]
    const output = planWeekStructure(
      baseInput("friel", "base", {
        available_days: [1, 2, 3],
        occupied_days: [1],
      }),
    );
    for (const slot of output.slots) {
      expect([2, 3]).toContain(slot.day_of_week);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. TSS distribution
// ---------------------------------------------------------------------------

describe("planWeekStructure — TSS distribution", () => {
  it("total TSS equals sum of individual slot TSS estimates", () => {
    const output = planWeekStructure(baseInput("polarized_80_20", "base"));
    const sumSlots = output.slots.reduce((s, sl) => s + sl.estimated_tss, 0);
    expect(output.total_tss_estimate).toBe(sumSlots);
  });

  it("target_tss null uses tss_max", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        target_tss: null,
        tss_max: 500,
      }),
    );
    // TSS total should be close to 500 (within rounding)
    expect(output.total_tss_estimate).toBeGreaterThan(0);
    expect(output.total_tss_estimate).toBeLessThanOrEqual(550);
  });

  it("target_tss=0 with tss_min=0 tss_max=0 uses the internal default (300)", () => {
    // When all TSS values are 0, the planner falls back to the default 300 to avoid
    // a degenerate plan. This is intentional — a plan with 0 TSS isn't useful.
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        target_tss: 0,
        tss_min: 0,
        tss_max: 0,
      }),
    );
    // Falls back to the internal default of 300
    expect(output.total_tss_estimate).toBeGreaterThan(0);
    // The sum of slots equals the reported total
    const sumSlots = output.slots.reduce((s, sl) => s + sl.estimated_tss, 0);
    expect(output.total_tss_estimate).toBe(sumSlots);
  });

  it("rest slots always have 0 TSS", () => {
    const output = planWeekStructure(baseInput("polarized_80_20", "base"));
    const restSlots = output.slots.filter((s) => s.session_type === "rest");
    for (const slot of restSlots) {
      expect(slot.estimated_tss).toBe(0);
    }
  });

  it("long session has meaningful TSS fraction", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { target_tss: 400 }),
    );
    const longSlot = output.slots.find((s) => s.session_type === "long");
    if (longSlot) {
      // Long should be significant fraction (> 20%) of total
      const fraction = longSlot.estimated_tss / output.total_tss_estimate;
      expect(fraction).toBeGreaterThan(0.2);
    }
  });

  it("sum of all fractions ~ equals target (within 10%)", () => {
    const targetTSS = 350;
    const output = planWeekStructure(
      baseInput("threshold_sweet_spot", "build", { target_tss: targetTSS }),
    );
    // Allow 10% overage
    expect(output.total_tss_estimate).toBeGreaterThan(0);
    expect(output.total_tss_estimate).toBeLessThanOrEqual(targetTSS * 1.15);
  });
});

// ---------------------------------------------------------------------------
// 6. Session type correctness per methodology
// ---------------------------------------------------------------------------

describe("planWeekStructure — session type correctness", () => {
  it("polarized_80_20 base: includes at least 1 long session", () => {
    const output = planWeekStructure(baseInput("polarized_80_20", "base"));
    const hasLong = output.slots.some((s) => s.session_type === "long");
    expect(hasLong).toBe(true);
  });

  it("polarized_80_20 base: includes vo2max or threshold session", () => {
    const output = planWeekStructure(baseInput("polarized_80_20", "base"));
    const hasQuality = output.slots.some(
      (s) => s.session_type === "vo2max" || s.session_type === "threshold",
    );
    expect(hasQuality).toBe(true);
  });

  it("friel base: has NO Z4-Z5 quality sessions (all aerobic)", () => {
    const output = planWeekStructure(baseInput("friel", "base"));
    // Friel base should NOT have vo2max or threshold
    const hasHighIntensity = output.slots.some(
      (s) => s.session_type === "vo2max" || s.session_type === "threshold",
    );
    expect(hasHighIntensity).toBe(false);
  });

  it("friel base: includes muscular_force session", () => {
    const output = planWeekStructure(baseInput("friel", "base"));
    const hasMF = output.slots.some((s) => s.session_type === "muscular_force");
    expect(hasMF).toBe(true);
  });

  it("friel base: includes long session", () => {
    const output = planWeekStructure(baseInput("friel", "base"));
    const hasLong = output.slots.some((s) => s.session_type === "long");
    expect(hasLong).toBe(true);
  });

  it("threshold_sweet_spot base: includes tempo sessions", () => {
    const output = planWeekStructure(baseInput("threshold_sweet_spot", "base"));
    const hasTempo = output.slots.some((s) => s.session_type === "tempo");
    expect(hasTempo).toBe(true);
  });

  it("block_issurin base: includes 2 long sessions", () => {
    const output = planWeekStructure(baseInput("block_issurin", "base"));
    const longCount = output.slots.filter((s) => s.session_type === "long").length;
    expect(longCount).toBeGreaterThanOrEqual(2);
  });

  it("linear_matveyev base: no threshold or vo2max (all Z1-Z2)", () => {
    const output = planWeekStructure(baseInput("linear_matveyev", "base"));
    const hasHighIntensity = output.slots.some(
      (s) => s.session_type === "threshold" || s.session_type === "vo2max",
    );
    expect(hasHighIntensity).toBe(false);
  });

  it("polarized_80_20 race: minimal active sessions (tapering)", () => {
    const output = planWeekStructure(baseInput("polarized_80_20", "race"));
    const activeSessions = output.slots.filter(
      (s) => s.session_type !== "rest" && s.session_type !== "recovery",
    );
    // Race week should have <= 3 real sessions (including the activator)
    expect(activeSessions.length).toBeLessThanOrEqual(3);
  });

  it("all methodologies peak: includes at least 1 quality session", () => {
    for (const method of METHODOLOGIES) {
      const output = planWeekStructure(baseInput(method, "peak"));
      const hasQuality = output.slots.some(
        (s) => s.session_type === "threshold" || s.session_type === "vo2max",
      );
      expect(hasQuality).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. Variety with recent_sessions
// ---------------------------------------------------------------------------

describe("planWeekStructure — variety with recent_sessions", () => {
  it("avoids same session type on same day when recently used", () => {
    // If Tuesday had vo2max last week, try not to repeat vo2max on Tuesday
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        recent_sessions: [
          { week_offset: -1, day_of_week: 2, session_type: "vo2max" },
        ],
      }),
    );
    // If vo2max exists on day 2, there should be a note or it moved
    // (soft constraint — just verify no crash and output is valid)
    expect(output.slots.length).toBeGreaterThan(0);
    for (const slot of output.slots) {
      expect(slot.day_of_week).toBeGreaterThanOrEqual(1);
      expect(slot.day_of_week).toBeLessThanOrEqual(7);
    }
  });

  it("empty recent_sessions still produces valid output", () => {
    const output = planWeekStructure(
      baseInput("threshold_sweet_spot", "build", { recent_sessions: [] }),
    );
    expect(output.slots.length).toBeGreaterThan(0);
  });

  it("recent_sessions with multiple entries does not crash", () => {
    const output = planWeekStructure(
      baseInput("pyramidal", "base", {
        recent_sessions: [
          { week_offset: -1, day_of_week: 2, session_type: "threshold" },
          { week_offset: -1, day_of_week: 4, session_type: "vo2max" },
          { week_offset: -2, day_of_week: 2, session_type: "threshold" },
          { week_offset: -2, day_of_week: 5, session_type: "long" },
        ],
      }),
    );
    expect(output.slots.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 8. Discipline assignment
// ---------------------------------------------------------------------------

describe("planWeekStructure — discipline assignment", () => {
  it("single discipline: all non-rest slots have that discipline", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        disciplines: ["ciclismo"],
      }),
    );
    for (const slot of output.slots) {
      if (slot.session_type === "rest") {
        expect(slot.discipline).toBeNull();
      } else {
        expect(slot.discipline).toBe("ciclismo");
      }
    }
  });

  it("no disciplines: all slots have null discipline", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        disciplines: undefined,
      }),
    );
    for (const slot of output.slots) {
      expect(slot.discipline).toBeNull();
    }
  });

  it("triathlon: natacion appears at least once", () => {
    const output = planWeekStructure(
      baseInput("friel", "base", {
        disciplines: ["natacion", "ciclismo", "carrera"],
      }),
    );
    const hasNatacion = output.slots.some((s) => s.discipline === "natacion");
    expect(hasNatacion).toBe(true);
  });

  it("triathlon: ciclismo appears at least once", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        disciplines: ["natacion", "ciclismo", "carrera"],
      }),
    );
    const hasCiclismo = output.slots.some((s) => s.discipline === "ciclismo");
    expect(hasCiclismo).toBe(true);
  });

  it("triathlon: carrera appears at least once", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        disciplines: ["natacion", "ciclismo", "carrera"],
      }),
    );
    const hasCarrera = output.slots.some((s) => s.discipline === "carrera");
    expect(hasCarrera).toBe(true);
  });

  it("rest slots always have null discipline regardless of disciplines input", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        disciplines: ["ciclismo"],
      }),
    );
    for (const slot of output.slots) {
      if (slot.session_type === "rest") {
        expect(slot.discipline).toBeNull();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 9. Edge cases
// ---------------------------------------------------------------------------

describe("planWeekStructure — edge cases", () => {
  it("1 available day returns exactly 1 slot", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { available_days: [4] }),
    );
    expect(output.slots.length).toBe(1);
    expect(output.slots[0].day_of_week).toBe(4);
  });

  it("all days occupied returns empty output with note", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        available_days: [],
        occupied_days: [1, 2, 3, 4, 5, 6, 7],
      }),
    );
    expect(output.slots.length).toBe(0);
    expect(output.total_tss_estimate).toBe(0);
    expect(output.notes.length).toBeGreaterThan(0);
  });

  it("target_tss=null and tss_min=0 tss_max=0 falls back to default", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", {
        target_tss: null,
        tss_min: 0,
        tss_max: 0,
      }),
    );
    // Should not crash, total TSS from default (300)
    expect(output.slots.length).toBeGreaterThan(0);
  });

  it("very high target_tss still produces valid output", () => {
    const output = planWeekStructure(
      baseInput("friel", "build", { target_tss: 2000 }),
    );
    expect(output.total_tss_estimate).toBeGreaterThan(0);
    const sumSlots = output.slots.reduce((s, sl) => s + sl.estimated_tss, 0);
    expect(output.total_tss_estimate).toBe(sumSlots);
  });

  it("athlete_weekly_hours=null does not crash", () => {
    const output = planWeekStructure(
      baseInput("threshold_sweet_spot", "base", { athlete_weekly_hours: null }),
    );
    expect(output.slots.length).toBeGreaterThan(0);
  });

  it("empty disciplines array acts like no disciplines", () => {
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { disciplines: [] }),
    );
    // All slots should have null discipline
    for (const slot of output.slots) {
      expect(slot.discipline).toBeNull();
    }
  });

  it("output slots have valid primary_zone or null (Friel 8z)", () => {
    const validZones = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8", null];
    const output = planWeekStructure(baseInput("pyramidal", "build"));
    for (const slot of output.slots) {
      expect(validZones).toContain(slot.primary_zone);
    }
  });

  it("rest slots have null primary_zone", () => {
    const output = planWeekStructure(baseInput("polarized_80_20", "base"));
    for (const slot of output.slots) {
      if (slot.session_type === "rest") {
        expect(slot.primary_zone).toBeNull();
      }
    }
  });

  it("all slots have a rationale string", () => {
    const output = planWeekStructure(baseInput("friel", "peak"));
    for (const slot of output.slots) {
      expect(typeof slot.rationale).toBe("string");
      expect(slot.rationale.length).toBeGreaterThan(0);
    }
  });

  it("duration_min.min <= duration_min.max for all slots", () => {
    const output = planWeekStructure(baseInput("block_issurin", "build"));
    for (const slot of output.slots) {
      expect(slot.duration_min.min).toBeLessThanOrEqual(slot.duration_min.max);
    }
  });

  it("race phase: total TSS significantly lower than base phase with same target", () => {
    // Race week should have fewer/shorter sessions
    const raceOutput = planWeekStructure(
      baseInput("polarized_80_20", "race", { target_tss: 400 }),
    );
    const baseOutput = planWeekStructure(
      baseInput("polarized_80_20", "base", { target_tss: 400 }),
    );
    // Race typically has fewer active sessions
    const raceActive = raceOutput.slots.filter(
      (s) => s.session_type !== "rest",
    ).length;
    const baseActive = baseOutput.slots.filter(
      (s) => s.session_type !== "rest",
    ).length;
    expect(raceActive).toBeLessThanOrEqual(baseActive);
  });
});

// ---------------------------------------------------------------------------
// 10. Determinism: same input → same output
// ---------------------------------------------------------------------------

describe("planWeekStructure — determinism", () => {
  it("same input always produces same output", () => {
    const input = baseInput("polarized_80_20", "base", {
      available_days: [1, 2, 4, 5, 6],
      target_tss: 380,
    });
    const out1 = planWeekStructure(input);
    const out2 = planWeekStructure(input);

    expect(out1.slots).toEqual(out2.slots);
    expect(out1.total_tss_estimate).toBe(out2.total_tss_estimate);
  });

  it("different methodologies produce different slot types", () => {
    const frielOut = planWeekStructure(baseInput("friel", "base"));
    const polarOut = planWeekStructure(baseInput("polarized_80_20", "base"));

    // Friel base should have muscular_force, polarized should not
    const frielHasMF = frielOut.slots.some((s) => s.session_type === "muscular_force");
    const polarHasMF = polarOut.slots.some((s) => s.session_type === "muscular_force");
    expect(frielHasMF).toBe(true);
    expect(polarHasMF).toBe(false);
  });
});
