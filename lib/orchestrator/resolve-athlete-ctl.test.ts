/**
 * Tests for resolveAthleteCtl.
 *
 * computePMC is tested independently in lib/strava/metrics.test.ts — here we
 * test the integration: cache-hit, on-demand compute, persist, and fallbacks.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mock lib/strava/metrics so PMC is predictable.
// ---------------------------------------------------------------------------

vi.mock("@/lib/strava/metrics", () => ({
  computePMC: vi.fn(),
}));

import { computePMC } from "@/lib/strava/metrics";
import { resolveAthleteCtl } from "./resolve-athlete-ctl";

const mockComputePMC = vi.mocked(computePMC);

// ---------------------------------------------------------------------------
// Supabase fake helpers
// ---------------------------------------------------------------------------

type Chain = Record<string, unknown>;

function makeActivityChain(
  rows: Array<{ start_date_local: string; tss: number | null }>,
  error: { message: string } | null = null,
): Chain {
  const chain: Chain = {
    select: () => chain,
    eq: () => chain,
    gte: () => chain,
    order: () => chain,
    then: (
      onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
    ) => Promise.resolve({ data: error ? null : rows, error }).then(onFulfilled),
  };
  return chain;
}

function makeUpdateChain(error: { message: string } | null = null): Chain {
  const chain: Chain = {
    update: () => chain,
    eq: () => chain,
    then: (
      onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
    ) => Promise.resolve({ data: null, error }).then(onFulfilled),
  };
  return chain;
}

function makeFakeSupabase(opts: {
  activityRows?: Array<{ start_date_local: string; tss: number | null }>;
  activityError?: { message: string } | null;
  updateError?: { message: string } | null;
}) {
  const {
    activityRows = [],
    activityError = null,
    updateError = null,
  } = opts;

  return {
    from(table: string): Chain {
      if (table === "strava_activities") {
        return makeActivityChain(activityRows, activityError ?? null);
      }
      if (table === "athletes") {
        return makeUpdateChain(updateError ?? null);
      }
      return {} as Chain;
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

const ATHLETE_ID = "athlete-test-uuid-1111";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveAthleteCtl", () => {
  it("returns cached CTL immediately without hitting DB", async () => {
    const supabase = makeFakeSupabase({});
    const fromSpy = vi.spyOn(supabase, "from");

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      42,
    );

    expect(result).toBe(42);
    // No DB calls when cache is warm
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it("no se fía de un 0 guardado: recalcula igual que si fuera null", async () => {
    // Simetría con la regla de más abajo (no persistir un cero): un 0 en
    // `athletes.current_ctl` es "no hay dato", no un CTL medido. Si el atajo se
    // lo creyera, el CTL quedaría congelado en 0 para siempre aunque Strava
    // tuviera historial — que es justo lo que le pasaba al atleta de prueba.
    mockComputePMC.mockReturnValue([
      { date: "2026-06-13", tss: 0, ctl: 41.2, atl: 12.0, tsb: 29.2 },
    ]);

    const supabase = makeFakeSupabase({
      activityRows: [{ start_date_local: "2026-06-01T06:00:00Z", tss: 120 }],
    });
    const fromSpy = vi.spyOn(supabase, "from");

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      0,
    );

    expect(result).toBe(41);
    expect(fromSpy).toHaveBeenCalledWith("strava_activities");
  });

  it("computes CTL on-demand when cachedCtl is null and persists result", async () => {
    // Ocho días con carga: el fixture representa a un atleta CON historial, y
    // desde 2026-09-21 eso hay que decirlo con días, no con dos filas. La
    // compuerta de `resolveStartCtl` exige `MIN_DIAS_CON_CARGA_PARA_VEREDICTO`
    // días de carga detrás del número antes de escribirlo en la columna — ver
    // el test hermano de aquí abajo, que es el que mide el caso contrario.
    const activityRows = Array.from({ length: 8 }, (_, i) => ({
      start_date_local: `2026-05-0${i + 1}T06:00:00Z`,
      tss: 100 - i,
    }));

    mockComputePMC.mockReturnValue([
      { date: "2026-05-01", tss: 100, ctl: 2.3, atl: 13.5, tsb: -11.2 },
      { date: "2026-05-03", tss: 80, ctl: 4.4, atl: 22.0, tsb: -17.6 },
      { date: "2026-06-13", tss: 0, ctl: 37.5, atl: 10.2, tsb: 27.3 }, // last = CTL
    ]);

    const supabase = makeFakeSupabase({ activityRows });
    const fromSpy = vi.spyOn(supabase, "from");

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      null,
    );

    // Last PMC point CTL = 37.5 → rounded to 38
    expect(result).toBe(38);

    // Verify strava_activities was queried
    expect(fromSpy).toHaveBeenCalledWith("strava_activities");
    // Verify athletes was updated (persist)
    expect(fromSpy).toHaveBeenCalledWith("athletes");
  });

  it("no persiste un CTL que sale de dos sesiones sueltas", async () => {
    // El `> 0` de antes escribía cualquier cosa. Un CTL respaldado por dos
    // días de carga no ancla una proyección de 24 semanas, y la columna
    // `athletes.current_ctl` es la invariante de la que se fían todos los
    // lectores: o NULL, o un ancla de verdad. Mismo criterio y misma función
    // (`resolveStartCtl`) que aplica el otro escritor, `recomputePmc`.
    mockComputePMC.mockReturnValue([
      { date: "2026-06-13", tss: 0, ctl: 37.5, atl: 10.2, tsb: 27.3 },
    ]);

    const supabase = makeFakeSupabase({
      activityRows: [
        { start_date_local: "2026-05-01T06:00:00Z", tss: 100 },
        { start_date_local: "2026-05-03T07:00:00Z", tss: 80 },
      ],
    });
    const fromSpy = vi.spyOn(supabase, "from");

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      null,
    );

    // El contrato con los pipelines NO cambia: se sigue devolviendo lo
    // calculado. Lo que cambia es qué se GUARDA.
    expect(result).toBe(38);
    expect(fromSpy).toHaveBeenCalledWith("strava_activities");
    expect(fromSpy).not.toHaveBeenCalledWith("athletes");
  });

  it("returns 0 and does not throw when strava_activities query fails", async () => {
    const supabase = makeFakeSupabase({
      activityError: { message: "connection timeout" },
    });

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      null,
    );

    expect(result).toBe(0);
    expect(mockComputePMC).not.toHaveBeenCalled();
  });

  it("returns 0 when athlete has no activities (empty rows)", async () => {
    const supabase = makeFakeSupabase({ activityRows: [] });

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      null,
    );

    expect(result).toBe(0);
    expect(mockComputePMC).not.toHaveBeenCalled();
  });

  it("returns computed CTL even when persist (athletes UPDATE) fails", async () => {
    const activityRows = [
      { start_date_local: "2026-06-01T06:00:00Z", tss: 150 },
    ];

    mockComputePMC.mockReturnValue([
      { date: "2026-06-13", tss: 0, ctl: 55.0, atl: 30.0, tsb: 25.0 },
    ]);

    const supabase = makeFakeSupabase({
      activityRows,
      updateError: { message: "DB update failed" },
    });

    // Should NOT throw even though the UPDATE failed
    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      null,
    );

    expect(result).toBe(55);
  });

  it("returns 0 when computePMC returns empty array", async () => {
    const activityRows = [
      { start_date_local: "2026-06-01T06:00:00Z", tss: 50 },
    ];

    mockComputePMC.mockReturnValue([]);

    const supabase = makeFakeSupabase({ activityRows });

    const result = await resolveAthleteCtl(
      supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      ATHLETE_ID,
      null,
    );

    expect(result).toBe(0);
  });
});
