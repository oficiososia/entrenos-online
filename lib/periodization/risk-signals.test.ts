import { describe, it, expect } from "vitest";
import {
  computeAthleteRiskSignals,
  riskSignalsScore,
  THRESHOLD_STALE_DAYS,
  type AthleteSignalContext,
  type RealSignalInput,
} from "./risk-signals";

/* -------------------------------------------------------------------------- */
/* Fixture helpers                                                            */
/* -------------------------------------------------------------------------- */

const NOW = new Date("2026-07-18T00:00:00.000Z");

/** Builds `weeks` clean weeks (7 days each) of daily points, constant
 * ctl/atl/tss unless overridden for specific days via `overrides` (0-indexed
 * from the START of the whole series). Keeping series length a multiple of 7
 * avoids partial-week bucket artifacts that would contaminate other signals
 * in these isolated unit tests (production always fetches a full, gap-filled
 * window — see `RISK_SIGNALS_WINDOW_DAYS` doc in risk-signals.ts). */
function buildDaily(
  weeks: number,
  base: { tss: number; ctl: number; atl: number; tsb: number },
  overrides: Record<number, Partial<{ tss: number; ctl: number; atl: number; tsb: number }>> = {},
): RealSignalInput["daily"] {
  const totalDays = weeks * 7;
  return Array.from({ length: totalDays }, (_, i) => ({
    ...base,
    ...(overrides[i] ?? {}),
  }));
}

function baseCtx(overrides: Partial<AthleteSignalContext> = {}): AthleteSignalContext {
  return {
    real: null,
    planned: null,
    daysSinceSync: 0,
    latestThresholdUpdateAt: null,
    now: NOW,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* Athlete with no data at all                                                */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — sin datos", () => {
  it("devuelve [] para un atleta sin real, sin planeado, sync reciente y sin umbral registrado", () => {
    const signals = computeAthleteRiskSignals(baseCtx());
    expect(signals).toEqual([]);
  });

  it("devuelve [] para un atleta 'sano' con historial real completo pero sin ninguna métrica fuera de rango", () => {
    const daily = buildDaily(6, { tss: 50, ctl: 45, atl: 45, tsb: 0 });
    const signals = computeAthleteRiskSignals(
      baseCtx({ real: { daily } }),
    );
    expect(signals).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* no_sync                                                                    */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — no_sync", () => {
  it("no dispara con daysSinceSync null (nunca conectó Strava — no es lo mismo que 'se quedó atrás')", () => {
    const signals = computeAthleteRiskSignals(baseCtx({ daysSinceSync: null }));
    expect(signals.find((s) => s.kind === "no_sync")).toBeUndefined();
  });

  it("no dispara en el límite (7 días, inclusive)", () => {
    const signals = computeAthleteRiskSignals(baseCtx({ daysSinceSync: 7 }));
    expect(signals.find((s) => s.kind === "no_sync")).toBeUndefined();
  });

  it("dispara pasado el límite (8 días)", () => {
    const signals = computeAthleteRiskSignals(baseCtx({ daysSinceSync: 8 }));
    const signal = signals.find((s) => s.kind === "no_sync");
    expect(signal).toBeDefined();
    expect(signal?.source).toBe("n/a");
    expect(signal?.detail).toContain("8 días");
  });
});

/* -------------------------------------------------------------------------- */
/* thresholds_stale                                                           */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — thresholds_stale", () => {
  it("no dispara si el atleta nunca midió un umbral manualmente (null)", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({ latestThresholdUpdateAt: null }),
    );
    expect(signals.find((s) => s.kind === "thresholds_stale")).toBeUndefined();
  });

  it(`no dispara en el límite (${THRESHOLD_STALE_DAYS} días, inclusive)`, () => {
    const latest = new Date(NOW.getTime() - THRESHOLD_STALE_DAYS * 86_400_000).toISOString();
    const signals = computeAthleteRiskSignals(
      baseCtx({ latestThresholdUpdateAt: latest }),
    );
    expect(signals.find((s) => s.kind === "thresholds_stale")).toBeUndefined();
  });

  it(`dispara pasado el límite (${THRESHOLD_STALE_DAYS + 1} días)`, () => {
    const latest = new Date(
      NOW.getTime() - (THRESHOLD_STALE_DAYS + 1) * 86_400_000,
    ).toISOString();
    const signals = computeAthleteRiskSignals(
      baseCtx({ latestThresholdUpdateAt: latest }),
    );
    const signal = signals.find((s) => s.kind === "thresholds_stale");
    expect(signal).toBeDefined();
    expect(signal?.source).toBe("n/a");
    expect(signal?.detail).toContain("57 días");
  });
});

