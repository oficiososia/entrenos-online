/**
 * Unit tests for phase-directive.ts
 *
 * Tests the loader (getPhaseDirective, getAllPhaseDirectives) using a mock
 * Supabase client, and the zone lookup (continuityTargetForZone).
 * No real DB connection required.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPhaseDirective,
  getAllPhaseDirectives,
  type PhaseDirective,
} from "@/lib/periodization/phase-directive";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

// ---------------------------------------------------------------------------
// Mock helpers
// ---------------------------------------------------------------------------

function makeRow(overrides: Partial<{
  phase_code: string;
  phase_focus: string;
  ai_guidance: string;
  quality_sessions_per_week: number | null;
  deload_volume_reduction_pct: number | null;
  taper_strategy: string;
  continuity_target_by_zone: Record<string, string> | null;
}> = {}) {
  return {
    phase_code: "especifico",
    phase_focus: "Desarrollar capacidad específica",
    ai_guidance: "Intervalos Z4 dos veces por semana.",
    quality_sessions_per_week: 2,
    deload_volume_reduction_pct: null,
    taper_strategy: "volume_down_intensity_hold",
    continuity_target_by_zone: {
      Z3: "continuo",
      Z4: "mixto",
      Z5: "mixto",
      Z6: "fragmentado",
      Z7: "fragmentado",
      Z8: "fragmentado",
    },
    ...overrides,
  };
}

/**
 * Creates a minimal Supabase client mock.
 * The mock intercepts .from().select().eq().eq().maybeSingle() (single row)
 * and .from().select().eq() (multi-row array).
 */
function makeClient(opts: {
  singleRow?: ReturnType<typeof makeRow> | null;
  multiRows?: ReturnType<typeof makeRow>[];
  error?: { message: string };
}): SupabaseClient<Database> {
  const { singleRow = null, multiRows = [], error = null } = opts;

  // Build a fluent mock chain
  const maybeSingleFn = vi.fn().mockResolvedValue({ data: singleRow, error });

  // Multi-row path (no maybeSingle, just resolves the promise)
  const multiPromise = Promise.resolve({ data: multiRows, error });

  // eq() returns an object that has both maybeSingle() and is itself a
  // thenable (for multi-row await)
  const eqChain = Object.assign(multiPromise, {
    eq: vi.fn().mockReturnThis(),
    maybeSingle: maybeSingleFn,
    select: vi.fn().mockReturnThis(),
  });

  // First eq() on the select chain returns eqChain
  const selectChain = {
    eq: vi.fn().mockReturnValue(eqChain),
  };

  const fromFn = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue(selectChain),
  });

  return { from: fromFn } as unknown as SupabaseClient<Database>;
}

// ---------------------------------------------------------------------------
// Tests: getPhaseDirective
// ---------------------------------------------------------------------------

