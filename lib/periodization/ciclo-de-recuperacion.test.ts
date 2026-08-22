import { describe, it, expect } from "vitest";
import {
  esCicloUsable,
  fetchCicloDeRecuperacion,
  resolverCicloDeRecuperacion,
} from "./ciclo-de-recuperacion";

describe("resolverCicloDeRecuperacion — cascada plan → atleta → null", () => {
  it("sin plan ni atleta → null (doctrina por fase, comportamiento de hoy)", () => {
    expect(resolverCicloDeRecuperacion(null, null)).toBeNull();
    expect(resolverCicloDeRecuperacion(undefined, undefined)).toBeNull();
    expect(
      resolverCicloDeRecuperacion(
        { recovery_cycle_weeks_override: null },
        { recovery_cycle_weeks: null },
      ),
    ).toBeNull();
  });

  it("el atleta manda cuando el plan no tiene override", () => {
    expect(
      resolverCicloDeRecuperacion(
        { recovery_cycle_weeks_override: null },
        { recovery_cycle_weeks: 3 },
      ),
    ).toEqual({ semanasDeCarga: 3, origen: "atleta" });
  });

  it("el override del PLAN gana al atleta (el más específico manda)", () => {
    expect(
      resolverCicloDeRecuperacion(
        { recovery_cycle_weeks_override: 2 },
        { recovery_cycle_weeks: 4 },
      ),
    ).toEqual({ semanasDeCarga: 2, origen: "plan" });
  });

  it("un valor basura NO se usa: cae al siguiente nivel", () => {
    // 0, negativo, decimal, fuera de rango → caen al atleta.
    for (const basura of [0, -1, 2.5, 9, Number.NaN]) {
      expect(
        resolverCicloDeRecuperacion(
          { recovery_cycle_weeks_override: basura },
          { recovery_cycle_weeks: 3 },
        ),
      ).toEqual({ semanasDeCarga: 3, origen: "atleta" });
    }
    // Y si el atleta también trae basura → null.
    expect(
      resolverCicloDeRecuperacion(
        { recovery_cycle_weeks_override: 12 },
        { recovery_cycle_weeks: 0 },
      ),
    ).toBeNull();
  });

  it("acepta el rango completo del motor [1,8]", () => {
    expect(esCicloUsable(1)).toBe(true);
    expect(esCicloUsable(8)).toBe(true);
    expect(esCicloUsable(0)).toBe(false);
    expect(esCicloUsable(9)).toBe(false);
    expect(esCicloUsable(null)).toBe(false);
  });
});

describe("fetchCicloDeRecuperacion — fail-soft", () => {
  function mockSupabase(result: { data?: unknown; error?: unknown }) {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: result.data ?? null, error: result.error ?? null }),
          }),
        }),
      }),
    };
  }

  it("resuelve la cascada desde la fila del plan + atleta embebido", async () => {
    const supabase = mockSupabase({
      data: {
        recovery_cycle_weeks_override: null,
        athletes: { recovery_cycle_weeks: 3 },
      },
    });
    expect(await fetchCicloDeRecuperacion(supabase, "p1")).toEqual({
      semanasDeCarga: 3,
      origen: "atleta",
    });
  });

  it("error de lectura ⇒ null (jamás inventa un ciclo)", async () => {
    const supabase = mockSupabase({ error: { message: "column does not exist" } });
    expect(await fetchCicloDeRecuperacion(supabase, "p1")).toBeNull();
  });

  it("plan inexistente ⇒ null", async () => {
    const supabase = mockSupabase({ data: null });
    expect(await fetchCicloDeRecuperacion(supabase, "p1")).toBeNull();
  });

  it("una excepción del cliente ⇒ null", async () => {
    const supabase = {
      from: () => {
        throw new Error("boom");
      },
    };
    expect(await fetchCicloDeRecuperacion(supabase, "p1")).toBeNull();
  });
});
