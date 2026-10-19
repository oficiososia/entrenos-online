import { describe, it, expect } from "vitest";

import {
  STRENGTH_LADDER,
  formatStrengthRest,
  isStrengthDoseTitle,
  placeStrengthSessions,
  strengthDoseForStep,
  strengthStepForWeek,
  formatCoachRest,
  strengthSessionsForPhase,
  type StrengthPlacementDay,
} from "./strength-volume";
import type { MotorPhase } from "./phase-map";

describe("strengthSessionsForPhase — valores por fase (sin tipo de micro)", () => {
  const cases: Array<[MotorPhase, number]> = [
    ["base",     3],
    ["build",    2],
    ["peak",     1],
    ["race",     1],
    ["taper",    1],
    ["recovery", 1],
  ];

  for (const [phase, expected] of cases) {
    it(`${phase} → ${expected} sesiones`, () => {
      expect(strengthSessionsForPhase(phase)).toBe(expected);
    });
  }

  it("sin microcycleType (undefined) devuelve el valor de la tabla", () => {
    expect(strengthSessionsForPhase("base", undefined)).toBe(3);
    expect(strengthSessionsForPhase("build", undefined)).toBe(2);
  });

  it("con microcycleType null devuelve el valor de la tabla (sin reduccion)", () => {
    expect(strengthSessionsForPhase("base", null)).toBe(3);
    expect(strengthSessionsForPhase("build", null)).toBe(2);
  });
});

describe("strengthSessionsForPhase — reduccion en semana de descarga (-1, min 0)", () => {
  it("base + REC → 2 (3 - 1)", () => {
    expect(strengthSessionsForPhase("base", "REC")).toBe(2);
  });

  it("base + RECU → 2 (3 - 1)", () => {
    expect(strengthSessionsForPhase("base", "RECU")).toBe(2);
  });

  it("base + AJUSTE → 2 (3 - 1)", () => {
    expect(strengthSessionsForPhase("base", "AJUSTE")).toBe(2);
  });

  it("build + REC → 1 (2 - 1)", () => {
    expect(strengthSessionsForPhase("build", "REC")).toBe(1);
  });

  it("build + RECU → 1 (2 - 1)", () => {
    expect(strengthSessionsForPhase("build", "RECU")).toBe(1);
  });

  it("peak + REC → 0 (1 - 1, minimo 0)", () => {
    expect(strengthSessionsForPhase("peak", "REC")).toBe(0);
  });

  it("taper + REC → 0 (1 - 1, minimo 0)", () => {
    expect(strengthSessionsForPhase("taper", "REC")).toBe(0);
  });

  it("recovery + RECU → 0 (1 - 1, minimo 0)", () => {
    expect(strengthSessionsForPhase("recovery", "RECU")).toBe(0);
  });

  it("nunca devuelve negativo", () => {
    // race + AJUSTE = 1 - 1 = 0, no -1
    expect(strengthSessionsForPhase("race", "AJUSTE")).toBe(0);
  });
});

describe("strengthSessionsForPhase — semana de CARGA o IMPACTO no reduce", () => {
  it("base + CARGA → 3 (sin reduccion)", () => {
    expect(strengthSessionsForPhase("base", "CARGA")).toBe(3);
  });

  it("build + IMPACTO → 2 (sin reduccion)", () => {
    expect(strengthSessionsForPhase("build", "IMPACTO")).toBe(2);
  });

  it("un tipo desconocido tampoco reduce", () => {
    expect(strengthSessionsForPhase("base", "OTRO")).toBe(3);
  });
});

