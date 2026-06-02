import { describe, expect, it } from "vitest";

import {
  analyzeMicrocycle,
  type CoachingSuggestion,
  type MicrocycleAnalysisInput,
  type WeeklyLoad,
  type ZoneTimeBands,
} from "./principles";

/* -------------------------------------------------------------------------- */
/* Builders de prueba                                                         */
/* -------------------------------------------------------------------------- */

function bands(partial: Partial<ZoneTimeBands> = {}): ZoneTimeBands {
  return { low_s: 0, mid_s: 0, high_s: 0, unknown_s: 0, ...partial };
}

function load(partial: Partial<WeeklyLoad> = {}): WeeklyLoad {
  return {
    week_start: "2026-01-05",
    total_volume_m: 0,
    total_duration_s: 0,
    sessions: 0,
    ...partial,
  };
}

function input(
  partial: Partial<MicrocycleAnalysisInput> = {},
): MicrocycleAnalysisInput {
  const current = partial.currentLoad ?? load({ total_duration_s: 36_000 });
  return {
    microcycleId: "mc-1",
    zoneBands: bands(),
    currentLoad: current,
    previousLoad: null,
    recentLoads: [current],
    phaseCode: "base",
    eventType: null,
    weeksToEvent: null,
    ...partial,
  };
}

function byPrinciple(
  suggestions: CoachingSuggestion[],
  principle: CoachingSuggestion["principle"],
): CoachingSuggestion[] {
  return suggestions.filter((s) => s.principle === principle);
}

/* -------------------------------------------------------------------------- */
/* 1. Polarización 80/20                                                      */
/* -------------------------------------------------------------------------- */

describe("polarización 80/20", () => {
  it("60% Z4+ → warn de demasiada intensidad", () => {
    // 60% high, 40% low → por encima del 35% (warn) pero <= 50%... 0.6 > 0.5 → alert
    const out = analyzeMicrocycle(
      input({ zoneBands: bands({ low_s: 4000, high_s: 6000 }) }),
    );
    const pol = byPrinciple(out, "polarization");
    expect(pol).toHaveLength(1);
    expect(pol[0].severity).toBe("alert"); // 60% > 50%
  });

  it("40% Z4+ → warn (entre 35% y 50%)", () => {
    const out = analyzeMicrocycle(
      input({ zoneBands: bands({ low_s: 6000, high_s: 4000 }) }),
    );
    const pol = byPrinciple(out, "polarization");
    expect(pol).toHaveLength(1);
    expect(pol[0].severity).toBe("warn");
  });

  it("distribución polarizada (~20% Z4+) → sin aviso", () => {
    const out = analyzeMicrocycle(
      input({ zoneBands: bands({ low_s: 8000, high_s: 2000 }) }),
    );
    expect(byPrinciple(out, "polarization")).toHaveLength(0);
  });

  it("muy poca alta intensidad fuera de descarga → info", () => {
    const out = analyzeMicrocycle(
      input({
        phaseCode: "base",
        zoneBands: bands({ low_s: 9800, high_s: 200 }), // 2% Z4+
      }),
    );
    const pol = byPrinciple(out, "polarization");
    expect(pol).toHaveLength(1);
    expect(pol[0].severity).toBe("info");
  });

  it("muy poca alta intensidad en fase de descarga → sin aviso", () => {
    const out = analyzeMicrocycle(
      input({
        phaseCode: "descarga",
        zoneBands: bands({ low_s: 9800, high_s: 200 }),
      }),
    );
    expect(byPrinciple(out, "polarization")).toHaveLength(0);
  });

  it("sin tiempo con zona conocida → no juzga polarización", () => {
    const out = analyzeMicrocycle(
      input({ zoneBands: bands({ unknown_s: 10_000 }) }),
    );
    expect(byPrinciple(out, "polarization")).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Sobrecarga progresiva (regla del 10%)                                   */
/* -------------------------------------------------------------------------- */

describe("sobrecarga progresiva", () => {
  it("salto +25% volumen → warn de sobrecarga", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 12_500 }); // +25%
    const out = analyzeMicrocycle(
      input({
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [prev, curr],
      }),
    );
    const ov = byPrinciple(out, "progressive_overload");
    expect(ov).toHaveLength(1);
    // +25% es exactamente el umbral de alert; usamos estrictamente > 25 → warn
    expect(ov[0].severity).toBe("warn");
  });

  it("salto +40% → alert", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 14_000 });
    const out = analyzeMicrocycle(
      input({
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [prev, curr],
      }),
    );
    const ov = byPrinciple(out, "progressive_overload");
    expect(ov).toHaveLength(1);
    expect(ov[0].severity).toBe("alert");
  });

  it("incremento ~8% (dentro de la regla del 10%) → sin aviso", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 10_800 });
    const out = analyzeMicrocycle(
      input({
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [prev, curr],
      }),
    );
    expect(byPrinciple(out, "progressive_overload")).toHaveLength(0);
  });

  it("sin semana previa → no evalúa sobrecarga", () => {
    const out = analyzeMicrocycle(input({ previousLoad: null }));
    expect(byPrinciple(out, "progressive_overload")).toHaveLength(0);
  });

  it("usa volumen en metros cuando no hay duración", () => {
    const prev = load({ total_volume_m: 10_000 });
    const curr = load({ total_volume_m: 13_000 }); // +30% → alert
    const out = analyzeMicrocycle(
      input({
        currentLoad: curr,
        previousLoad: prev,
        recentLoads: [prev, curr],
      }),
    );
    const ov = byPrinciple(out, "progressive_overload");
    expect(ov).toHaveLength(1);
    expect(ov[0].severity).toBe("alert");
  });

  it("en fase de descarga un salto al alza no se avisa", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 14_000 });
    const out = analyzeMicrocycle(
      input({
        phaseCode: "descarga",
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [prev, curr],
      }),
    );
    expect(byPrinciple(out, "progressive_overload")).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Especificidad / SAID                                                    */