describe("getPhaseDirective — happy path", () => {
  it("returns a PhaseDirective when the DB has data", async () => {
    const client = makeClient({ singleRow: makeRow() });
    const result = await getPhaseDirective(client, "method-uuid", "especifico");
    expect(result).not.toBeNull();
  });

  it("maps qualitySessionsPerWeek from DB row", async () => {
    const client = makeClient({ singleRow: makeRow({ quality_sessions_per_week: 3 }) });
    const result = await getPhaseDirective(client, "method-uuid", "especifico");
    expect(result?.qualitySessionsPerWeek).toBe(3);
  });

  it("maps deloadVolumeReductionPct from DB row", async () => {
    const client = makeClient({
      singleRow: makeRow({ deload_volume_reduction_pct: 40, phase_code: "descarga" }),
    });
    const result = await getPhaseDirective(client, "method-uuid", "descarga");
    expect(result?.deloadVolumeReductionPct).toBe(40);
  });

  it("maps taperStrategy from DB row", async () => {
    const client = makeClient({
      singleRow: makeRow({ taper_strategy: "volume_and_intensity_down" }),
    });
    const result = await getPhaseDirective(client, "method-uuid", "transicion");
    expect(result?.taperStrategy).toBe("volume_and_intensity_down");
  });

  it("maps aiGuidance and phaseFocus", async () => {
    const client = makeClient({
      singleRow: makeRow({
        ai_guidance: "Usa largos en Z1.",
        phase_focus: "Base aeróbica",
      }),
    });
    const result = await getPhaseDirective(client, "method-uuid", "base");
    expect(result?.aiGuidance).toBe("Usa largos en Z1.");
    expect(result?.phaseFocus).toBe("Base aeróbica");
  });

  it("returns null qualitySessionsPerWeek when DB value is null", async () => {
    const client = makeClient({
      singleRow: makeRow({ quality_sessions_per_week: null }),
    });
    const result = await getPhaseDirective(client, "method-uuid", "base");
    expect(result?.qualitySessionsPerWeek).toBeNull();
  });

  it("returns null deloadVolumeReductionPct for non-deload phase", async () => {
    const client = makeClient({
      singleRow: makeRow({ deload_volume_reduction_pct: null }),
    });
    const result = await getPhaseDirective(client, "method-uuid", "especifico");
    expect(result?.deloadVolumeReductionPct).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests: continuityTargetForZone
// ---------------------------------------------------------------------------

describe("continuityTargetForZone — zone lookup", () => {
  let directive: PhaseDirective;

  beforeEach(async () => {
    const client = makeClient({
      singleRow: makeRow({
        continuity_target_by_zone: {
          Z3: "continuo",
          Z4: "mixto",
          Z5: "mixto",
          Z6: "fragmentado",
          Z7: "fragmentado",
          Z8: "fragmentado",
        },
      }),
    });
    const result = await getPhaseDirective(client, "m", "especifico");
    directive = result!;
  });

  it("returns 'continuo' for Z3 in especifico", () => {
    expect(directive.continuityTargetForZone("Z3")).toBe("continuo");
  });

  it("returns 'mixto' for Z4 in especifico", () => {
    expect(directive.continuityTargetForZone("Z4")).toBe("mixto");
  });

  it("returns 'mixto' for Z5 in especifico", () => {
    expect(directive.continuityTargetForZone("Z5")).toBe("mixto");
  });

  it("returns 'fragmentado' for Z6 (VO2max — always fragmentado)", () => {
    expect(directive.continuityTargetForZone("Z6")).toBe("fragmentado");
  });

  it("returns 'fragmentado' for Z7", () => {
    expect(directive.continuityTargetForZone("Z7")).toBe("fragmentado");
  });

  it("returns 'fragmentado' for Z8 (anaeróbico — always fragmentado)", () => {
    expect(directive.continuityTargetForZone("Z8")).toBe("fragmentado");
  });

  it("returns null for an unknown zone code", () => {
    expect(directive.continuityTargetForZone("Z9")).toBeNull();
  });

  it("returns null for Z1 (parked zone — not in continuity map)", () => {
    expect(directive.continuityTargetForZone("Z1")).toBeNull();
  });

  it("returns null for Z2 (parked zone)", () => {
    expect(directive.continuityTargetForZone("Z2")).toBeNull();
  });

  it("returns null when continuity_target_by_zone is null in DB", async () => {
    const client = makeClient({
      singleRow: makeRow({ continuity_target_by_zone: null }),
    });
    const result = await getPhaseDirective(client, "m", "base");
    expect(result?.continuityTargetForZone("Z3")).toBeNull();
    expect(result?.continuityTargetForZone("Z4")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests: phase-level continuity progression rules
// ---------------------------------------------------------------------------

describe("continuityTargetForZone — phase progression rules", () => {
  async function makeDirectiveForPhase(
    zoneMap: Record<string, string>,
  ): Promise<PhaseDirective> {
    const client = makeClient({
      singleRow: makeRow({ continuity_target_by_zone: zoneMap }),
    });
    return (await getPhaseDirective(client, "m", "base"))!;
  }

  it("Z4 is 'fragmentado' in base", async () => {
    const d = await makeDirectiveForPhase({
      Z3: "mixto", Z4: "fragmentado", Z5: "fragmentado",
      Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado",
    });
    expect(d.continuityTargetForZone("Z4")).toBe("fragmentado");
  });

  it("Z4 is 'mixto' in especifico", async () => {
    const d = await makeDirectiveForPhase({
      Z3: "continuo", Z4: "mixto", Z5: "mixto",
      Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado",
    });
    expect(d.continuityTargetForZone("Z4")).toBe("mixto");
  });

  it("Z4 is 'continuo' in pico", async () => {
    const d = await makeDirectiveForPhase({
      Z3: "continuo", Z4: "continuo", Z5: "continuo",
      Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado",
    });
    expect(d.continuityTargetForZone("Z4")).toBe("continuo");
  });

  it("Z6/Z7 are always 'fragmentado' across all phase archetypes", async () => {
    for (const map of [
      { Z3: "mixto",   Z4: "fragmentado", Z5: "fragmentado", Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado" },
      { Z3: "continuo",Z4: "mixto",       Z5: "mixto",       Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado" },
      { Z3: "continuo",Z4: "continuo",    Z5: "continuo",    Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado" },
    ]) {
      const d = await makeDirectiveForPhase(map);
      expect(d.continuityTargetForZone("Z6")).toBe("fragmentado");
      expect(d.continuityTargetForZone("Z7")).toBe("fragmentado");
    }
  });

  it("Z8 is always 'fragmentado'", async () => {
    for (const map of [
      { Z3: "mixto",   Z4: "fragmentado", Z8: "fragmentado" },
      { Z3: "continuo",Z4: "continuo",    Z8: "fragmentado" },
    ]) {
      const d = await makeDirectiveForPhase(map as Record<string, string>);
      expect(d.continuityTargetForZone("Z8")).toBe("fragmentado");
    }
  });
});

// ---------------------------------------------------------------------------
// Tests: getPhaseDirective — null / error cases
// ---------------------------------------------------------------------------

describe("getPhaseDirective — null and error handling", () => {
  it("returns null when DB returns no row (maybeSingle → data: null)", async () => {
    const client = makeClient({ singleRow: null });
    const result = await getPhaseDirective(client, "method-uuid", "base");
    expect(result).toBeNull();
  });

  it("returns null when DB returns an error", async () => {
    const client = makeClient({
      singleRow: null,
      error: { message: "DB error" },
    });
    const result = await getPhaseDirective(client, "method-uuid", "base");
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Tests: getAllPhaseDirectives
// ---------------------------------------------------------------------------

describe("getAllPhaseDirectives — batch loader", () => {
  it("returns a Map keyed by phase_code", async () => {
    const rows = [
      makeRow({ phase_code: "base",      quality_sessions_per_week: 1 }),
      makeRow({ phase_code: "especifico",quality_sessions_per_week: 2 }),
      makeRow({ phase_code: "pico",      quality_sessions_per_week: 2 }),
      makeRow({ phase_code: "descarga",  quality_sessions_per_week: 1, deload_volume_reduction_pct: 40 }),
      makeRow({ phase_code: "transicion",quality_sessions_per_week: 0, deload_volume_reduction_pct: 60 }),
      makeRow({ phase_code: "mantenimiento", quality_sessions_per_week: 1 }),
    ];

    // For multi-row, the mock resolves directly (no maybeSingle call)
    const client = makeClient({ multiRows: rows });
    const map = await getAllPhaseDirectives(client, "method-uuid");

    expect(map.size).toBe(6);
    expect(map.has("base")).toBe(true);
    expect(map.has("especifico")).toBe(true);
    expect(map.has("pico")).toBe(true);
    expect(map.has("descarga")).toBe(true);
    expect(map.has("transicion")).toBe(true);
    expect(map.has("mantenimiento")).toBe(true);
  });

  it("returns correct qualitySessionsPerWeek per phase", async () => {
    const rows = [
      makeRow({ phase_code: "base",       quality_sessions_per_week: 1 }),
      makeRow({ phase_code: "especifico", quality_sessions_per_week: 2 }),
      makeRow({ phase_code: "descarga",   quality_sessions_per_week: 1, deload_volume_reduction_pct: 40 }),
    ];
    const client = makeClient({ multiRows: rows });
    const map = await getAllPhaseDirectives(client, "m");

    expect(map.get("base")?.qualitySessionsPerWeek).toBe(1);
    expect(map.get("especifico")?.qualitySessionsPerWeek).toBe(2);
    expect(map.get("descarga")?.deloadVolumeReductionPct).toBe(40);
  });

  it("returns an empty map when DB returns error", async () => {
    const client = makeClient({ multiRows: [], error: { message: "fail" } });
    const map = await getAllPhaseDirectives(client, "m");
    expect(map.size).toBe(0);
  });

  it("returns an empty map when there are no rows", async () => {
    const client = makeClient({ multiRows: [] });
    const map = await getAllPhaseDirectives(client, "m");
    expect(map.size).toBe(0);
  });

  it("zone lookup works through the Map entries", async () => {
    const rows = [
      makeRow({
        phase_code: "base",
        continuity_target_by_zone: { Z3: "mixto", Z4: "fragmentado", Z5: "fragmentado", Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado" },
      }),
      makeRow({
        phase_code: "pico",
        continuity_target_by_zone: { Z3: "continuo", Z4: "continuo", Z5: "continuo", Z6: "fragmentado", Z7: "fragmentado", Z8: "fragmentado" },
      }),
    ];
    const client = makeClient({ multiRows: rows });
    const map = await getAllPhaseDirectives(client, "m");

    expect(map.get("base")?.continuityTargetForZone("Z3")).toBe("mixto");
    expect(map.get("base")?.continuityTargetForZone("Z4")).toBe("fragmentado");
    expect(map.get("pico")?.continuityTargetForZone("Z4")).toBe("continuo");
    expect(map.get("pico")?.continuityTargetForZone("Z6")).toBe("fragmentado");
  });
});

// ---------------------------------------------------------------------------
// Tests: deload / taper defaults
// ---------------------------------------------------------------------------

describe("deload and taper defaults", () => {
  it("descarga has 40% deload and volume_down_intensity_hold", async () => {
    const client = makeClient({
      singleRow: makeRow({
        phase_code: "descarga",
        deload_volume_reduction_pct: 40,
        taper_strategy: "volume_down_intensity_hold",
      }),
    });
    const result = await getPhaseDirective(client, "m", "descarga");
    expect(result?.deloadVolumeReductionPct).toBe(40);
    expect(result?.taperStrategy).toBe("volume_down_intensity_hold");
  });

  it("transicion has 60% deload and volume_and_intensity_down", async () => {
    const client = makeClient({
      singleRow: makeRow({
        phase_code: "transicion",
        deload_volume_reduction_pct: 60,
        taper_strategy: "volume_and_intensity_down",
      }),
    });
    const result = await getPhaseDirective(client, "m", "transicion");
    expect(result?.deloadVolumeReductionPct).toBe(60);
    expect(result?.taperStrategy).toBe("volume_and_intensity_down");
  });

  it("active phases (base, especifico, pico) have null deload", async () => {
    for (const phase of ["base", "especifico", "pico"]) {
      const client = makeClient({
        singleRow: makeRow({ phase_code: phase, deload_volume_reduction_pct: null }),
      });
      const result = await getPhaseDirective(client, "m", phase);
      expect(result?.deloadVolumeReductionPct).toBeNull();
    }
  });
});
