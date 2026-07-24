import { describe, it, expect } from "vitest";
import {
  projectWeeklyPmc,
  classifyTsb,
  computeRampSeries,
  estimateLongSessionHours,
  computeAcwrSeries,
  resolveStartCtl,
  LONG_SESSION_SHARE_DEFAULT,
} from "./coach-metrics";

describe("resolveStartCtl (CTL desconocido ≠ CTL cero)", () => {
  it("un CTL positivo es un ancla conocida", () => {
    expect(resolveStartCtl(55)).toEqual({ known: true, ctl: 55 });
    expect(resolveStartCtl(0.5)).toEqual({ known: true, ctl: 0.5 });
  });

  it("null / undefined = sin dato (la columna nace NULL)", () => {
    expect(resolveStartCtl(null)).toEqual({ known: false, reason: "sin_dato" });
    expect(resolveStartCtl(undefined)).toEqual({ known: false, reason: "sin_dato" });
  });

  it("NaN / Infinity = sin dato (nunca se propaga a la proyección)", () => {
    expect(resolveStartCtl(Number.NaN).known).toBe(false);
    expect(resolveStartCtl(Number.POSITIVE_INFINITY).known).toBe(false);
  });

  it("0 (y negativos) = centinela de 'no hay dato', NO un CTL medido", () => {
    // `resolveAthleteCtl` devuelve 0 en todos sus fallbacks y los pipelines
    // persisten `?? 0`: un atleta en activo no tiene CTL 0 (es una EWMA de 42
    // días que decae hacia 0 sin llegar). Tratarlo como cero literal era la
    // causa de los TSB de −167 y las rampas de +38 del plan real.
    expect(resolveStartCtl(0)).toEqual({ known: false, reason: "cero_centinela" });
    expect(resolveStartCtl(-3)).toEqual({ known: false, reason: "cero_centinela" });
  });

  it("proyectar desde el centinela 0 daría números imposibles (por eso se veta)", () => {
    // Reproduce el daño que evita la guarda con el orden de magnitud del plan
    // real (≈2.000 de carga semanal — la Foto usa ECO si existe, no TSS —
    // sobre CTL=0 durante 5 semanas).
    const weeks = Array.from({ length: 5 }, () => ({ weeklyLoad: 2000 }));
    const pmcDesdeCero = projectWeeklyPmc(0, null, weeks);
    const peor = Math.min(...pmcDesdeCero.map((p) => p.tsb));
    expect(peor).toBeLessThan(-100); // −30 ya se considera sobrecarga severa
    const rampas = computeRampSeries(pmcDesdeCero, "triathlon");
    // Lo normal es +3..+8 CTL/semana; el plan real mostraba +37,9.
    expect(Math.max(...rampas.map((r) => r.deltaCtl ?? 0))).toBeGreaterThan(30);
  });
});

describe("projectWeeklyPmc", () => {
  it("returns empty array for empty input", () => {
    expect(projectWeeklyPmc(50, 50, [])).toEqual([]);
  });

  it("converges CTL toward a constant weekly load over many weeks", () => {
    const weeks = Array.from({ length: 60 }, () => ({ weeklyLoad: 700 })); // 100 TSS/day
    const pmc = projectWeeklyPmc(50, 50, weeks);
    const last = pmc[pmc.length - 1]!;
    // CTL should converge close to the steady-state daily load (100).
    expect(last.ctl).toBeGreaterThan(90);
    expect(last.ctl).toBeLessThan(101);
    // ATL reacts faster and should also converge near 100.
    expect(last.atl).toBeGreaterThan(95);
  });

  it("produces a negative TSB (fatigue) during a sustained heavy load block", () => {
    const weeks = Array.from({ length: 4 }, () => ({ weeklyLoad: 700 }));
    const pmc = projectWeeklyPmc(40, 40, weeks);
    // Ramping load hard from a low base should push TSB negative (ATL rises faster than CTL).
    expect(pmc[pmc.length - 1]!.tsb).toBeLessThan(0);
  });

  it("produces a rising (less negative / positive) TSB during a taper (load drop)", () => {
    const build = Array.from({ length: 6 }, () => ({ weeklyLoad: 700 }));
    const taper = [{ weeklyLoad: 200 }, { weeklyLoad: 150 }];
    const pmc = projectWeeklyPmc(40, 40, [...build, ...taper]);
    const beforeTaper = pmc[5]!.tsb;
    const afterTaper = pmc[pmc.length - 1]!.tsb;
    expect(afterTaper).toBeGreaterThan(beforeTaper);
  });

  it("falls back startAtl = startCtl when startAtl is null (neutral TSB=0 seed)", () => {
    const pmc = projectWeeklyPmc(50, null, [{ weeklyLoad: 350 }]);
    // With startAtl == startCtl the very first week should not start from an
    // artificial fatigue/freshness bias: just verify it doesn't throw and
    // produces a finite number.
    expect(Number.isFinite(pmc[0]!.tsb)).toBe(true);
  });

  it("treats null weeklyLoad as 0 (rest week) without throwing", () => {
    const pmc = projectWeeklyPmc(50, 50, [{ weeklyLoad: null }]);
    expect(pmc).toHaveLength(1);
    expect(Number.isFinite(pmc[0]!.ctl)).toBe(true);
  });
});

