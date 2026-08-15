import { describe, it, expect } from "vitest";
import { computeTssInverse } from "@/lib/planning/tss-inverse";

describe("computeTssInverse — casos típicos", () => {
  it("CTL 40 → 80 en 20 sem: calcula ramp 2.0 TSS/día/sem, marca seguro", () => {
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 80,
      weeks_total: 20,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(2.0, 5);
    expect(r.is_safe).toBe(true);
    expect(r.warning).toBeUndefined();
    expect(r.tss_diario_promedio).toBe(80);
    expect(r.tss_semanal_promedio).toBeCloseTo(80 * 7 * 1.05, 5);
  });

  it("ramp = 5 TSS/día/sem se considera seguro (≤ 7)", () => {
    const r = computeTssInverse({
      ctl_actual: 30,
      ctl_objetivo: 80,
      weeks_total: 10,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(5.0, 5);
    expect(r.is_safe).toBe(true);
    expect(r.warning).toBeUndefined();
  });

  it("ramp > 8 → warning de overreaching", () => {
    const r = computeTssInverse({
      ctl_actual: 50,
      ctl_objetivo: 100,
      weeks_total: 5,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(10.0, 5);
    expect(r.is_safe).toBe(false);
    expect(r.warning).toBeDefined();
    expect(r.warning).toMatch(/overreaching/i);
  });

  it("ramp = 8 exacto (el tope que el motor se impone) → SEGURO y sin aviso", () => {
    // Este test fijaba antes la BANDA MUDA: afirmaba `is_safe:false` +
    // `warning:undefined` para una rampa de 8, que es exactamente la que
    // `rampCapPerWeek` devuelve para cualquier atleta con CTL >= 26,7. O sea:
    // el cálculo declaraba insegura, sin decir por qué, la salida NORMAL del
    // motor, y el prompt del macro se lo pasaba al LLM como
    // «Es seguro: NO — ramp rate excesivo» sin una línea de explicación.
    // Ahora el umbral de `is_safe` y el del aviso son el MISMO parámetro de
    // doctrina (`RAMPA_TOPE_CTL_SEM`, doctrina-carga.ts).
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 80,
      weeks_total: 5,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(8.0, 5);
    expect(r.is_safe).toBe(true);
    expect(r.warning).toBeUndefined();
  });

  it("por encima del tope → no safe Y con motivo (nunca una sin la otra)", () => {
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 85,
      weeks_total: 5,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(9.0, 5);
    expect(r.is_safe).toBe(false);
    expect(r.warning).toMatch(/overreaching/i);
  });
});

describe("computeTssInverse — edge cases", () => {
  it("ctl_actual == ctl_objetivo → ramp = 0 y is_safe", () => {
    const r = computeTssInverse({
      ctl_actual: 60,
      ctl_objetivo: 60,
      weeks_total: 8,
    });
    expect(r.ramp_rate_diario).toBe(0);
    expect(r.is_safe).toBe(true);
    expect(r.warning).toBeUndefined();
    expect(r.tss_diario_promedio).toBe(60);
  });

  it("weeks_total = 0 → throw", () => {
    expect(() =>
      computeTssInverse({
        ctl_actual: 40,
        ctl_objetivo: 80,
        weeks_total: 0,
      }),
    ).toThrow(/weeks_total/);
  });

  it("weeks_total negativo → throw", () => {
    expect(() =>
      computeTssInverse({
        ctl_actual: 40,
        ctl_objetivo: 80,
        weeks_total: -5,
      }),
    ).toThrow(/weeks_total/);
  });

  it("ctl_actual negativo → throw", () => {
    expect(() =>
      computeTssInverse({
        ctl_actual: -10,
        ctl_objetivo: 50,
        weeks_total: 10,
      }),
    ).toThrow(/ctl_actual/);
  });

  it("ctl_objetivo < ctl_actual → ramp negativo, plan de detraining con warning informativo", () => {
    // Decisión: NO throw. Modela detraining/offseason.
    const r = computeTssInverse({
      ctl_actual: 80,
      ctl_objetivo: 50,
      weeks_total: 15,
    });
    expect(r.ramp_rate_diario).toBeLessThan(0);
    expect(r.ramp_rate_diario).toBeCloseTo(-2.0, 5);
    expect(r.tss_diario_promedio).toBe(50);
    expect(r.is_safe).toBe(true); // |ramp| = 2 ≤ 7
    expect(r.warning).toMatch(/detraining/i);
  });
});

describe("computeTssInverse — amortización", () => {
  it("amortización default (0.5) → +5% buffer sobre TSS semanal base", () => {
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 80,
      weeks_total: 20,
    });
    const tssBase = 80 * 7;
    expect(r.tss_semanal_promedio).toBeCloseTo(tssBase * 1.05, 5);
  });

  it("amortización custom (1.0) → +10% buffer", () => {
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 80,
      weeks_total: 20,
      amortizacion: 1.0,
    });
    const tssBase = 80 * 7;
    expect(r.tss_semanal_promedio).toBeCloseTo(tssBase * 1.1, 5);
  });

  it("amortización 0 → sin buffer", () => {
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 80,
      weeks_total: 20,
      amortizacion: 0,
    });
    expect(r.tss_semanal_promedio).toBeCloseTo(80 * 7, 5);
  });

  it("amortización negativa → throw", () => {
    expect(() =>
      computeTssInverse({
        ctl_actual: 40,
        ctl_objetivo: 80,
        weeks_total: 20,
        amortizacion: -0.1,
      }),
    ).toThrow(/amortizacion/);
  });
});

