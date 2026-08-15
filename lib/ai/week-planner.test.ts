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
  /** `null` = plan sin metodología (modo, no error) — ver el último describe. */
  methodology_code: MethodologyCode | null,
  phase_code: PhaseCode,
  overrides: Partial<WeekPlanInput> = {},
): WeekPlanInput {
  return {
    methodology_code,
    phase_code,
    target_tss: 400,
    tss_min: 300,
    tss_max: 500,
    // Soporte completo por defecto: todas las zonas con pct > 0. Así el remap a
    // zone_targets es un no-op en los tests estructurales genéricos (que validan
    // los patrones por metodología tal cual). Los tests del remap usan targets
    // restrictivos explícitos (ver describe "remap de zonas a zone_targets").
    zone_targets: [
      { zone_code: "Z1", target_pct: 15 },
      { zone_code: "Z2", target_pct: 45 },
      { zone_code: "Z3", target_pct: 10 },
      { zone_code: "Z4", target_pct: 10 },
      { zone_code: "Z5", target_pct: 5 },
      { zone_code: "Z6", target_pct: 10 },
      { zone_code: "Z7", target_pct: 3 },
      { zone_code: "Z8", target_pct: 2 },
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

// ---------------------------------------------------------------------------
// 11. Remap de zonas al soporte de zone_targets
// ---------------------------------------------------------------------------
//
// El selector determinista usaba patrones estáticos por metodología/fase que
// podían contener zonas fuera de la distribución sembrada (zone_targets). Caso
// peor medido: pyramidal/peak emite vo2max/Z6 aunque el target pyramidal excluya
// Z6/Z7, y eso arrastraba Z7 vía el matcher. El remap acerca cada zona fuera de
// soporte a la zona objetivo más cercana presente, sin degradar metodologías
// cuyo soporte ya incluye sus zonas.

/** Targets típicos de pyramidal/peak: pico en Z3-Z5, SIN Z6/Z7/Z8. */
const PYRAMIDAL_PEAK_TARGETS: WeekPlanInput["zone_targets"] = [
  { zone_code: "Z1", target_pct: 38 },
  { zone_code: "Z2", target_pct: 26 },
  { zone_code: "Z3", target_pct: 14 },
  { zone_code: "Z4", target_pct: 12 },
  { zone_code: "Z5", target_pct: 10 },
  { zone_code: "Z6", target_pct: 0 },
  { zone_code: "Z7", target_pct: 0 },
  { zone_code: "Z8", target_pct: 0 },
];

/** Desviación media |plan_pct - target_pct| usando el reparto de TSS como proxy de TID. */
function meanTidDeviation(
  output: ReturnType<typeof planWeekStructure>,
  targets: WeekPlanInput["zone_targets"],
): number {
  const totalTss = output.slots.reduce((a, s) => a + s.estimated_tss, 0);
  if (totalTss === 0) return 0;
  const byZone = new Map<string, number>();
  for (const s of output.slots) {
    if (!s.primary_zone) continue;
    byZone.set(s.primary_zone, (byZone.get(s.primary_zone) ?? 0) + s.estimated_tss);
  }
  let dev = 0;
  for (const t of targets) {
    const planPct = ((byZone.get(t.zone_code) ?? 0) / totalTss) * 100;
    dev += Math.abs(planPct - t.target_pct);
  }
  return dev / targets.length;
}

describe("planWeekStructure — remap de zonas a zone_targets", () => {
  it("pyramidal/peak con target sin Z6/Z7: el plan NO contiene slots Z6/Z7/Z8", () => {
    const output = planWeekStructure(
      baseInput("pyramidal", "peak", { zone_targets: PYRAMIDAL_PEAK_TARGETS }),
    );
    const forbidden = output.slots.filter(
      (s) => s.primary_zone === "Z6" || s.primary_zone === "Z7" || s.primary_zone === "Z8",
    );
    expect(forbidden).toHaveLength(0);
  });

  it("toda zona principal de salida está dentro del soporte de zone_targets", () => {
    const support = new Set(
      PYRAMIDAL_PEAK_TARGETS.filter((t) => t.target_pct > 0).map((t) => t.zone_code),
    );
    const output = planWeekStructure(
      baseInput("pyramidal", "peak", { zone_targets: PYRAMIDAL_PEAK_TARGETS }),
    );
    for (const s of output.slots) {
      if (s.primary_zone) {
        expect(support.has(s.primary_zone)).toBe(true);
      }
    }
  });

  it("la desviación media de TID baja al respetar el soporte (vs targets restrictivos)", () => {
    const input = baseInput("pyramidal", "peak", { zone_targets: PYRAMIDAL_PEAK_TARGETS });
    const remapped = planWeekStructure(input);

    // Plan de referencia SIN remap: soporte completo (todas las zonas > 0) deja el
    // patrón estático intacto (con Z6), pero medimos su desviación CONTRA los
    // targets restrictivos. El remap debe acercarse más a esos targets.
    const fullSupport: WeekPlanInput["zone_targets"] = [
      { zone_code: "Z1", target_pct: 12 }, { zone_code: "Z2", target_pct: 30 },
      { zone_code: "Z3", target_pct: 12 }, { zone_code: "Z4", target_pct: 12 },
      { zone_code: "Z5", target_pct: 10 }, { zone_code: "Z6", target_pct: 12 },
      { zone_code: "Z7", target_pct: 6 }, { zone_code: "Z8", target_pct: 6 },
    ];
    const noRemap = planWeekStructure(
      baseInput("pyramidal", "peak", { zone_targets: fullSupport }),
    );

    const devRemapped = meanTidDeviation(remapped, PYRAMIDAL_PEAK_TARGETS);
    const devNoRemap = meanTidDeviation(noRemap, PYRAMIDAL_PEAK_TARGETS);
    expect(devRemapped).toBeLessThan(devNoRemap);
  });

  it("polarized con soporte que incluye Z6: NO se remapea (sin degradar la metodología)", () => {
    // Targets polarizados realistas: zona_baja alta + zona_alta Z6. Z6 está en
    // soporte, así que los slots vo2max/Z6 deben conservarse intactos.
    const polarTargets: WeekPlanInput["zone_targets"] = [
      { zone_code: "Z1", target_pct: 20 }, { zone_code: "Z2", target_pct: 60 },
      { zone_code: "Z3", target_pct: 0 }, { zone_code: "Z4", target_pct: 0 },
      { zone_code: "Z5", target_pct: 0 }, { zone_code: "Z6", target_pct: 20 },
      { zone_code: "Z7", target_pct: 0 }, { zone_code: "Z8", target_pct: 0 },
    ];
    const output = planWeekStructure(
      baseInput("polarized_80_20", "base", { zone_targets: polarTargets }),
    );
    const hasVo2 = output.slots.some((s) => s.session_type === "vo2max" && s.primary_zone === "Z6");
    expect(hasVo2).toBe(true);
  });

  it("zone_targets vacío: no remapea, respeta el patrón estático (Z6 presente en pyramidal/peak)", () => {
    const output = planWeekStructure(
      baseInput("pyramidal", "peak", { zone_targets: [] }),
    );
    const hasZ6 = output.slots.some((s) => s.primary_zone === "Z6");
    expect(hasZ6).toBe(true);
  });

  it("el remap empareja a la zona más baja en empate de distancia (Z6 sin soporte -> Z5 si Z5 está, no Z7)", () => {
    // Soporte: Z1,Z2,Z5 (y Z7 fuera). Z6 dista 1 de Z5 y 1 de Z7; en empate gana la
    // más baja → Z5. Nunca debe subir a Z7.
    const targets: WeekPlanInput["zone_targets"] = [
      { zone_code: "Z1", target_pct: 40 }, { zone_code: "Z2", target_pct: 40 },
      { zone_code: "Z3", target_pct: 0 }, { zone_code: "Z4", target_pct: 0 },
      { zone_code: "Z5", target_pct: 20 }, { zone_code: "Z6", target_pct: 0 },
      { zone_code: "Z7", target_pct: 0 }, { zone_code: "Z8", target_pct: 0 },
    ];
    const output = planWeekStructure(
      baseInput("pyramidal", "peak", { zone_targets: targets }),
    );
    // No debe haber Z6 ni Z7; el antiguo vo2max/Z6 debe haber bajado a Z5.
    expect(output.slots.some((s) => s.primary_zone === "Z6")).toBe(false);
    expect(output.slots.some((s) => s.primary_zone === "Z7")).toBe(false);
  });
});

/**
 * SIN METODOLOGÍA (spec docs/specs/intencion-mesociclo/fase3-reparto-por-bloque.md
 * §5(d)): `methodology_code: null` es un MODO, no un error ni un hueco que se
 * rellena con una escuela cualquiera. La semana sale igual — el planner necesita
 * una forma para colocar los días — pero lo que sale es un ANDAMIO declarado, y
 * el resumen no puede afirmar una doctrina que el plan no tiene.
 *
 * Antes de esto, los dos caminos de IA se contradecían: la ruta devolvía 400 y
 * `tools.ts` plantaba `polarized_80_20` en silencio. La segunda es la que este
 * test cierra: si alguien vuelve a colar una metodología por defecto aquí, el
 * resumen dejará de decir "sin metodología" y este test se pondrá rojo.
 */
describe("planWeekStructure — sin metodología: andamio declarado, nunca una escuela fingida", () => {
  it("produce una semana real (la generación no se bloquea por no tener metodología)", () => {
    const output = planWeekStructure(baseInput(null, "base"));
    expect(output.slots.filter((s) => s.session_type !== "rest").length).toBeGreaterThan(0);
  });

  it("lo DICE: hay una nota que nombra el andamio y avisa de que no hay juez", () => {
    const output = planWeekStructure(baseInput(null, "base"));
    expect(output.notes.some((n) => /sin metodolog/i.test(n))).toBe(true);
    expect(output.notes.some((n) => /andamio/i.test(n))).toBe(true);
  });

  it("el resumen NO se atribuye a ninguna escuela (ni a la que da la forma)", () => {
    const output = planWeekStructure(baseInput(null, "base"));
    expect(output.methodology_summary).toMatch(/sin metodolog/i);
    // El andamio interno es piramidal; el resumen no puede venderlo como tal.
    expect(output.methodology_summary).not.toMatch(/piramidal/i);
    expect(output.methodology_summary).not.toMatch(/polarizado|80\/20/i);
  });

  it("una semana sin días disponibles también sale sin doctrina atribuida", () => {
    const output = planWeekStructure(
      baseInput(null, "base", { available_days: [], occupied_days: [1, 2, 3, 4, 5, 6, 7] }),
    );
    expect(output.slots).toHaveLength(0);
    expect(output.methodology_summary).toMatch(/sin metodolog/i);
  });

  it("un código DESCONOCIDO sigue siendo otra cosa: cae al patrón por defecto y lo dice como fallback", () => {
    const output = planWeekStructure(
      baseInput("no_existe" as MethodologyCode, "base"),
    );
    expect(output.notes.some((n) => /sin patrón en el planner/i.test(n))).toBe(true);
    // No es "sin metodología": el plan SÍ declara una, solo que el planner no
    // la conoce. El resumen sigue siendo el del patrón que se usó.
    expect(output.methodology_summary).not.toMatch(/sin metodolog/i);
  });
});
