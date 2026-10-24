import { describe, it, expect } from "vitest";
import {
  classifyTsb,
  computeRampSeries,
  estimateLongSessionHours,
  computeAcwrSeries,
  resolveStartCtl,
  LONG_SESSION_SHARE_DEFAULT,
} from "./coach-metrics";
import { MIN_DIAS_CON_CARGA_PARA_VEREDICTO } from "@/lib/planning/pmc";
import { formaPrevista } from "@/lib/actividades/metrics";

/**
 * La forma prevista leída en semanas (el domingo de cada una), con la carga de
 * cada semana repartida en sus 7 días y el ancla la víspera del primer lunes:
 * lo que estas pruebas de rampa y frescura necesitan de la ÚNICA proyección
 * (`formaPrevista`, lib/actividades/metrics.ts).
 */
function proyectarSemanas(
  ctl: number,
  atl: number | null,
  semanas: Array<{ weeklyLoad: number | null }>,
): Array<{ ctl: number; atl: number; tsb: number }> {
  const dia = (n: number) => new Date(Date.UTC(2026, 0, 5 + n)).toISOString().slice(0, 10); // lunes 5-ene
  const carga = new Map<string, number>();
  semanas.forEach((w, i) => {
    for (let d = 0; d < 7; d += 1) carga.set(dia(i * 7 + d), (w.weeklyLoad ?? 0) / 7);
  });
  if (semanas.length === 0) return [];
  const puntos = formaPrevista({ fecha: dia(-1), ctl, atl: atl ?? ctl }, carga, dia(0), dia(semanas.length * 7 - 1));
  return semanas.map((_, i) => puntos[i * 7 + 6]!);
}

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

  /**
   * EL HILO QUE ABRÍA LA COMPUERTA ENTERA (2026-09-21).
   *
   * Medido pulsando producción: el aviso `ctl_desconocido` manda al coach a
   * corregir el TSS de una sesión; corrigiendo UNA (TSS 52) de un atleta sin
   * historial, `recomputePmc` persistía `current_ctl = 0,254174` y la Foto
   * pasaba de 24 semanas de «·» a publicar TSB de −81,6 y rampas de +27,7.
   * O sea: seguir el itinerario del aviso producía exactamente los números
   * que el aviso dice estar evitando — y encima apagaba el aviso.
   */
  describe("un CTL sin respaldo NO es un ancla", () => {
    it("el hilo de una sola sesión no ancla nada (era known: true)", () => {
      expect(resolveStartCtl(0.254174, { diasConCarga: 1 })).toEqual({
        known: false,
        reason: "respaldo_insuficiente",
      });
    });

    it("y el daño que evita es del mismo orden que el del cero", () => {
      // La compuerta no es cosmética: proyectar el plan real (≈2.000 de carga
      // semanal) sobre ese hilo da lo mismo que proyectarlo sobre cero.
      const weeks = Array.from({ length: 5 }, () => ({ weeklyLoad: 2000 }));
      const desdeElHilo = proyectarSemanas(0.254174, null, weeks);
      expect(Math.min(...desdeElHilo.map((p) => p.tsb))).toBeLessThan(-80);
      const rampas = computeRampSeries(desdeElHilo, "triathlon")
        .map((r) => r.deltaCtl)
        .filter((d): d is number => d != null);
      expect(Math.max(...rampas)).toBeGreaterThan(25);
    });

    it("el atleta REAL sí ancla: 15,79 con 33 días de carga de 91", () => {
      // Medido en la base el 2026-09-21. El criterio tiene que dejar pasar
      // esto o no sirve: una compuerta que cierra siempre no es una compuerta.
      expect(resolveStartCtl(15.7858, { diasConCarga: 33 })).toEqual({
        known: true,
        ctl: 15.7858,
      });
    });

    it("el umbral es el MISMO que el del veredicto de frescura, no otro", () => {
      const justo = MIN_DIAS_CON_CARGA_PARA_VEREDICTO;
      expect(resolveStartCtl(20, { diasConCarga: justo }).known).toBe(true);
      expect(resolveStartCtl(20, { diasConCarga: justo - 1 })).toEqual({
        known: false,
        reason: "respaldo_insuficiente",
      });
    });

    it("sin respaldo consultado manda la invariante de la columna (no se inventa)", () => {
      // `undefined`/`null` = el caller no pudo mirar la serie. No se cierra la
      // compuerta por las bravas: quien escribe la columna ya aplicó este
      // mismo criterio (`recomputePmc` paso 7 y `resolveAthleteCtl`).
      expect(resolveStartCtl(0.254174)).toEqual({ known: true, ctl: 0.254174 });
      expect(resolveStartCtl(0.254174, null)).toEqual({
        known: true,
        ctl: 0.254174,
      });
    });

    it("un respaldo con basura tampoco abre la compuerta", () => {
      expect(resolveStartCtl(20, { diasConCarga: Number.NaN }).known).toBe(false);
    });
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
    const pmcDesdeCero = proyectarSemanas(0, null, weeks);
    const peor = Math.min(...pmcDesdeCero.map((p) => p.tsb));
    expect(peor).toBeLessThan(-100); // −30 ya se considera sobrecarga severa
    const rampas = computeRampSeries(pmcDesdeCero, "triathlon");
    // Lo normal es +3..+8 CTL/semana; el plan real mostraba +37,9.
    expect(Math.max(...rampas.map((r) => r.deltaCtl ?? 0))).toBeGreaterThan(30);
  });
});