describe("computeTssInverse — planes realistas", () => {
  it("Plan Ironman típico (32 sem, CTL 40 → 85) → seguro y realista", () => {
    const r = computeTssInverse({
      ctl_actual: 40,
      ctl_objetivo: 85,
      weeks_total: 32,
    });
    // ramp ≈ 1.41 → muy seguro
    expect(r.ramp_rate_diario).toBeCloseTo(45 / 32, 3);
    expect(r.is_safe).toBe(true);
    expect(r.warning).toBeUndefined();
    // TSS semanal en torno a 624 (85*7*1.05)
    expect(r.tss_semanal_promedio).toBeGreaterThan(600);
    expect(r.tss_semanal_promedio).toBeLessThan(650);
  });

  it("Plan Olympic corto (12 sem, CTL 50 → 70) → seguro", () => {
    const r = computeTssInverse({
      ctl_actual: 50,
      ctl_objetivo: 70,
      weeks_total: 12,
    });
    // ramp ≈ 1.67
    expect(r.ramp_rate_diario).toBeCloseTo(20 / 12, 3);
    expect(r.is_safe).toBe(true);
  });

  it("Plan principiante (20 sem, CTL 20 → 50) → seguro con ramp moderado", () => {
    const r = computeTssInverse({
      ctl_actual: 20,
      ctl_objetivo: 50,
      weeks_total: 20,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(1.5, 5);
    expect(r.is_safe).toBe(true);
    expect(r.warning).toBeUndefined();
  });

  it("Plan avanzado demasiado agresivo (10 sem, CTL 50 → 100) → warning", () => {
    const r = computeTssInverse({
      ctl_actual: 50,
      ctl_objetivo: 100,
      weeks_total: 10,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(5.0, 5);
    expect(r.is_safe).toBe(true);
    // ramp = 5 exacto: safe principiante/experimentado, sin warning
    expect(r.warning).toBeUndefined();
  });

  it("Plan avanzado MUY agresivo (5 sem, CTL 50 → 100) → warning overreaching", () => {
    const r = computeTssInverse({
      ctl_actual: 50,
      ctl_objetivo: 100,
      weeks_total: 5,
    });
    expect(r.ramp_rate_diario).toBeCloseTo(10.0, 5);
    expect(r.is_safe).toBe(false);
    expect(r.warning).toMatch(/overreaching|seguro/i);
  });
});
