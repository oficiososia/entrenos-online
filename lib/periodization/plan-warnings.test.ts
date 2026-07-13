import { describe, it, expect } from "vitest";

import { appendPlanWarning, computePlanWarnings, generatedContentWarning } from "./plan-warnings";

const BASE = {
  weeks: 24,
  distance: "ironman",
  hasEvent: true,
  weeklyHoursTarget: 16,
  declaredLevelsCount: 3,
};

describe("computePlanWarnings (degradación CON aviso, P1 it01)", () => {
  it("plan completo y con datos → sin avisos", () => {
    expect(computePlanWarnings(BASE)).toEqual([]);
  });

  it("IM a 8 semanas → ventana_insuficiente (el motor ya no miente por omisión)", () => {
    const w = computePlanWarnings({ ...BASE, weeks: 8 });
    expect(w.map((x) => x.code)).toContain("ventana_insuficiente");
  });

  it("ventana justa pero ≥ mínimo → sin aviso de ventana (20 para IM)", () => {
    const w = computePlanWarnings({ ...BASE, weeks: 20 });
    expect(w.map((x) => x.code)).not.toContain("ventana_insuficiente");
  });

  it("sin horas objetivo → horas_asumidas; sin niveles → nivel_asumido", () => {
    const w = computePlanWarnings({
      ...BASE,
      weeklyHoursTarget: null,
      declaredLevelsCount: 0,
    });
    const codes = w.map((x) => x.code);
    expect(codes).toContain("horas_asumidas");
    expect(codes).toContain("nivel_asumido");
  });

  it("sin evento → sin_evento (y NO evalúa ventana: no hay distancia que exigir)", () => {
    const w = computePlanWarnings({ ...BASE, hasEvent: false, distance: null, weeks: 6 });
    const codes = w.map((x) => x.code);
    expect(codes).toContain("sin_evento");
    expect(codes).not.toContain("ventana_insuficiente");
  });

  it("distancia sin mínimo definido (custom) → sin aviso de ventana", () => {
    const w = computePlanWarnings({ ...BASE, distance: "custom", weeks: 4 });
    expect(w.map((x) => x.code)).not.toContain("ventana_insuficiente");
  });

  it("dial de intensidad que cruza el techo Z5+ → dial_fuera_doctrina", () => {
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: true, maxZ5PlusPct: 16.9 });
    expect(w.map((x) => x.code)).toContain("dial_fuera_doctrina");
  });

  it("dial de intensidad DENTRO del techo → sin aviso", () => {
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: true, maxZ5PlusPct: 10 });
    expect(w.map((x) => x.code)).not.toContain("dial_fuera_doctrina");
  });

  it("Z5+ alto SIN dial (doctrina base) → no es dial_fuera_doctrina", () => {
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: false, maxZ5PlusPct: 20 });
    expect(w.map((x) => x.code)).not.toContain("dial_fuera_doctrina");
  });

  it("evento SIN meso de descarga (tier C) → sin_taper_train_through", () => {
    const w = computePlanWarnings({ ...BASE, hasTaperMeso: false });
    expect(w.map((x) => x.code)).toContain("sin_taper_train_through");
  });

  it("evento CON taper → sin aviso de train-through", () => {
    const w = computePlanWarnings({ ...BASE, hasTaperMeso: true });
    expect(w.map((x) => x.code)).not.toContain("sin_taper_train_through");
  });

  it("SIN evento → no evalúa taper (ya avisa sin_evento)", () => {
    const w = computePlanWarnings({ ...BASE, hasEvent: false, distance: null, hasTaperMeso: false });
    expect(w.map((x) => x.code)).not.toContain("sin_taper_train_through");
  });
});

describe("generatedContentWarning (honestidad de contenido generado — Capa 3)", () => {
  it("0 generados → sin aviso", () => {
    expect(generatedContentWarning(0)).toBeNull();
    expect(generatedContentWarning(-3)).toBeNull();
  });

  it("N>0 → aviso contenido_generado con el conteo en el mensaje", () => {
    const w = generatedContentWarning(26);
    expect(w?.code).toBe("contenido_generado");
    expect(w?.message).toContain("26");
    expect(w?.message.toLowerCase()).toContain("provisional");
  });

  it("singular vs plural", () => {
    expect(generatedContentWarning(1)?.message).toContain("1 sesión ");
    expect(generatedContentWarning(2)?.message).toContain("2 sesiones");
  });
});

describe("appendPlanWarning (P2 auditoría: upsert por periodization_id+code, no INSERT plano)", () => {
  it("hace upsert con onConflict periodization_id,code — evita fila duplicada en regeneraciones solapadas (doble clic)", async () => {
    const calls: Array<{ table: string; payload: unknown; opts: unknown }> = [];
    const supabase = {
      from(table: string) {
        return {
          upsert(payload: unknown, opts: unknown) {
            calls.push({ table, payload, opts });
            return Promise.resolve({ error: null });
          },
        };
      },
    };

    const err = await appendPlanWarning(supabase, "periodization-1", {
      code: "contenido_generado",
      message: "3 sesiones generadas",
    });

    expect(err).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].table).toBe("plan_warnings");
    expect(calls[0].payload).toEqual({
      periodization_id: "periodization-1",
      code: "contenido_generado",
      message: "3 sesiones generadas",
    });
    expect(calls[0].opts).toEqual({ onConflict: "periodization_id,code" });
  });

  it("propaga el mensaje de error si el upsert falla (contrato no-fatal: string, no throw)", async () => {
    const supabase = {
      from() {
        return { upsert: () => Promise.resolve({ error: { message: "boom" } }) };
      },
    };

    const err = await appendPlanWarning(supabase, "p1", { code: "x", message: "y" });
    expect(err).toBe("boom");
  });
});
