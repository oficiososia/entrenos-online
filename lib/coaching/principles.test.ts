import { describe, expect, it } from "vitest";

import {
  analyzeMicrocycle,
  analyzeSessionSpikes,
  sortSuggestionsBySeverity,
  type CoachingSuggestion,
  type MicrocycleAnalysisInput,
  type PlannedSessionLoad,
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

function sessionLoad(
  partial: Partial<PlannedSessionLoad> = {},
): PlannedSessionLoad {
  return {
    assignmentId: "a-1",
    microcycleId: "mc-1",
    date: "2026-01-01",
    disciplineCode: "carrera",
    load: 3600,
    ...partial,
  };
}

/**
 * Historial de referencia SUFICIENTE para `analyzeSessionSpikes` (>= 3 sesiones
 * de la misma disciplina cubriendo >= 14 días). Todas con la MISMA carga, para
 * que ninguna sea pico de otra y el máximo de referencia sea exactamente `load`:
 * así los ratios que verifican los tests de umbral son los del `load` declarado
 * y no dependen de la forma del historial.
 */
function priorHistory(
  dates: string[],
  partial: Partial<PlannedSessionLoad> = {},
): PlannedSessionLoad[] {
  return dates.map((date, i) =>
    sessionLoad({ assignmentId: `a-prior-${i}`, date, ...partial }),
  );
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

/* -------------------------------------------------------------------------- */
/* 5. Pico de sesión individual (analyzeSessionSpikes)                        */
/* -------------------------------------------------------------------------- */

describe("pico de sesión individual (analyzeSessionSpikes, señal pico_sesion_individual)", () => {
  it("supera el umbral (+30%) frente al máximo previo de la misma disciplina → warn", () => {
    const prior = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      disciplineCode: "carrera",
      load: 3000,
    });
    // +50% sobre el máximo previo, 14 días después de la referencia más antigua
    // (dentro de la ventana de 30d y con recorrido suficiente).
    const spike = sessionLoad({
      assignmentId: "a-spike",
      date: "2026-01-15",
      disciplineCode: "carrera",
      load: 4500,
    });

    const out = analyzeSessionSpikes([...prior, spike]);

    expect(out).toHaveLength(1);
    expect(out[0].microcycleId).toBe(spike.microcycleId);
    expect(out[0].suggestion.principle).toBe("session_spike");
    expect(out[0].suggestion.severity).toBe("warn");
    expect(out[0].suggestion.id).toContain("a-spike");
    expect(out[0].suggestion.detail.toLowerCase()).toContain("carrera");
    expect(out[0].suggestion.source.toLowerCase()).toContain("frandsen");
  });

  it("no supera el umbral (dentro de +30%) → sin aviso", () => {
    const prior = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: 3000,
    });
    // +20%: por debajo del +30%.
    const curr = sessionLoad({
      assignmentId: "a-2",
      date: "2026-01-16",
      load: 3600,
    });

    expect(analyzeSessionSpikes([...prior, curr])).toHaveLength(0);
  });

  it("justo por debajo del umbral (+29%) → sin aviso (umbral estricto: > 30%, no >=)", () => {
    const prior = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: 1000,
    });
    const curr = sessionLoad({
      assignmentId: "a-2",
      date: "2026-01-16",
      load: 1290, // +29%
    });

    expect(analyzeSessionSpikes([...prior, curr])).toHaveLength(0);
  });

  it("justo por encima del umbral (+31%) → aviso", () => {
    const prior = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: 1000,
    });
    const curr = sessionLoad({
      assignmentId: "a-2",
      date: "2026-01-16",
      load: 1310, // +31%
    });

    expect(analyzeSessionSpikes([...prior, curr])).toHaveLength(1);
  });

  it("borde de la ventana: prior EXACTAMENTE 30 días antes cuenta (inclusive)", () => {
    // La sesión del borde (-30d) es la MÁS EXIGENTE del historial: si el motor
    // la excluyera, el máximo de referencia caería de 3000 a 1000 y el exceso
    // saltaría de +67% a +400%. El porcentaje del título discrimina.
    const boundary = sessionLoad({
      assignmentId: "a-prior-30d",
      date: "2026-01-01",
      load: 3000,
    });
    const rest = priorHistory(["2026-01-10", "2026-01-20"], { load: 1000 });
    // 2026-01-31 está exactamente 30 días después de 2026-01-01.
    const curr = sessionLoad({
      assignmentId: "a-30d",
      date: "2026-01-31",
      load: 5000, // +66.7% sobre 3000
    });

    const out = analyzeSessionSpikes([boundary, ...rest, curr]);
    expect(out).toHaveLength(1);
    expect(out[0].suggestion.id).toContain("a-30d");
    expect(out[0].suggestion.title).toContain("+67%");
  });

  it("borde de la ventana: prior 31 días antes NO cuenta (fuera de ventana → sin histórico → sin aviso)", () => {
    // Historial SUFICIENTE en número y recorrido… pero entero fuera de la
    // ventana de 30 días respecto a la sesión evaluada.
    const prior = priorHistory(["2025-12-25", "2025-12-29", "2026-01-01"], {
      load: 3000,
    });
    // 2026-02-01 está 31 días después de 2026-01-01 (fuera de la ventana de 30d).
    const curr = sessionLoad({
      assignmentId: "a-31d",
      date: "2026-02-01",
      load: 10_000, // exceso enorme, pero sin referencia válida en ventana
    });

    expect(analyzeSessionSpikes([...prior, curr])).toHaveLength(0);
  });

  it("sin histórico de 30d (primera sesión de la disciplina en el plan) → NO avisa (decisión documentada: sin corte absoluto universal)", () => {
    const first = sessionLoad({ date: "2026-03-01", load: 50_000 });
    expect(analyzeSessionSpikes([first])).toHaveLength(0);
  });

  it("disciplinas separadas: una sesión de OTRA disciplina no sirve de referencia (sin histórico EN SU disciplina → sin aviso)", () => {
    // Historial de CICLISMO suficiente en número y recorrido: si el motor
    // mezclara disciplinas, la carrera de abajo sería un "+300%".
    const cycling = priorHistory(
      ["2026-01-01", "2026-01-08", "2026-01-15"],
      { disciplineCode: "ciclismo", load: 1000 },
    );
    // Primera sesión de CARRERA del plan: sin historial de carrera — no debe
    // compararse contra el de otra disciplina.
    const firstRun = sessionLoad({
      assignmentId: "a-run",
      disciplineCode: "carrera",
      date: "2026-01-20",
      load: 4000,
    });

    expect(analyzeSessionSpikes([...cycling, firstRun])).toHaveLength(0);
  });

  it("disciplinas separadas: el máximo de OTRA disciplina no diluye el umbral de la disciplina propia", () => {
    // Ciclismo enorme entre medias — si el motor mezclara disciplinas, el
    // ratio de exceso de la sesión de carrera de abajo saldría por debajo del
    // umbral (4500/50000 < 1.3) en vez de por encima (4500/3000 > 1.3).
    const runs = priorHistory(["2026-01-01", "2026-01-06", "2026-01-11"], {
      disciplineCode: "carrera",
      load: 3000,
    });
    const bigCycling = sessionLoad({
      assignmentId: "a-bike",
      disciplineCode: "ciclismo",
      date: "2026-01-03",
      load: 50_000,
    });
    const spikeRun = sessionLoad({
      assignmentId: "a-run-2",
      disciplineCode: "carrera",
      date: "2026-01-16",
      load: 4500, // +50% sobre el máximo de CARRERA (3000), no sobre ciclismo
    });

    const out = analyzeSessionSpikes([...runs, bigCycling, spikeRun]);
    expect(out).toHaveLength(1);
    expect(out[0].suggestion.id).toContain("a-run-2");
  });

  it("sesión sin carga estimable (load null) → skip silencioso, no participa como target", () => {
    // Historial suficiente: el único motivo de que no haya aviso es que la
    // sesión evaluada no tiene carga con la que compararse.
    const prior = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: 3000,
    });
    const noLoad = sessionLoad({
      assignmentId: "a-noload",
      date: "2026-01-16",
      load: null,
    });

    expect(analyzeSessionSpikes([...prior, noLoad])).toHaveLength(0);
  });

  it("sesión sin carga estimable (load null) → tampoco cuenta como referencia histórica de otras", () => {
    // Si las sesiones sin carga se colaran como referencia con valor 0,
    // cualquier sesión con carga > 0 dispararía un falso "pico" absurdo (y
    // aquí hay tres, suficientes en número y recorrido para pasar las guardas
    // de suficiencia). Deben ignorarse por completo.
    const noLoad = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: null,
    });
    const only = sessionLoad({
      assignmentId: "a-only",
      date: "2026-01-16",
      load: 1000,
    });

    expect(analyzeSessionSpikes([...noLoad, only])).toHaveLength(0);
  });

  it("plan sin sesiones → []", () => {
    expect(analyzeSessionSpikes([])).toEqual([]);
  });

  /* ---------------------------------------------------------------------- */
  /* Suficiencia del historial (fix: 45 avisos falsos en un plan real)       */
  /* ---------------------------------------------------------------------- */

  it("historial insuficiente en NÚMERO (2 sesiones previas) → no avisa aunque el exceso sea enorme", () => {
    // El caso que fabricaba los "+215%": una única sesión suave de referencia
    // convierte la primera salida larga en un pico monstruoso. Con 1-2
    // referencias el máximo es una anécdota, no el techo del atleta.
    const prior = priorHistory(["2026-01-01", "2026-01-10"], { load: 2700 });
    const long = sessionLoad({
      assignmentId: "a-long",
      date: "2026-01-20",
      load: 8400, // +211% sobre 2700
    });

    expect(analyzeSessionSpikes([...prior, long])).toHaveLength(0);
  });

  it("historial insuficiente en RECORRIDO (3 sesiones en menos de 14 días) → no avisa", () => {
    // Tres sesiones apelotonadas en los 5 días previos describen un microciclo,
    // no un techo de 30 días: no es referencia móvil suficiente.
    const prior = priorHistory(["2026-01-11", "2026-01-13", "2026-01-15"], {
      load: 2700,
    });
    const long = sessionLoad({
      assignmentId: "a-long",
      date: "2026-01-16",
      load: 8400,
    });

    expect(analyzeSessionSpikes([...prior, long])).toHaveLength(0);
  });

  it("historial justo suficiente (3 sesiones, exactamente 14 días de recorrido) → sí avisa", () => {
    // Frontera opuesta a los dos tests anteriores: con la referencia mínima
    // aceptable el guardarraíl vuelve a hablar (la guarda no lo apaga del todo).
    const prior = priorHistory(["2026-01-01", "2026-01-07", "2026-01-14"], {
      load: 2700,
    });
    const long = sessionLoad({
      assignmentId: "a-long",
      date: "2026-01-15", // 14 días exactos desde 2026-01-01
      load: 8400,
    });

    expect(analyzeSessionSpikes([...prior, long])).toHaveLength(1);
  });

  it("arranque de plan: las primeras dos semanas no fabrican picos", () => {
    // Escenario real: un plan nuevo empieza el 2026-01-05 y sube de forma
    // normal (45' -> 60' -> 90' -> 140'). El motor solo ve el plan, así que
    // antes de su inicio no hay historial: comparar contra esa ausencia daba
    // avisos en cadena. Ninguna de estas sesiones debe generar aviso.
    const plan = [
      sessionLoad({ assignmentId: "s1", date: "2026-01-05", load: 2700 }),
      sessionLoad({ assignmentId: "s2", date: "2026-01-07", load: 3600 }),
      sessionLoad({ assignmentId: "s3", date: "2026-01-10", load: 5400 }),
      sessionLoad({ assignmentId: "s4", date: "2026-01-12", load: 8400 }),
    ];

    expect(analyzeSessionSpikes(plan)).toHaveLength(0);
  });

  it("unidades distintas: una referencia medida en metros no sirve para una sesión medida en segundos", () => {
    // Misma disciplina, historial suficiente en número y recorrido… pero medido
    // en METROS (sesiones sin duración registrada). Dividir 5.400 s entre
    // 2.000 m no es un porcentaje, es un número sin significado.
    const priorMeters = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: 2000,
      loadUnit: "volume_m",
    });
    const seconds = sessionLoad({
      assignmentId: "a-seconds",
      date: "2026-01-16",
      load: 5400,
      loadUnit: "duration_s",
    });

    expect(analyzeSessionSpikes([...priorMeters, seconds])).toHaveLength(0);

    // Control: con la MISMA unidad y el mismo historial, sí avisa.
    const priorSeconds = priorHistory(
      ["2026-01-01", "2026-01-05", "2026-01-09"],
      { load: 2000, loadUnit: "duration_s" },
    );
    expect(analyzeSessionSpikes([...priorSeconds, seconds])).toHaveLength(1);
  });

  it("se fusiona e interlea correctamente con analyzeMicrocycle vía sortSuggestionsBySeverity (integración panel real)", () => {
    // Simula lo que hace analysis-queries.ts: junta las sugerencias de
    // analyzeMicrocycle (por microciclo) con las de analyzeSessionSpikes
    // (por sesión) y re-ordena por severidad para el mismo panel semanal.
    const microSuggestions = analyzeMicrocycle(
      input({
        // 60% Z4+ -> alert de polarización.
        zoneBands: bands({ low_s: 4000, high_s: 6000 }),
      }),
    );
    expect(microSuggestions[0].severity).toBe("alert");

    const prior = priorHistory(["2026-01-01", "2026-01-05", "2026-01-09"], {
      load: 3000,
    });
    const spike = sessionLoad({
      assignmentId: "a-spike",
      date: "2026-01-15",
      load: 4500, // +50% -> warn
    });
    const spikeResults = analyzeSessionSpikes([...prior, spike]);
    expect(spikeResults).toHaveLength(1);

    const merged = sortSuggestionsBySeverity([
      ...microSuggestions,
      spikeResults[0].suggestion,
    ]);

    // El alert de polarización va primero; el warn de pico de sesión entra
    // ordenado junto al resto (no al final ni duplicado).
    expect(merged[0].severity).toBe("alert");
    expect(merged.some((s) => s.principle === "session_spike")).toBe(true);
    expect(merged).toHaveLength(microSuggestions.length + 1);
  });
});
