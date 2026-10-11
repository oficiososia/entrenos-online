/**
 * resolve-athlete-context.test.ts
 *
 * Tests for the shared athlete context resolver (level_n + ctl_actual).
 * Verifies that both the dialog and wizard entry points use the same brain.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// El CTL de hoy (al vuelo) se prueba aparte: aquí se fija su valor.
// ---------------------------------------------------------------------------

vi.mock("@/lib/periodization/ctl-de-hoy", () => ({
  ctlAnclaDeHoy: vi.fn(),
}));

import { ctlAnclaDeHoy } from "@/lib/periodization/ctl-de-hoy";
import { resolveAthleteContext, resolveLevelN } from "./resolve-athlete-context";

const mockResolveCtl = vi.mocked(ctlAnclaDeHoy);

// ---------------------------------------------------------------------------
// Supabase fake helpers
// ---------------------------------------------------------------------------

type Chain = Record<string, unknown>;

interface FakeSupabaseOpts {
  disciplineLevelRows?: Array<{ level_id: number }>;
  disciplineLevelError?: { message: string } | null;
  athleteLevelRows?: Array<{ id: number; n: number }>;
  athleteLevelError?: { message: string } | null;
}

function makeFakeSupabase(opts: FakeSupabaseOpts) {
  const {
    disciplineLevelRows = [],
    disciplineLevelError = null,
    athleteLevelRows = [],
    athleteLevelError = null,
  } = opts;

  return {
    from(table: string): Chain {
      if (table === "athlete_discipline_levels") {
        const chain: Chain = {
          select: () => chain,
          eq: () => chain,
          then: (onFulfilled?: (v: { data: unknown; error: unknown }) => unknown) =>
            Promise.resolve({
              data: disciplineLevelError ? null : disciplineLevelRows,
              error: disciplineLevelError,
            }).then(onFulfilled),
        };
        return chain;
      }
      if (table === "athlete_levels") {
        const chain: Chain = {
          select: () => chain,
          in: () => chain,
          then: (onFulfilled?: (v: { data: unknown; error: unknown }) => unknown) =>
            Promise.resolve({
              data: athleteLevelError ? null : athleteLevelRows,
              error: athleteLevelError,
            }).then(onFulfilled),
        };
        return chain;
      }
      return {} as Chain;
    },
  };
}

const ATHLETE_ID = "athlete-test-uuid-2222";

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// resolveLevelN tests
// ---------------------------------------------------------------------------

describe("resolveLevelN", () => {
  it("returns minimum n across all discipline levels", async () => {
    const supabase = makeFakeSupabase({
      disciplineLevelRows: [{ level_id: 1 }, { level_id: 2 }, { level_id: 3 }],
      athleteLevelRows: [
        { id: 1, n: 6 },
        { id: 2, n: 4 },
        { id: 3, n: 7 },
      ],
    });

    const result = await resolveLevelN(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    // minimum of [6, 4, 7] = 4
    expect(result).toBe(4);
  });

  it("returns N5 default when athlete has no discipline levels", async () => {
    const supabase = makeFakeSupabase({
      disciplineLevelRows: [],
    });

    const result = await resolveLevelN(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result).toBe(5);
  });

  it("returns N5 default when athlete_discipline_levels query errors", async () => {
    const supabase = makeFakeSupabase({
      disciplineLevelError: { message: "RLS policy violation" },
    });

    const result = await resolveLevelN(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result).toBe(5);
  });

  it("returns N5 default when athlete_levels lookup returns no rows", async () => {
    const supabase = makeFakeSupabase({
      disciplineLevelRows: [{ level_id: 99 }],
      athleteLevelRows: [],
    });

    const result = await resolveLevelN(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result).toBe(5);
  });

  it("returns N5 default when athlete_levels query errors", async () => {
    const supabase = makeFakeSupabase({
      disciplineLevelRows: [{ level_id: 1 }],
      athleteLevelError: { message: "connection timeout" },
    });

    const result = await resolveLevelN(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result).toBe(5);
  });

  it("returns single level n when only one discipline configured", async () => {
    const supabase = makeFakeSupabase({
      disciplineLevelRows: [{ level_id: 5 }],
      athleteLevelRows: [{ id: 5, n: 3 }],
    });

    const result = await resolveLevelN(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// resolveAthleteContext tests
// ---------------------------------------------------------------------------

describe("resolveAthleteContext", () => {
  it("returns level_n and ctl_actual resolved in parallel", async () => {
    mockResolveCtl.mockResolvedValue(72);

    const supabase = makeFakeSupabase({
      disciplineLevelRows: [{ level_id: 10 }],
      athleteLevelRows: [{ id: 10, n: 2 }],
    });

    const result = await resolveAthleteContext(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result.level_n).toBe(2);
    expect(result.ctl_actual).toBe(72);
    expect(mockResolveCtl).toHaveBeenCalledWith(expect.anything(), ATHLETE_ID);
  });

  it("sin ancla, ctl_actual es null — no un 0 que la IA leería como CTL medido", async () => {
    mockResolveCtl.mockResolvedValue(null);

    const supabase = makeFakeSupabase({ disciplineLevelRows: [] });

    const result = await resolveAthleteContext(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
    );

    expect(result.level_n).toBe(5);
    expect(result.ctl_actual).toBeNull();
  });
});
