import { describe, it, expect } from "vitest";
import {
  computeAthleteRiskSignals,
  riskSignalsScore,
  tieneRealSuficiente,
  THRESHOLD_STALE_DAYS,
  type AthleteSignalContext,
  type PlannedSignalInput,
  type RealSignalInput,
} from "./risk-signals";
import { formaPrevista } from "@/lib/actividades/metrics";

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
  /**
   * La forma PREVISTA tal como la entrega el roster: las semanas (domingo) de
   * `formaPrevista` desde un ancla real, con la carga de cada semana en sus
   * 7 días — la misma proyección que la Foto y el mapa.
   */
  function prevista(ctl: number, cargas: number[]): PlannedSignalInput {
    const dia = (n: number) => new Date(Date.UTC(2026, 5, 15 + n)).toISOString().slice(0, 10); // lunes 15-jun
    const porDia = new Map<string, number>();
    cargas.forEach((c, i) => {
      for (let d = 0; d < 7; d += 1) porDia.set(dia(i * 7 + d), c / 7);
    });
    const puntos = formaPrevista({ fecha: dia(-1), ctl, atl: ctl }, porDia, dia(0), dia(cargas.length * 7 - 1));
    return {
      semanas: cargas.map((tss, i) => {
        const p = puntos[i * 7 + 6]!;
        return { ctl: p.ctl, atl: p.atl, tsb: p.tsb, tss };
      }),
    };
  }

  it("cae a previsto cuando no hay ninguna actividad real (real=null) y hay forma prevista del plan", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: prevista(45, [300, 300, 300, 500]),
      }),
    );
    const acwr = signals.find((s) => s.kind === "acwr_out_of_range");
    expect(acwr).toBeDefined();
    expect(acwr?.source).toBe("planned");
    expect(acwr?.detail).toContain("previsto");
  });

  it("cae a previsto cuando el real existe pero tiene muy pocos días de actividad (< 5)", () => {
    const sparseDaily = buildDaily(6, { tss: 0, ctl: 0, atl: 0, tsb: 0 }, {
      40: { tss: 30, ctl: 5, atl: 5, tsb: 0 },
      41: { tss: 30, ctl: 5, atl: 5, tsb: 0 },
    }); // solo 2 días con tss>0 en toda la ventana
    expect(tieneRealSuficiente({ daily: sparseDaily })).toBe(false);
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: { daily: sparseDaily },
        planned: prevista(45, [300, 300, 300, 500]),
      }),
    );
    const acwr = signals.find((s) => s.kind === "acwr_out_of_range");
    expect(acwr?.source).toBe("planned");
  });

  it("prefiere real sobre previsto cuando ambos son viables", () => {
    const daily = buildDaily(6, { tss: 300 / 7, ctl: 45, atl: 45, tsb: 0 });
    expect(tieneRealSuficiente({ daily })).toBe(true);
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: { daily },
        planned: prevista(45, [300, 300, 300, 500]),
      }),
    );
    // Real es "sano" (sin señales); si hubiera preferido el previsto (con el
    // pico de 500) habría un chip de ACWR con source "planned". No debe aparecer.
    expect(signals.find((s) => s.kind === "acwr_out_of_range")).toBeUndefined();
  });

  it("sin forma prevista (sin ancla: `formaDeHoy` → null, el roster no la construye) no fabrica señales", () => {
    // El atleta real llevaba 50 días sin sincronizar y un CTL centinela 0: el
    // roster proyectaba su TSS planeado sobre un cero inventado y le colgaba
    // "TSB muy bajo" + "Rampa alta". La compuerta vive en el ancla
    // (`resolveStartCtl`, dentro de `formaDeHoy`): sin ella no hay `planned`.
    const signals = computeAthleteRiskSignals(baseCtx({ real: null, planned: null }));
    expect(signals.filter((s) => s.source === "planned")).toEqual([]);
    expect(signals.find((s) => s.kind === "tsb_very_negative")).toBeUndefined();
    expect(signals.find((s) => s.kind === "ramp_high")).toBeUndefined();
  });

  it("con un ancla real y un plan de choque, las señales previstas sí se emiten", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: prevista(60, [900, 900, 900, 1200]),
      }),
    );
    expect(signals.filter((s) => s.source === "planned").length).toBeGreaterThan(0);
  });

  it("el TSB del chip es el del DOMINGO de la última semana de la forma (el mismo que pinta la Foto)", () => {
    const planned = prevista(40, [350, 350, 1400]);
    const signals = computeAthleteRiskSignals(baseCtx({ real: null, planned }));
    const tsb = signals.find((s) => s.kind === "tsb_very_negative");
    expect(planned.semanas.at(-1)!.tsb).toBeLessThanOrEqual(-20);
    expect(tsb?.detail).toContain(`TSB ${Math.round(planned.semanas.at(-1)!.tsb)}`);
  });

  it("no fabrica señales cuando la forma prevista tiene menos de 2 semanas", () => {
    const signals = computeAthleteRiskSignals(
      baseCtx({
        real: null,
        planned: prevista(45, [500]),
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

/* -------------------------------------------------------------------------- */
/* Con una lesión en curso                                                     */
/* -------------------------------------------------------------------------- */

describe("computeAthleteRiskSignals — con lesión", () => {
  const sube = (a: number, b: number) =>
    buildDaily(1, { tss: 50, ctl: a, atl: a, tsb: 0 }).concat(buildDaily(1, { tss: 50, ctl: b, atl: b, tsb: 0 }));

  it("la rampa alta nombra la lesión y pesa más", () => {
    const sin = computeAthleteRiskSignals(baseCtx({ real: { daily: sube(40, 60) } }));
    const con = computeAthleteRiskSignals(baseCtx({ real: { daily: sube(40, 60) }, lesion: { zona: "tobillo izquierdo", etapa: "vuelta" } }));
    const r = con.find((s) => s.kind === "ramp_high")!;
    expect(r.label).toBe("Rampa alta · lesión");
    expect(r.detail).toMatch(/^Con lesión: tobillo izquierdo · vuelta\. /);
    expect(riskSignalsScore(con)).toBeGreaterThan(riskSignalsScore(sin));
  });

  it("en aguda o controlada, cualquier subida de CTL es un chip; en vuelta no", () => {
    const daily = sube(40, 42);
    const aguda = computeAthleteRiskSignals(baseCtx({ real: { daily }, lesion: { zona: "gemelo/sóleo izquierdo", etapa: "aguda" } }));
    expect(aguda.find((s) => s.kind === "carga_sube_con_lesion")?.label).toBe("Sube con lesión");
    const vuelta = computeAthleteRiskSignals(baseCtx({ real: { daily }, lesion: { zona: "gemelo/sóleo izquierdo", etapa: "vuelta" } }));
    expect(vuelta.find((s) => s.kind === "carga_sube_con_lesion")).toBeUndefined();
    const baja = computeAthleteRiskSignals(baseCtx({ real: { daily: sube(42, 40) }, lesion: { zona: "x", etapa: "aguda" } }));
    expect(baja.find((s) => s.kind === "carga_sube_con_lesion")).toBeUndefined();
  });
});

describe("computeAthleteRiskSignals — «Dice recuperado» (12-nov)", () => {
  it("su «Me he recuperado» sin contestar es un chip con la zona y el día", () => {
    const s = computeAthleteRiskSignals({ ...baseCtx(), recuperacionPedida: { zona: "Rodilla derecha", desde: "2026-11-10" } });
    const d = s.find((x) => x.kind === "dice_recuperado");
    expect(d?.label).toBe("Dice recuperado");
    expect(d?.detail).toContain("Rodilla derecha");
    expect(d?.source).toBe("n/a");
  });
  it("sin petición, ningún chip", () => {
    expect(computeAthleteRiskSignals(baseCtx()).some((x) => x.kind === "dice_recuperado")).toBe(false);
  });
});
