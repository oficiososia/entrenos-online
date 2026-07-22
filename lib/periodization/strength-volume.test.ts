import { describe, it, expect } from "vitest";

import {
  STRENGTH_LADDER,
  formatStrengthRest,
  isStrengthDoseTitle,
  placeStrengthSessions,
  strengthDoseForStep,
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

// ---------------------------------------------------------------------------
// La ESCALERA de fuerza — P12: progresa AL REVES que la resistencia
// ---------------------------------------------------------------------------

describe("STRENGTH_LADDER — monotonia INVERSA (P12, la propiedad que la define)", () => {
  it("las REPETICIONES bajan estrictamente peldano a peldano", () => {
    const reps = STRENGTH_LADDER.map((r) => r.reps);
    expect(reps).toEqual([8, 6, 5]);
    for (let i = 1; i < reps.length; i++) {
      expect(reps[i]!).toBeLessThan(reps[i - 1]!);
    }
  });

  it("el %1RM sube estrictamente peldano a peldano", () => {
    const pct = STRENGTH_LADDER.map((r) => r.pct1rm);
    expect(pct).toEqual([65, 75, 80]);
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
      expect(next.reps).toBeLessThan(prev.reps);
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

  it("peldano 1 y 2 → los otros dos titulos medidos", () => {
    expect(strengthDoseForStep(1).title).toBe("4 x 6 (12) ~75% 1RM. R:2m");
    expect(strengthDoseForStep(2).title).toBe("4 x 5 (10) ~80% 1RM. R:2m30");
  });

  it("por encima del ultimo peldano se ACOTA (no cicla ni retrocede a 3x8)", () => {
    expect(strengthDoseForStep(3)).toEqual(strengthDoseForStep(2));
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