describe("strengthSessionsForPhase — opts.isMaintenancePhase (fix motores-duplicados 2026-08-11)", () => {
  it("base + isMaintenancePhase:true → 1, NO 3 (el máximo de la tabla de base)", () => {
    // Antes del fix: MotorPhase colapsa mantenimiento->base en phase-map.ts,
    // así que sin esta señal explícita el caller heredaba
    // GYM_SESSIONS_BY_PHASE.base=3 para una semana que debería llevar MENOS
    // fuerza, no más. Efecto real verificado en seed-plan-volume-core.ts.
    expect(strengthSessionsForPhase("base", null, { isMaintenancePhase: true })).toBe(1);
  });

  it("build/peak/taper/recovery + isMaintenancePhase:true también dan 1 (mismo suelo conservador)", () => {
    const phases: MotorPhase[] = ["build", "peak", "race", "taper", "recovery"];
    for (const phase of phases) {
      expect(strengthSessionsForPhase(phase, null, { isMaintenancePhase: true })).toBe(1);
    }
  });

  it("isMaintenancePhase:true SIGUE reduciendo -1 en semana de descarga (min 0)", () => {
    expect(strengthSessionsForPhase("base", "REC", { isMaintenancePhase: true })).toBe(0);
    expect(strengthSessionsForPhase("base", "AJUSTE", { isMaintenancePhase: true })).toBe(0);
  });

  it("isMaintenancePhase:false (u opts ausente) no cambia el comportamiento previo", () => {
    expect(strengthSessionsForPhase("base", null, { isMaintenancePhase: false })).toBe(3);
    expect(strengthSessionsForPhase("base")).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// La ESCALERA de fuerza — P12: progresa AL REVES que la resistencia
// ---------------------------------------------------------------------------

describe("STRENGTH_LADDER — monotonia INVERSA (P12, la propiedad que la define)", () => {
  it("las REPETICIONES no suben nunca (primero suben las series: 3x8 → 4x8)", () => {
    const reps = STRENGTH_LADDER.map((r) => r.reps);
    expect(reps).toEqual([8, 8, 6, 5]);
    expect(STRENGTH_LADDER.map((r) => r.sets)).toEqual([3, 4, 4, 4]);
    for (let i = 1; i < reps.length; i++) {
      expect(reps[i]!).toBeLessThanOrEqual(reps[i - 1]!);
    }
  });

  it("el caracter del esfuerzo (reps posibles) baja con el %1RM: 20 → 16 → 12 → 10", () => {
    expect(STRENGTH_LADDER.map((r) => r.titleParen)).toEqual([20, 16, 12, 10]);
  });

  it("formato por defecto: acumulado en los peldanos ligeros, circuito en los pesados", () => {
    expect(STRENGTH_LADDER.map((r) => r.format)).toEqual(["acumulado", "acumulado", "circuito", "circuito"]);
    expect(STRENGTH_LADDER.map((r) => r.circuitRestS)).toEqual([20, 20, 25, 25]);
  });

  it("el %1RM sube estrictamente peldano a peldano", () => {
    const pct = STRENGTH_LADDER.map((r) => r.pct1rm);
    expect(pct).toEqual([65, 70, 75, 80]);
    for (let i = 1; i < pct.length; i++) {
      expect(pct[i]!).toBeGreaterThan(pct[i - 1]!);
    }
  });

  it("es lo CONTRARIO de la resistencia: subir de peldano NUNCA suma repeticiones", () => {
    // progression.ts solo sabe sumar `delta` a repeat.reps; si esta asercion
    // cayera, la escalera de fuerza habria dejado de ser la tercera mecanica.
    for (let i = 1; i < STRENGTH_LADDER.length; i++) {
      const prev = strengthDoseForStep(i - 1);
      const next = strengthDoseForStep(i);
      expect(next.reps).toBeLessThanOrEqual(prev.reps);
      expect(next.pct1rm).toBeGreaterThan(prev.pct1rm);
    }
  });

  it("el descanso acompana a la intensidad (no baja nunca)", () => {
    for (let i = 1; i < STRENGTH_LADDER.length; i++) {
      expect(STRENGTH_LADDER[i]!.restS).toBeGreaterThanOrEqual(STRENGTH_LADDER[i - 1]!.restS);
    }
  });
});

describe("formatStrengthRest — notacion del entrenador", () => {
  it("90 s → 1m30 (el descanso literal del primer peldano medido)", () => {
    expect(formatStrengthRest(90)).toBe("1m30");
  });

  it("minutos exactos sin segundos", () => {
    expect(formatStrengthRest(120)).toBe("2m");
    expect(formatStrengthRest(60)).toBe("1m");
  });

  it("150 s → 2m30", () => {
    expect(formatStrengthRest(150)).toBe("2m30");
  });

  it("menos de un minuto va en segundos", () => {
    expect(formatStrengthRest(45)).toBe("45s");
    expect(formatStrengthRest(0)).toBe("0s");
  });

  it("rellena a dos digitos los segundos sueltos", () => {
    expect(formatStrengthRest(65)).toBe("1m05");
  });
});

describe("strengthDoseForStep — titulo literal del entrenador y acotado", () => {
  it("peldano 0 → el titulo medido tal cual", () => {
    expect(strengthDoseForStep(0).title).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
  });

  it("peldanos 1-3 → los otros titulos de su corpus, con SU notacion de descanso", () => {
    expect(strengthDoseForStep(1).title).toBe("4 x 8 (16) ~70% 1RM. R:1m30");
    expect(strengthDoseForStep(2).title).toBe('4 x 6 (12) ~75% 1RM. R:25"/3m00');
    expect(strengthDoseForStep(3).title).toBe('4 x 5 (10) ~80% 1RM. R:25"/3m00');
  });

  it("el formato cambia SOLO la notacion del descanso", () => {
    expect(strengthDoseForStep(0, "circuito").title).toBe('3 x 8 (20) ~65% 1RM. R:20"/3m00');
    expect(strengthDoseForStep(2, "acumulado").title).toBe("4 x 6 (12) ~75% 1RM. R:2m00");
    expect(strengthDoseForStep(3, "acumulado").title).toBe("4 x 5 (10) ~80% 1RM. R:2m30");
  });

  it("formatCoachRest escribe siempre los segundos, como el", () => {
    expect(formatCoachRest(90)).toBe("1m30");
    expect(formatCoachRest(120)).toBe("2m00");
    expect(formatCoachRest(180)).toBe("3m00");
    expect(formatCoachRest(25)).toBe('25"');
  });

  it("por encima del ultimo peldano se ACOTA (no cicla ni retrocede a 3x8)", () => {
    expect(strengthDoseForStep(4)).toEqual(strengthDoseForStep(3));
    expect(strengthDoseForStep(99).stepIndex).toBe(STRENGTH_LADDER.length - 1);
  });

  it("indices negativos o no finitos caen al primer peldano", () => {
    expect(strengthDoseForStep(-1).stepIndex).toBe(0);
    expect(strengthDoseForStep(Number.NaN).stepIndex).toBe(0);
  });

  it("los decimales se truncan hacia abajo (semana 1.9 sigue siendo la 1)", () => {
    expect(strengthDoseForStep(1.9).stepIndex).toBe(1);
  });
});

describe("isStrengthDoseTitle — reconoce lo NUESTRO sin tocar lo ajeno", () => {
  it("reconoce los tres titulos de la escalera", () => {
    for (let i = 0; i < STRENGTH_LADDER.length; i++) {
      expect(isStrengthDoseTitle(strengthDoseForStep(i).title)).toBe(true);
    }
  });

  it("NO reconoce el texto libre del coach ni las notas del motor", () => {
    expect(isStrengthDoseTitle("Rodaje suave, sin mirar el ritmo")).toBe(false);
    expect(
      isStrengthDoseTitle("⚙ GENERADO: adaptado de Z3 para Z4 — pendiente de validación del coach"),
    ).toBe(false);
    expect(isStrengthDoseTitle("4x400 Z4 r:1'")).toBe(false);
    expect(isStrengthDoseTitle(null)).toBe(false);
    expect(isStrengthDoseTitle("")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// placeStrengthSessions — la fuerza esquiva los dias duros (Robineau 2016)
// ---------------------------------------------------------------------------

describe("placeStrengthSessions — evita los dias con sesion dura", () => {
  const ALL = [1, 2, 3, 4, 5, 6, 7];
  /** Semana tipica: duras en martes y jueves, aerobicas repartidas. */
  const week: StrengthPlacementDay[] = [
    { day: 1, sessions: [{ zone: "Z2" }] },
    { day: 2, sessions: [{ zone: "Z4" }] },
    { day: 3, sessions: [] },
    { day: 4, sessions: [{ zone: "Z5" }] },
    { day: 5, sessions: [{ zone: "Z1" }] },
    { day: 6, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
    { day: 7, sessions: [{ zone: "Z2" }] },
  ];

  it("ninguna sesion de fuerza cae en un dia duro (Z4+) si hay alternativa", () => {
    const days = placeStrengthSessions(week, 2, ALL);
    expect(days).toHaveLength(2);
    for (const d of days) expect([2, 4]).not.toContain(d);
  });

  it("con 3 sesiones tampoco pisa los dias duros (quedan 5 dias libres)", () => {
    const days = placeStrengthSessions(week, 3, ALL);
    expect(days).toHaveLength(3);
    for (const d of days) expect([2, 4]).not.toContain(d);
    expect(new Set(days).size).toBe(3); // ni las apila
  });

  it("solo cuando NO queda dia blando usa uno duro (nunca deja la sesion sin colocar)", () => {
    const allHard: StrengthPlacementDay[] = [
      { day: 1, sessions: [{ zone: "Z4" }] },
      { day: 2, sessions: [{ zone: "Z5" }] },
    ];
    const days = placeStrengthSessions(allHard, 2, [1, 2]);
    expect(days).toHaveLength(2);
    expect(new Set(days)).toEqual(new Set([1, 2]));
  });

  it("respeta los dias disponibles del atleta (nunca coloca fuera)", () => {
    const days = placeStrengthSessions(week, 3, [1, 3, 5]);
    expect(days).toHaveLength(3);
    for (const d of days) expect([1, 3, 5]).toContain(d);
  });

  it("un dia disponible que ES duro se usa solo si no hay otro disponible", () => {
    // Disponibles [2,3]: el 2 es duro → la primera fuerza debe ir al 3.
    expect(placeStrengthSessions(week, 1, [2, 3])).toEqual([3]);
  });

  it("separa las sesiones de fuerza entre si (no las junta en dias contiguos si puede)", () => {
    const days = [...placeStrengthSessions([], 2, ALL)].sort((a, b) => a - b);
    expect(days[1]! - days[0]!).toBeGreaterThanOrEqual(2);
  });

  it("prefiere el dia con MENOS endurance (la fuerza rehuye el dia de la larga)", () => {
    const cargado: StrengthPlacementDay[] = [
      { day: 1, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
      { day: 2, sessions: [] },
    ];
    expect(placeStrengthSessions(cargado, 1, [1, 2])).toEqual([2]);
  });

  it("sin informacion de la semana reparte igualmente por los dias disponibles", () => {
    const days = placeStrengthSessions([], 2, [1, 4]);
    expect(new Set(days)).toEqual(new Set([1, 4]));
  });

  it("dobla dia solo si hay mas sesiones que dias disponibles", () => {
    const days = placeStrengthSessions([], 3, [1, 2]);
    expect(days).toHaveLength(3);
    expect(new Set(days)).toEqual(new Set([1, 2]));
  });

  it("casos borde: 0 sesiones o sin dias disponibles → vacio", () => {
    expect(placeStrengthSessions(week, 0, ALL)).toEqual([]);
    expect(placeStrengthSessions(week, -1, ALL)).toEqual([]);
    expect(placeStrengthSessions(week, 2, [])).toEqual([]);
    expect(placeStrengthSessions(week, 2, [0, 9])).toEqual([]); // dias invalidos
  });

  it("es determinista", () => {
    expect(placeStrengthSessions(week, 3, ALL)).toEqual(placeStrengthSessions(week, 3, ALL));
  });
});

// ---------------------------------------------------------------------------
// placeStrengthSessions — tope compartido de sesiones/dia (fix "fuerza apilada")
// ---------------------------------------------------------------------------

describe("placeStrengthSessions — maxSessionsPerDay: no apila sobre un dia ya en el tope si hay alternativa", () => {
  const ALL = [1, 2, 3, 4, 5, 6, 7];

  /**
   * Semana ADVERSARIAL: los dias 1, 4 y 7 ya tienen 2 sesiones de endurance
   * (el tope que capSessionsByDays ya aplico); 2, 3, 5 y 6 estan libres. El
   * dia 7 es el MAS ALEJADO del dia 2 (primera eleccion), asi que el criterio
   * de "separacion" (nº2, antes de este fix) le ganaba al de "menos carga"
   * (nº3) y apilaba la 2ª sesion de fuerza en el dia 7 (ya a tope) en vez de
   * en el 6 (con hueco) — exactamente el bug medido (67/271 dias con 3
   * sesiones, "2 de catalogo + 1 de fuerza").
   */
  const semanaConDiasATope: StrengthPlacementDay[] = [
    { day: 1, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
    { day: 2, sessions: [] },
    { day: 3, sessions: [] },
    { day: 4, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
    { day: 5, sessions: [] },
    { day: 6, sessions: [] },
    { day: 7, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
  ];

  it("CON tope: la 2ª sesion de fuerza va a un dia con hueco (6), nunca a uno ya en el tope (7)", () => {
    const days = placeStrengthSessions(semanaConDiasATope, 2, ALL, 2);
    expect(days).toHaveLength(2);
    for (const d of days) expect([1, 4, 7]).not.toContain(d);
  });

  it("SIN tope (comportamiento previo, retrocompatible): la separacion SÍ puede apilar sobre un dia a tope", () => {
    // Documenta el bug tal cual se comportaba antes del fix — mismo fixture,
    // sin el 4º argumento: la separacion gana y elige el dia 7 (a tope) como
    // 2ª sesion. Sirve de contraste directo con el test de arriba.
    const days = placeStrengthSessions(semanaConDiasATope, 2, ALL);
    expect(days).toContain(7);
  });

  it("con el tope activo, el reparto normal (dias de sobra, sin endurance) no cambia: sigue una sesion por dia", () => {
    // Regresion: pasar maxSessionsPerDay no debe alterar el caso feliz de
    // siempre (criterio de separacion ya existente) — solo debe entrar en
    // juego cuando de verdad hay un dia en el tope.
    const semanaVacia: StrengthPlacementDay[] = [];
    const days = placeStrengthSessions(semanaVacia, 3, [1, 2, 3, 4], 1);
    expect(days).toHaveLength(3);
    expect(new Set(days).size).toBe(3);
  });

  it("cuando TODOS los dias disponibles ya estan en el tope, sigue colocando la sesion (nunca la deja sin sitio)", () => {
    const ambosATope: StrengthPlacementDay[] = [
      { day: 1, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
      { day: 2, sessions: [{ zone: "Z2" }, { zone: "Z2" }] },
    ];
    const days = placeStrengthSessions(ambosATope, 2, [1, 2], 2);
    // El volumen NUNCA se reduce en silencio: las 2 sesiones se colocan
    // igual, aunque eso signifique superar el tope (la semana esta
    // genuinamente saturada — degradacion honesta, no un dato perdido).
    expect(days).toHaveLength(2);
  });

  it("maxSessionsPerDay <= 0, null o undefined se comporta como SIN tope", () => {
    const conNull = placeStrengthSessions(semanaConDiasATope, 2, ALL, null);
    const conCero = placeStrengthSessions(semanaConDiasATope, 2, ALL, 0);
    const sinArg = placeStrengthSessions(semanaConDiasATope, 2, ALL);
    expect(conNull).toEqual(sinArg);
    expect(conCero).toEqual(sinArg);
  });

  it("sigue evitando los dias duros incluso con tope activo (el criterio 1 no cede ante el tope)", () => {
    const semanaDuraConHueco: StrengthPlacementDay[] = [
      { day: 1, sessions: [{ zone: "Z4" }] }, // duro, con hueco bajo el tope
      { day: 2, sessions: [] }, // blando, con hueco
    ];
    const days = placeStrengthSessions(semanaDuraConHueco, 1, [1, 2], 2);
    expect(days).toEqual([2]);
  });
});

describe("strengthStepForWeek — la descarga vuelve al primer peldaño (entrenador, 2026-10-19)", () => {
  it("sin descarga es la POSICIÓN de la semana (sin acotar)", () => {
    expect([0, 1, 2, 3, 5].map((w) => strengthStepForWeek(w))).toEqual([0, 1, 2, 3, 5]);
  });

  it("la 4.ª semana de un 3+1 en descarga → peldaño 0 (3x8 ~65%), no el 4x5 @80%", () => {
    expect(strengthStepForWeek(3)).toBe(3);
    const paso = strengthStepForWeek(3, { deload: true });
    expect(paso).toBe(0);
    expect(strengthDoseForStep(paso).title).toBe(strengthDoseForStep(0).title);
    expect(strengthDoseForStep(paso)).toMatchObject({ sets: 3, reps: 8, pct1rm: 65 });
  });

  it("en MANTENIMIENTO (taper/carrera) la descarga NO baja la carga", () => {
    expect(strengthStepForWeek(3, { deload: true, mantenimiento: true })).toBe(3);
  });

  it("`deload: false` y valores raros no cambian nada", () => {
    expect(strengthStepForWeek(2, { deload: false })).toBe(2);
    expect(strengthStepForWeek(-4)).toBe(0);
    expect(strengthStepForWeek(Number.NaN, { deload: false })).toBe(0);
  });
});
