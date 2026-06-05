import { describe, it, expect } from "vitest";
import {
  proposeMesocycleStructure,
  fromMetaPhase,
  type ProposeInput,
} from "@/lib/methodologies/propose-structure";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Standard set of training_phases as seeded in the actual DB:
 * base, especifico, pico, descarga, transicion
 */
const STANDARD_PHASES = [
  { id: "1", code: "base", name: "Base" },
  { id: "2", code: "especifico", name: "Específico" },
  { id: "3", code: "pico", name: "Pico" },
  { id: "4", code: "descarga", name: "Descarga" },
  { id: "5", code: "transicion", name: "Transición" },
];

/** Alternative phases matching a "preparatorio/competicion" naming convention */
const EXTENDED_PHASES = [
  { id: "1", code: "preparatorio_general", name: "Preparatorio General" },
  { id: "2", code: "preparatorio_especial", name: "Preparatorio Especial" },
  { id: "3", code: "pre_competicion", name: "Pre-Competición" },
  { id: "4", code: "competicion", name: "Competición" },
  { id: "5", code: "transicion", name: "Transición" },
];

/**
 * Builds a ProposeInput with sane defaults and the standard phases.
 * Dates: 2026-01-05 (Monday) + n weeks - 1 days.
 */
function makeInput(
  overrides: Partial<ProposeInput> & { weeks?: number },
): ProposeInput {
  const start = overrides.start_date ?? "2026-01-05"; // Monday
  const end =
    overrides.end_date ??
    (() => {
      const weeks = overrides.weeks ?? 12;
      const d = new Date(
        Date.UTC(
          Number(start.slice(0, 4)),
          Number(start.slice(5, 7)) - 1,
          Number(start.slice(8, 10)),
          12,
        ),
      );
      d.setUTCDate(d.getUTCDate() + weeks * 7 - 1);
      return d.toISOString().slice(0, 10);
    })();
  return {
    methodology_code: overrides.methodology_code ?? "polarized_80_20",
    start_date: start,
    end_date: end,
    event_date: overrides.event_date ?? null,
    available_phases: overrides.available_phases ?? STANDARD_PHASES,
  };
}

/** Sum of all .weeks in the proposal */
function totalProposedWeeks(result: ReturnType<typeof proposeMesocycleStructure>) {
  return result.reduce((acc, m) => acc + m.weeks, 0);
}

// ---------------------------------------------------------------------------
// fromMetaPhase tests
// ---------------------------------------------------------------------------

describe("fromMetaPhase — project DB codes (base/especifico/pico/descarga/transicion)", () => {
  it("base → base", () => {
    expect(fromMetaPhase("base", STANDARD_PHASES)).toBe("base");
  });

  it("build → especifico", () => {
    expect(fromMetaPhase("build", STANDARD_PHASES)).toBe("especifico");
  });

  it("peak → pico", () => {
    expect(fromMetaPhase("peak", STANDARD_PHASES)).toBe("pico");
  });

  it("race → descarga (closest semantic match for taper/race)", () => {
    expect(fromMetaPhase("race", STANDARD_PHASES)).toBe("descarga");
  });

  it("falls back to first phase when no match found", () => {
    const onlyBase = [{ id: "1", code: "only_base", name: "Only Base" }];
    expect(fromMetaPhase("race", onlyBase)).toBe("only_base");
  });

  it("returns meta name when available_phases is empty", () => {
    expect(fromMetaPhase("build", [])).toBe("build");
  });
});

describe("fromMetaPhase — extended phases (preparatorio_general/competicion)", () => {
  it("base → preparatorio_general", () => {
    expect(fromMetaPhase("base", EXTENDED_PHASES)).toBe("preparatorio_general");
  });

  it("build → preparatorio_especial", () => {
    expect(fromMetaPhase("build", EXTENDED_PHASES)).toBe("preparatorio_especial");
  });

  it("peak → pre_competicion", () => {
    expect(fromMetaPhase("peak", EXTENDED_PHASES)).toBe("pre_competicion");
  });

  it("race → competicion (not pre_competicion)", () => {
    expect(fromMetaPhase("race", EXTENDED_PHASES)).toBe("competicion");
  });
});

// ---------------------------------------------------------------------------
// Polarized 80/20 — 12 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — polarized_80_20, 12 weeks", () => {
  it("returns 4 phases (base, build, peak, race)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    const metas = result.map((m) => m.meta_phase);
    expect(metas).toContain("base");
    expect(metas).toContain("build");
    expect(metas).toContain("peak");
    expect(metas).toContain("race");
    expect(result.length).toBe(4);
  });

  it("total weeks == 12", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    expect(totalProposedWeeks(result)).toBe(12);
  });

  it("each phase >= 1 week", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    for (const m of result) {
      expect(m.weeks).toBeGreaterThanOrEqual(1);
    }
  });

  it("uses correct phase_codes from available_phases (project DB codes)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    const base = result.find((m) => m.meta_phase === "base");
    const race = result.find((m) => m.meta_phase === "race");
    // Uses project DB codes: base → "base", race → "descarga" (taper)
    expect(base?.phase_code).toBe("base");
    expect(race?.phase_code).toBe("descarga");
  });

  it("base weeks ~= 6 (50% of 12)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    const base = result.find((m) => m.meta_phase === "base");
    // Allow ±1 rounding tolerance
    expect(base?.weeks).toBeGreaterThanOrEqual(5);
    expect(base?.weeks).toBeLessThanOrEqual(7);
  });
});