describe("classifyTsb", () => {
  it("classifies deep negative as fatiga", () => {
    expect(classifyTsb(-25)).toBe("fatiga");
  });
  it("classifies moderate negative as carga", () => {
    expect(classifyTsb(-10)).toBe("carga");
  });
  it("classifies near zero as neutro", () => {
    expect(classifyTsb(0)).toBe("neutro");
  });
  it("classifies high positive as forma", () => {
    expect(classifyTsb(15)).toBe("forma");
  });
  it("boundary -20 is fatiga (inclusive)", () => {
    expect(classifyTsb(-20)).toBe("fatiga");
  });
  it("boundary 10 is forma (inclusive upper via neutro<10)", () => {
    expect(classifyTsb(10)).toBe("forma");
  });
});

describe("computeRampSeries", () => {
  it("first week has null deltaCtl", () => {
    const pmc = projectWeeklyPmc(50, 50, [{ weeklyLoad: 500 }, { weeklyLoad: 500 }]);
    const ramp = computeRampSeries(pmc);
    expect(ramp[0]!.deltaCtl).toBeNull();
    expect(ramp[1]!.deltaCtl).not.toBeNull();
  });

  it("flags exceedsCap when delta CTL blows past the D-B hybrid cap", () => {
    // Extreme jump in load to force a ramp far beyond min(0.30*CTL, 8).
    const pmc = projectWeeklyPmc(20, 20, [{ weeklyLoad: 3000 }, { weeklyLoad: 3000 }]);
    const ramp = computeRampSeries(pmc);
    expect(ramp[1]!.exceedsCap).toBe(true);
  });

  it("does not flag a gentle ramp within the cap", () => {
    const pmc = projectWeeklyPmc(50, 50, [{ weeklyLoad: 490 }, { weeklyLoad: 500 }]);
    const ramp = computeRampSeries(pmc);
    expect(ramp[1]!.exceedsCap).toBe(false);
  });

  it("uses the running sub-cap (5) when discipline=running", () => {
    // Force a delta that would pass the default cap (8) but fail the running sub-cap (5).
    const pmc = projectWeeklyPmc(30, 30, [{ weeklyLoad: 1200 }, { weeklyLoad: 1200 }]);
    const rampDefault = computeRampSeries(pmc, "triathlon");
    const rampRunning = computeRampSeries(pmc, "running");
    // Running cap (5) <= default cap (min(0.3*30=9,8)=8), so running is at least as strict.
    expect(rampRunning[1]!.capCtl).toBeLessThanOrEqual(rampDefault[1]!.capCtl);
  });
});

describe("estimateLongSessionHours", () => {
  it("returns null for null/undefined/zero/negative input", () => {
    expect(estimateLongSessionHours(null)).toBeNull();
    expect(estimateLongSessionHours(undefined)).toBeNull();
    expect(estimateLongSessionHours(0)).toBeNull();
    expect(estimateLongSessionHours(-1)).toBeNull();
  });

  it("applies the default 30% share", () => {
    expect(estimateLongSessionHours(10)).toBeCloseTo(10 * LONG_SESSION_SHARE_DEFAULT, 5);
  });

  it("accepts a custom share within the documented 25-35% range", () => {
    expect(estimateLongSessionHours(10, 0.25)).toBeCloseTo(2.5, 5);
    expect(estimateLongSessionHours(10, 0.35)).toBeCloseTo(3.5, 5);
  });
});

describe("computeAcwrSeries", () => {
  it("marks the first weeks (no chronic history) as gris with null acwr", () => {
    const series = computeAcwrSeries([500]);
    expect(series[0]).toEqual({ acwr: null, status: "gris" });
  });

  it("computes a green ACWR when acute load matches chronic average", () => {
    const loads = [500, 500, 500, 500, 500];
    const series = computeAcwrSeries(loads);
    // Week index 4 has 4 prior weeks averaging 500, acute 500 -> ACWR 1.0.
    expect(series[4]!.acwr).toBeCloseTo(1.0, 5);
    expect(series[4]!.status).toBe("verde");
  });

  it("flags ambar when acute load spikes over the chronic average (>1.3)", () => {
    const loads = [400, 400, 400, 400, 700];
    const series = computeAcwrSeries(loads);
    expect(series[4]!.acwr).toBeCloseTo(1.75, 2);
    expect(series[4]!.status).toBe("ambar");
  });

  it("flags gris when acute load is far below chronic average (<0.8)", () => {
    const loads = [500, 500, 500, 500, 100];
    const series = computeAcwrSeries(loads);
    expect(series[4]!.status).toBe("gris");
  });

  it("only averages up to the last 4 prior weeks (chronic window)", () => {
    const loads = [1000, 100, 100, 100, 100, 500];
    const series = computeAcwrSeries(loads);
    // Week index 5: prior 4 weeks are indices 1-4 (100,100,100,100): the very
    // first 1000 week should be OUTSIDE the chronic window.
    expect(series[5]!.acwr).toBeCloseTo(5.0, 5);
  });

  it("returns null/gris for a null or zero current week", () => {
    const series = computeAcwrSeries([500, 500, 500, 500, null]);
    expect(series[4]).toEqual({ acwr: null, status: "gris" });
  });
});