/* -------------------------------------------------------------------------- */

describe("especificidad (SAID)", () => {
  it("cerca del evento con poca intensidad → warn", () => {
    const out = analyzeMicrocycle(
      input({
        weeksToEvent: 3,
        eventType: "olimpico",
        zoneBands: bands({ low_s: 9500, high_s: 500 }), // 5% Z4+
      }),
    );
    const sp = byPrinciple(out, "specificity");
    expect(sp).toHaveLength(1);
    expect(sp[0].severity).toBe("warn");
  });

  it("cerca del evento con suficiente intensidad → sin aviso de cercanía", () => {
    const out = analyzeMicrocycle(
      input({
        weeksToEvent: 2,
        zoneBands: bands({ low_s: 7000, high_s: 3000 }), // 30% Z4+
      }),
    );
    expect(byPrinciple(out, "specificity")).toHaveLength(0);
  });

  it("lejos del evento con demasiada intensidad → info de priorizar base", () => {
    const out = analyzeMicrocycle(
      input({
        weeksToEvent: 16,
        zoneBands: bands({ low_s: 5000, high_s: 5000 }), // 50% Z4+
      }),
    );
    const sp = byPrinciple(out, "specificity");
    expect(sp).toHaveLength(1);
    expect(sp[0].severity).toBe("info");
  });

  it("sin fecha de evento → no evalúa especificidad", () => {
    const out = analyzeMicrocycle(
      input({
        weeksToEvent: null,
        zoneBands: bands({ low_s: 5000, high_s: 5000 }),
      }),
    );
    expect(byPrinciple(out, "specificity")).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Recuperación / descarga                                                 */
/* -------------------------------------------------------------------------- */

describe("recuperación / descarga", () => {
  it("5 semanas de carga sostenida sin descarga → info", () => {
    const loads = [
      load({ total_duration_s: 10_000 }),
      load({ total_duration_s: 10_500 }),
      load({ total_duration_s: 11_000 }),
      load({ total_duration_s: 11_200 }),
      load({ total_duration_s: 11_500 }),
    ];
    const out = analyzeMicrocycle(
      input({
        currentLoad: loads[loads.length - 1],
        previousLoad: loads[loads.length - 2],
        recentLoads: loads,
        phaseCode: "base",
      }),
    );
    const rec = byPrinciple(out, "recovery");
    expect(rec).toHaveLength(1);
    expect(rec[0].severity).toBe("info");
  });

  it("una semana de descarga clara (-50%) en la ventana → sin aviso", () => {
    const loads = [
      load({ total_duration_s: 10_000 }),
      load({ total_duration_s: 10_500 }),
      load({ total_duration_s: 5_000 }), // descarga -50% del pico
      load({ total_duration_s: 11_000 }),
    ];
    const out = analyzeMicrocycle(
      input({
        currentLoad: loads[loads.length - 1],
        recentLoads: loads,
        phaseCode: "especifico",
      }),
    );
    expect(byPrinciple(out, "recovery")).toHaveLength(0);
  });

  it("menos de 4 semanas de historial → no evalúa recuperación", () => {
    const loads = [
      load({ total_duration_s: 10_000 }),
      load({ total_duration_s: 11_000 }),
    ];
    const out = analyzeMicrocycle(
      input({ recentLoads: loads, currentLoad: loads[1] }),
    );
    expect(byPrinciple(out, "recovery")).toHaveLength(0);
  });

  it("microciclo en fase de descarga → no se avisa de falta de descarga", () => {
    const loads = [
      load({ total_duration_s: 10_000 }),
      load({ total_duration_s: 10_500 }),
      load({ total_duration_s: 11_000 }),
      load({ total_duration_s: 11_200 }),
    ];
    const out = analyzeMicrocycle(
      input({
        recentLoads: loads,
        currentLoad: loads[loads.length - 1],
        phaseCode: "descarga",
      }),
    );
    expect(byPrinciple(out, "recovery")).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Orquestador                                                                */
/* -------------------------------------------------------------------------- */

describe("analyzeMicrocycle (orquestador)", () => {
  it("ordena por severidad (alert → warn → info)", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 14_000 }); // +40% → alert overload
    const out = analyzeMicrocycle(
      input({
        // 60% Z4+ → alert polarización
        zoneBands: bands({ low_s: 4000, high_s: 6000 }),
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [prev, curr],
        weeksToEvent: 16, // lejos + mucha intensidad → info specificity
      }),
    );
    // Debe haber al menos un alert al inicio y un info al final.
    expect(out.length).toBeGreaterThanOrEqual(2);
    expect(out[0].severity).toBe("alert");
    const severities = out.map((s) => s.severity);
    const firstInfo = severities.indexOf("info");
    const lastAlert = severities.lastIndexOf("alert");
    if (firstInfo !== -1 && lastAlert !== -1) {
      expect(lastAlert).toBeLessThan(firstInfo);
    }
  });

  it("plan bien diseñado → sin sugerencias", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 10_700 }); // +7%
    const out = analyzeMicrocycle(
      input({
        zoneBands: bands({ low_s: 8000, high_s: 2000 }), // 20% Z4+
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [
          load({ total_duration_s: 9_000 }),
          load({ total_duration_s: 4_500 }), // descarga en la ventana
          prev,
          curr,
        ],
        weeksToEvent: 8,
      }),
    );
    expect(out).toHaveLength(0);
  });

  it("ids únicos por sugerencia", () => {
    const prev = load({ total_duration_s: 10_000 });
    const curr = load({ total_duration_s: 14_000 });
    const out = analyzeMicrocycle(
      input({
        zoneBands: bands({ low_s: 4000, high_s: 6000 }),
        previousLoad: prev,
        currentLoad: curr,
        recentLoads: [prev, curr],
      }),
    );
    const ids = out.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