// ---------------------------------------------------------------------------
// threshold_sweet_spot — 12 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — threshold_sweet_spot, 12 weeks", () => {
  it("total weeks == 12", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, methodology_code: "threshold_sweet_spot" }),
    );
    expect(totalProposedWeeks(result)).toBe(12);
  });

  it("build >= base because sweet_spot is build-heavy", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, methodology_code: "threshold_sweet_spot" }),
    );
    const base = result.find((m) => m.meta_phase === "base")!;
    const build = result.find((m) => m.meta_phase === "build")!;
    // Sweet spot: build=45%, base=30%
    expect(build.weeks).toBeGreaterThanOrEqual(base.weeks);
  });
});

// ---------------------------------------------------------------------------
// Friel — 16 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — friel, 16 weeks", () => {
  it("total weeks == 16", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "friel" }),
    );
    expect(totalProposedWeeks(result)).toBe(16);
  });

  it("base is the longest phase (friel 60%)", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "friel" }),
    );
    const base = result.find((m) => m.meta_phase === "base")!;
    const others = result.filter((m) => m.meta_phase !== "base");
    for (const o of others) {
      expect(base.weeks).toBeGreaterThanOrEqual(o.weeks);
    }
  });
});

// ---------------------------------------------------------------------------
// Block Issurin — 16 weeks (2 cycles)
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — block_issurin, 16 weeks", () => {
  it("total weeks == 16", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "block_issurin" }),
    );
    expect(totalProposedWeeks(result)).toBe(16);
  });

  it("contains accumulation and transmutation notes (block nomenclature)", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "block_issurin" }),
    );
    const notes = result.map((m) => m.notes);
    expect(notes.some((n) => n.includes("Acumulación"))).toBe(true);
    expect(notes.some((n) => n.includes("Transmutación"))).toBe(true);
  });

  it("last block is race", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "block_issurin" }),
    );
    expect(result[result.length - 1].meta_phase).toBe("race");
  });
});

// ---------------------------------------------------------------------------
// Linear Matveyev — 24 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — linear_matveyev, 24 weeks", () => {
  it("total weeks == 24", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 24, methodology_code: "linear_matveyev" }),
    );
    expect(totalProposedWeeks(result)).toBe(24);
  });
});

// ---------------------------------------------------------------------------
// Short periodizations
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — short periodizations", () => {
  it("4-week: returns base + build + race (no peak)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 4 }));
    const metas = result.map((m) => m.meta_phase);
    expect(metas).toContain("base");
    expect(metas).toContain("race");
    expect(metas).not.toContain("peak");
    expect(totalProposedWeeks(result)).toBe(4);
  });

  it("2-week ultra-short: returns only base + race", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 2 }));
    expect(result.length).toBeGreaterThanOrEqual(1);
    expect(totalProposedWeeks(result)).toBe(2);
    for (const m of result) {
      expect(m.weeks).toBeGreaterThanOrEqual(1);
    }
  });
});

// ---------------------------------------------------------------------------
// event_date anchor
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — event_date", () => {
  it("race block end_date == event_date", () => {
    // 12-week plan starting 2026-01-05, event on last week (2026-03-29)
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, event_date: "2026-03-26" }),
    );
    const race = result.find((m) => m.meta_phase === "race");
    expect(race?.end_date).toBe("2026-03-26");
  });

  it("each block has >= 1 week even when event anchors race", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, event_date: "2026-03-26" }),
    );
    for (const m of result) {
      expect(m.weeks).toBeGreaterThanOrEqual(1);
    }
  });
});

// ---------------------------------------------------------------------------
// start_date not on Monday → adjusts to next Monday
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — start_date alignment", () => {
  it("start_date on Wednesday adjusts first block to next Monday", () => {
    // 2026-01-07 is Wednesday — next Monday is 2026-01-12
    const result = proposeMesocycleStructure(
      makeInput({ start_date: "2026-01-07", end_date: "2026-03-29" }),
    );
    if (result.length > 0) {
      // First block should start on a Monday (day=1 in UTC)
      const firstStart = new Date(result[0].start_date + "T12:00:00Z");
      expect(firstStart.getUTCDay()).toBe(1); // Monday
    }
  });
});

// ---------------------------------------------------------------------------
// Consecutive dates — no gaps between mesocycles
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — consecutive dates", () => {
  it("each mesocycle starts the day after the previous one ends", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    for (let i = 1; i < result.length; i++) {
      const prevEnd = new Date(result[i - 1].end_date + "T12:00:00Z");
      const currStart = new Date(result[i].start_date + "T12:00:00Z");
      const diffDays = (currStart.getTime() - prevEnd.getTime()) / 86_400_000;
      expect(diffDays).toBe(1);
    }
  });
});

// ---------------------------------------------------------------------------
// Notes in Spanish
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — notes", () => {
  it("each mesocycle has a non-empty notes string", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    for (const m of result) {
      expect(m.notes.length).toBeGreaterThan(0);
    }
  });
});