/* -------------------------------------------------------------------------- */
/* TSB muy negativo (real)                                                    */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — tsb_very_negative (real)", () => {
  it("dispara cuando el TSB del último punto real es <= -20 (classifyTsb 'fatiga')", () => {
    const daily = buildDaily(2, { tss: 40, ctl: 40, atl: 40, tsb: -2 }, {
      13: { tsb: -25 }, // último día de la serie (2 semanas x 7 = 14 días, índice 13)
    });
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    const signal = signals.find((s) => s.kind === "tsb_very_negative");
    expect(signal).toBeDefined();
    expect(signal?.source).toBe("real");
    expect(signal?.detail).toContain("-25");
  });

  it("no dispara justo por encima del límite (tsb=-19, classifyTsb 'carga')", () => {
    const daily = buildDaily(2, { tss: 40, ctl: 40, atl: 40, tsb: -2 }, {
      13: { tsb: -19 },
    });
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    expect(signals.find((s) => s.kind === "tsb_very_negative")).toBeUndefined();
  });

  it("dispara en el límite inclusive (tsb=-20)", () => {
    const daily = buildDaily(2, { tss: 40, ctl: 40, atl: 40, tsb: -2 }, {
      13: { tsb: -20 },
    });
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    expect(signals.find((s) => s.kind === "tsb_very_negative")).toBeDefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Rampa alta (real)                                                         */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — ramp_high (real)", () => {
  it("dispara cuando el delta de CTL semanal supera el cap D-B", () => {
    // Semana 1 (días 0-6): ctl=40 constante. Semana 2 (días 7-13): ctl=60.
    // delta=20, cap=min(0.30*40, 8)=8 → excede.
    const daily = buildDaily(1, { tss: 50, ctl: 40, atl: 40, tsb: 0 }).concat(
      buildDaily(1, { tss: 50, ctl: 60, atl: 60, tsb: 0 }),
    );
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    const signal = signals.find((s) => s.kind === "ramp_high");
    expect(signal).toBeDefined();
    expect(signal?.source).toBe("real");
    expect(signal?.detail).toContain("cap 8");
  });

  it("no dispara cuando el delta de CTL está dentro del cap", () => {
    const daily = buildDaily(1, { tss: 50, ctl: 40, atl: 40, tsb: 0 }).concat(
      buildDaily(1, { tss: 50, ctl: 42, atl: 42, tsb: 0 }),
    );
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    expect(signals.find((s) => s.kind === "ramp_high")).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* ACWR fuera de banda (real) — guardarraíl blando                           */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — acwr_out_of_range (real)", () => {
  it("dispara cuando el ACWR agudo:crónico supera 1.3, con lenguaje de guardarraíl blando", () => {
    // 5 semanas crónicas de 300 TSS, última semana (aguda) 500 → acwr=1.667.
    const chronicWeeks = buildDaily(5, { tss: 300 / 7, ctl: 45, atl: 45, tsb: 0 });
    const acuteWeek = buildDaily(1, { tss: 500 / 7, ctl: 46, atl: 46, tsb: 0 });
    const daily = chronicWeeks.concat(acuteWeek);
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    const signal = signals.find((s) => s.kind === "acwr_out_of_range");
    expect(signal).toBeDefined();
    expect(signal?.source).toBe("real");
    expect(signal?.detail.toLowerCase()).toContain("correlacional");
    expect(signal?.detail.toLowerCase()).not.toContain("riesgo de lesión");
  });

  it("no dispara dentro de la banda 0.8-1.3", () => {
    const daily = buildDaily(6, { tss: 300 / 7, ctl: 45, atl: 45, tsb: 0 });
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    expect(signals.find((s) => s.kind === "acwr_out_of_range")).toBeUndefined();
  });

  it("NO trata el ACWR bajo (<0.8) como señal de aviso (coherente con computeAcwrSeries: gris = neutro, no alarma)", () => {
    const chronicWeeks = buildDaily(5, { tss: 300 / 7, ctl: 45, atl: 45, tsb: 0 });
    const acuteWeek = buildDaily(1, { tss: 50 / 7, ctl: 44, atl: 44, tsb: 0 });
    const daily = chronicWeeks.concat(acuteWeek);
    const signals = computeAthleteRiskSignals(baseCtx({ real: { daily } }));
    expect(signals.find((s) => s.kind === "acwr_out_of_range")).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Real insuficiente → fallback a planeado (GOTCHA real-vs-planeado)         */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — real-vs-planeado", () => {
  it("cae a planeado cuando no hay ninguna actividad real (real=null) y hay target_tss + current_ctl suficientes", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: { weeklyTargetTss: [300, 300, 300, 500], currentCtl: 45 },
      }),
    );
    const acwr = signals.find((s) => s.kind === "acwr_out_of_range");
    expect(acwr).toBeDefined();
    expect(acwr?.source).toBe("planned");
    expect(acwr?.detail).toContain("planeado");
  });

  it("cae a planeado cuando el real existe pero tiene muy pocos días de actividad (< 5)", () => {
    const sparseDaily = buildDaily(6, { tss: 0, ctl: 0, atl: 0, tsb: 0 }, {
      40: { tss: 30, ctl: 5, atl: 5, tsb: 0 },
      41: { tss: 30, ctl: 5, atl: 5, tsb: 0 },
    }); // solo 2 días con tss>0 en toda la ventana
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: { daily: sparseDaily },
        planned: { weeklyTargetTss: [300, 300, 300, 500], currentCtl: 45 },
      }),
    );
    const acwr = signals.find((s) => s.kind === "acwr_out_of_range");
    expect(acwr?.source).toBe("planned");
  });

  it("prefiere real sobre planeado cuando ambos son viables", () => {
    const daily = buildDaily(6, { tss: 300 / 7, ctl: 45, atl: 45, tsb: 0 });
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: { daily },
        planned: { weeklyTargetTss: [300, 300, 300, 500], currentCtl: 45 },
      }),
    );
    // Real es "sano" (sin señales); si hubiera preferido planeado (con el pico
    // de 500) habría un chip de ACWR con source "planned". No debe aparecer.
    expect(signals.find((s) => s.kind === "acwr_out_of_range")).toBeUndefined();
  });

  it("no fabrica señales cuando el planeado no tiene current_ctl (sin ancla, aunque haya semanas suficientes)", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: { weeklyTargetTss: [300, 300, 300, 500], currentCtl: null },
      }),
    );
    expect(signals.filter((s) => s.source === "planned")).toEqual([]);
  });

  it("no fabrica señales cuando el planeado tiene current_ctl = 0 (centinela de 'sin dato', no un CTL real)", () => {
    // Mismo fallo que en la Foto, aquí disfrazado de chip de riesgo: el atleta
    // real llevaba 50 días sin sincronizar y tenía current_ctl=0, así que el
    // roster proyectaba su TSS planeado sobre un cero inventado y le colgaba
    // "TSB muy bajo" + "Rampa alta". Sin ancla no se afirma nada.
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: { weeklyTargetTss: [900, 900, 900, 1200], currentCtl: 0 },
      }),
    );
    expect(signals.filter((s) => s.source === "planned")).toEqual([]);
    expect(signals.find((s) => s.kind === "tsb_very_negative")).toBeUndefined();
    expect(signals.find((s) => s.kind === "ramp_high")).toBeUndefined();
  });

  it("con el MISMO plan pero un CTL de partida real, las señales planeadas sí se emiten", () => {
    // Control del test anterior: la guarda no apaga el camino planeado entero,
    // solo el caso sin ancla.
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: { weeklyTargetTss: [900, 900, 900, 1200], currentCtl: 60 },
      }),
    );
    expect(signals.filter((s) => s.source === "planned").length).toBeGreaterThan(0);
  });

  it("no fabrica señales cuando el planeado tiene menos de 2 semanas no nulas", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: { weeklyTargetTss: [null, null, 500], currentCtl: 45 },
      }),
    );
    expect(signals.filter((s) => s.source === "planned")).toEqual([]);
  });

  it("no fabrica ningún chip de TSB/rampa/ACWR cuando ni real ni planeado son viables", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({ real: null, planned: null, daysSinceSync: 8 }),
    );
    expect(signals.filter((s) => s.source === "real" || s.source === "planned")).toEqual([]);
    // no_sync sigue disparando de forma independiente.
    expect(signals.find((s) => s.kind === "no_sync")).toBeDefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Orden de prioridad y truncado                                             */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — orden de prioridad", () => {
  it("ordena tsb > rampa > acwr > umbral > sin-sync cuando disparan varias a la vez", () => {
    // 5 semanas "crónicas" estables (misma ctl/tss) + 1 semana aguda final que
    // dispara las 3 a la vez: salto de CTL > cap (rampa), pico de TSS > banda
    // ACWR, y TSB muy negativo. La rampa compara la ÚLTIMA semana contra la
    // PENÚLTIMA (computeRampSeries), así que el salto de ctl debe estar en el
    // límite semana[4]→semana[5], no antes.
    const chronicWeeks = buildDaily(5, { tss: 300 / 7, ctl: 40, atl: 40, tsb: 0 });
    const acuteWeek = buildDaily(1, { tss: 600 / 7, ctl: 70, atl: 100, tsb: -30 });
    const daily = chronicWeeks.concat(acuteWeek);

    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: { daily },
        daysSinceSync: 10,
        latestThresholdUpdateAt: new Date(
          NOW.getTime() - (THRESHOLD_STALE_DAYS + 5) * 86_400_000,
        ).toISOString(),
      }),
    );

    expect(signals.map((s) => s.kind)).toEqual([
      "tsb_very_negative",
      "ramp_high",
      "acwr_out_of_range",
      "thresholds_stale",
      "no_sync",
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* riskSignalsScore                                                           */
/* -------------------------------------------------------------------------- */

describe("riskSignalsScore", () => {
  it("devuelve 0 para []", () => {
    expect(riskSignalsScore([])).toBe(0);
  });

  it("pesa más una señal grave (tsb) que dos leves (stale + no_sync)", () => {
    const severe = riskSignalsScore([
      { kind: "tsb_very_negative", label: "", detail: "", source: "real", priority: 1 },
    ]);
    const mild = riskSignalsScore([
      { kind: "thresholds_stale", label: "", detail: "", source: "n/a", priority: 4 },
      { kind: "no_sync", label: "", detail: "", source: "n/a", priority: 5 },
    ]);
    expect(severe).toBeGreaterThan(mild);
  });

  it("suma los pesos de todas las señales presentes", () => {
    const score = riskSignalsScore([
      { kind: "tsb_very_negative", label: "", detail: "", source: "real", priority: 1 },
      { kind: "ramp_high", label: "", detail: "", source: "real", priority: 2 },
    ]);
    expect(score).toBe(4 + 3);
  });
});