describe("la forma prevista en semanas (formaPrevista, muestreada en domingo)", () => {
  it("returns empty array for empty input", () => {
    expect(proyectarSemanas(50, 50, [])).toEqual([]);
  });

  it("converges CTL toward a constant weekly load over many weeks", () => {
    const weeks = Array.from({ length: 60 }, () => ({ weeklyLoad: 700 })); // 100 TSS/day
    const pmc = proyectarSemanas(50, 50, weeks);
    const last = pmc[pmc.length - 1]!;
    // CTL should converge close to the steady-state daily load (100).
    expect(last.ctl).toBeGreaterThan(90);
    expect(last.ctl).toBeLessThan(101);
    // ATL reacts faster and should also converge near 100.
    expect(last.atl).toBeGreaterThan(95);
  });

  it("produces a negative TSB (fatigue) during a sustained heavy load block", () => {
    const weeks = Array.from({ length: 4 }, () => ({ weeklyLoad: 700 }));
    const pmc = proyectarSemanas(40, 40, weeks);
    // Ramping load hard from a low base should push TSB negative (ATL rises faster than CTL).
    expect(pmc[pmc.length - 1]!.tsb).toBeLessThan(0);
  });

  it("produces a rising (less negative / positive) TSB during a taper (load drop)", () => {
    const build = Array.from({ length: 6 }, () => ({ weeklyLoad: 700 }));
    const taper = [{ weeklyLoad: 200 }, { weeklyLoad: 150 }];
    const pmc = proyectarSemanas(40, 40, [...build, ...taper]);
    const beforeTaper = pmc[5]!.tsb;
    const afterTaper = pmc[pmc.length - 1]!.tsb;
    expect(afterTaper).toBeGreaterThan(beforeTaper);
  });

  it("falls back startAtl = startCtl when startAtl is null (neutral TSB=0 seed)", () => {
    const pmc = proyectarSemanas(50, null, [{ weeklyLoad: 350 }]);
    // With startAtl == startCtl the very first week should not start from an
    // artificial fatigue/freshness bias: just verify it doesn't throw and
    // produces a finite number.
    expect(Number.isFinite(pmc[0]!.tsb)).toBe(true);
  });

  it("treats null weeklyLoad as 0 (rest week) without throwing", () => {
    const pmc = proyectarSemanas(50, 50, [{ weeklyLoad: null }]);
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
    const pmc = proyectarSemanas(50, 50, [{ weeklyLoad: 500 }, { weeklyLoad: 500 }]);
    const ramp = computeRampSeries(pmc);
    expect(ramp[0]!.deltaCtl).toBeNull();
    expect(ramp[1]!.deltaCtl).not.toBeNull();
  });

  it("flags exceedsCap when delta CTL blows past the D-B hybrid cap", () => {
    // Extreme jump in load to force a ramp far beyond min(0.30*CTL, 8).
    const pmc = proyectarSemanas(20, 20, [{ weeklyLoad: 3000 }, { weeklyLoad: 3000 }]);
    const ramp = computeRampSeries(pmc);
    expect(ramp[1]!.exceedsCap).toBe(true);
  });

  it("does not flag a gentle ramp within the cap", () => {
    const pmc = proyectarSemanas(50, 50, [{ weeklyLoad: 490 }, { weeklyLoad: 500 }]);
    const ramp = computeRampSeries(pmc);
    expect(ramp[1]!.exceedsCap).toBe(false);
  });

  it("uses the running sub-cap (5) when discipline=running", () => {
    // Force a delta that would pass the default cap (8) but fail the running sub-cap (5).
    const pmc = proyectarSemanas(30, 30, [{ weeklyLoad: 1200 }, { weeklyLoad: 1200 }]);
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
