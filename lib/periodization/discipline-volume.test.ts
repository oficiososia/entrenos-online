import { describe, it, expect } from "vitest";

import {
  resolveWeeklySessionsByDiscipline,
  resolveDisciplineHours,
  phaseVolumeFactor,
  timeShareFor,
  resolveLongSessionDuration,
  resolveLongSessionCeiling,
  planPhaseFromTrainingPhaseCode,
  isRunningDistance,
  computeLimiterVolumeBonus,
  ASSUMED_AVAILABLE_DAYS,
  availableDaysOrAssumed,
  capSessionsByDays,
  resolveEffectiveLimiterDiscipline,
  DEFAULT_LIMITER_K,
  type ResolveVolumeInput,
  type ResolveHoursInput,
  type LongSessionInput,
  type EventDistance,
} from "./discipline-volume";

describe("capSessionsByDays (foto ≤ agenda, P1 it01)", () => {
  it("recorta a días×2 quitando de la disciplina con MÁS sesiones", () => {
    // 12 sesiones para 5 días (capacidad 10): quita 2 de las mayores.
    const out = capSessionsByDays({ natacion: 4, ciclismo: 4, carrera: 4 }, 5);
    expect(out.natacion + out.ciclismo + out.carrera).toBe(10);
    // Empates → recorta primero por orden de inserción (natación, ciclismo).
    expect(out).toEqual({ natacion: 3, ciclismo: 3, carrera: 4 });
  });

  it("no toca nada si ya cabe", () => {
    expect(capSessionsByDays({ natacion: 3, ciclismo: 3, carrera: 3 }, 7)).toEqual({
      natacion: 3,
      ciclismo: 3,
      carrera: 3,
    });
  });

  it("días null/desconocidos → asume 7 (sin cap efectivo)", () => {
    expect(capSessionsByDays({ carrera: 10 }, null)).toEqual({ carrera: 10 });
  });

  it("4 días → capacidad 8 (sprint-novato)", () => {
    const out = capSessionsByDays({ natacion: 3, ciclismo: 3, carrera: 4 }, 4);
    expect(out.natacion + out.ciclismo + out.carrera).toBe(8);
    // Nunca deja negativos y respeta el orden de recorte.
    expect(Object.values(out).every((v) => v >= 0)).toBe(true);
  });

  // EL DESBORDE DEL GIMNASIO: el cap solo veía natación/ciclismo/carrera y la
  // siembra empujaba las filas de fuerza DESPUÉS y FUERA. Con la resistencia
  // consumiendo el presupuesto entero, el desborde era exactamente el nº de
  // sesiones de gym, garantizado por construcción para todo atleta de ≤5 días.
  it("las sesiones reservadas (gimnasio) se descuentan de la capacidad", () => {
    // 5 días · base: capacidad 10, 3 de gym reservadas → 7 para resistencia.
    const out = capSessionsByDays({ natacion: 3, ciclismo: 4, carrera: 3 }, 5, 2, 3);
    expect(out.natacion + out.ciclismo + out.carrera).toBe(7);
  });

  it("el TOTAL con gimnasio ya no supera días×maxPerDay", () => {
    for (const dias of [3, 4, 5, 6, 7]) {
      for (const gym of [1, 2, 3]) {
        const out = capSessionsByDays({ natacion: 3, ciclismo: 4, carrera: 3 }, dias, 2, gym);
        const total = out.natacion + out.ciclismo + out.carrera + gym;
        expect(total, `dias=${dias} gym=${gym}`).toBeLessThanOrEqual(dias * 2);
      }
    }
  });

  it("el gimnasio NUNCA se recorta: si no cabe, la resistencia llega a 0", () => {
    // 2 días · capacidad 4, 4 de gym reservadas → 0 huecos de resistencia.
    const out = capSessionsByDays({ natacion: 3, ciclismo: 3, carrera: 3 }, 2, 2, 4);
    expect(out).toEqual({ natacion: 0, ciclismo: 0, carrera: 0 });
  });

  it("sin reserva, el comportamiento es EXACTAMENTE el de siempre", () => {
    const sinArg = capSessionsByDays({ natacion: 4, ciclismo: 4, carrera: 4 }, 5);
    const conCero = capSessionsByDays({ natacion: 4, ciclismo: 4, carrera: 4 }, 5, 2, 0);
    expect(conCero).toEqual(sinArg);
  });
});

function input(overrides: Partial<ResolveVolumeInput> = {}): ResolveVolumeInput {
  return {
    modality: "triathlon",
    distance: "olympic",
    phase: "base",
    level_n: 5,
    ...overrides,
  };
}

describe("resolveWeeklySessionsByDiscipline — triathlon", () => {
  it("competitive ironman build = 4·4·4", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 5 }),
    );
    expect(out).toEqual({ natacion: 4, ciclismo: 4, carrera: 4 });
  });

  it("keeps swim ≥ 3 for committed athletes (non-taper)", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 4 }),
    );
    expect(out.natacion).toBeGreaterThanOrEqual(3);
  });

  it("beginner (level ≤ 2) reduces each discipline, floor 2", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "sprint", phase: "base", level_n: 2 }),
    );
    expect(out).toEqual({ natacion: 2, ciclismo: 2, carrera: 2 });
  });

  it("elite (level ≥ 8) bumps frequency, capped", () => {
    const comp = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 5 }),
    );
    const elite = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 9 }),
    );
    expect(elite.natacion).toBeGreaterThan(comp.natacion);
    // never exceeds the elite swim cap of 6
    expect(elite.natacion).toBeLessThanOrEqual(6);
    expect(elite.ciclismo).toBeLessThanOrEqual(5);
    expect(elite.carrera).toBeLessThanOrEqual(5);
  });

  it("does NOT force swim floor in taper", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "taper", level_n: 5 }),
    );
    expect(out.natacion).toBe(2);
  });

  it("limiter adds +1 frequency to the weakest discipline", () => {
    const base = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 5 }),
    );
    const withLimiter = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 5, weakest_discipline: "natacion" }),
    );
    expect(withLimiter.natacion).toBe(base.natacion + 1);
  });

  it("limiter respects the elite cap", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ distance: "ironman", phase: "build", level_n: 9, weakest_discipline: "natacion" }),
    );
    expect(out.natacion).toBeLessThanOrEqual(6);
  });

  it("custom distance falls back to olympic", () => {
    const custom = resolveWeeklySessionsByDiscipline(
      input({ distance: "custom", phase: "base", level_n: 5 }),
    );
    const olympic = resolveWeeklySessionsByDiscipline(
      input({ distance: "olympic", phase: "base", level_n: 5 }),
    );
    expect(custom).toEqual(olympic);
  });

  it("is deterministic", () => {
    const a = resolveWeeklySessionsByDiscipline(input({ distance: "70.3", phase: "peak", level_n: 5 }));
    const b = resolveWeeklySessionsByDiscipline(input({ distance: "70.3", phase: "peak", level_n: 5 }));
    expect(a).toEqual(b);
  });

  it("never returns negatives or non-integers", () => {
    for (const distance of ["sprint", "olympic", "70.3", "ironman"] as const) {
      for (const phase of ["base", "build", "peak", "taper"] as const) {
        for (const level_n of [1, 3, 5, 7, 9]) {
          const out = resolveWeeklySessionsByDiscipline(input({ distance, phase, level_n }));
          for (const v of Object.values(out)) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe("resolveWeeklySessionsByDiscipline — running", () => {
  it("running modality returns only carrera", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "build", level_n: 5 }),
    );
    expect(out.natacion).toBe(0);
    expect(out.ciclismo).toBe(0);
    expect(out.carrera).toBeGreaterThan(0);
  });

  it("marathon build has more run sessions than taper", () => {
    const build = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "build", level_n: 5 }),
    );
    const taper = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "taper", level_n: 5 }),
    );
    expect(build.carrera).toBeGreaterThan(taper.carrera);
  });
});

function hoursInput(overrides: Partial<ResolveHoursInput> = {}): ResolveHoursInput {
  return {
    modality: "triathlon",
    distance: "olympic",
    phase: "base",
    weekly_hours: 10,
    level_n: 5,
    ...overrides,
  };
}

const hoursSum = (x: { natacion: number; ciclismo: number; carrera: number }) =>
  x.natacion + x.ciclismo + x.carrera;

describe("resolveDisciplineHours — presupuesto de horas", () => {
  it("splits the weekly budget by the %-time table (olympic build = reference factor 1)", () => {
    const h = resolveDisciplineHours(hoursInput({ weekly_hours: 10, phase: "build" }));
    expect(h).toEqual({ natacion: 2.2, ciclismo: 5, carrera: 2.8 });
    expect(hoursSum(h)).toBeCloseTo(10, 5);
  });

  it("bike gets the most time, swim the least (long course)", () => {
    const h = resolveDisciplineHours(
      hoursInput({ distance: "ironman", phase: "build", weekly_hours: 12 }),
    );
    expect(h.ciclismo).toBeGreaterThan(h.carrera);
    expect(h.carrera).toBeGreaterThan(h.natacion);
    expect(hoursSum(h)).toBeCloseTo(12, 5);
  });

  it("swim share falls as the distance grows (sprint > ironman)", () => {
    const sprint = resolveDisciplineHours(
      hoursInput({ distance: "sprint", phase: "base", weekly_hours: 10 }),
    );
    const ironman = resolveDisciplineHours(
      hoursInput({ distance: "ironman", phase: "base", weekly_hours: 10 }),
    );
    expect(sprint.natacion).toBeGreaterThan(ironman.natacion);
    expect(ironman.ciclismo).toBeGreaterThan(sprint.ciclismo);
  });

  it("bike time share grows from base to peak (same distance)", () => {
    const base = resolveDisciplineHours(
      hoursInput({ distance: "70.3", phase: "base", weekly_hours: 10 }),
    );
    const peak = resolveDisciplineHours(
      hoursInput({ distance: "70.3", phase: "peak", weekly_hours: 10 }),
    );
    expect(peak.ciclismo).toBeGreaterThan(base.ciclismo);
    expect(peak.natacion).toBeLessThan(base.natacion);
  });

  it("scales by the microcycle load factor (recovery week halves the budget)", () => {
    const full = resolveDisciplineHours(hoursInput({ weekly_hours: 10, phase: "build", micro_type_factor: 1 }));
    const rec = resolveDisciplineHours(hoursInput({ weekly_hours: 10, phase: "build", micro_type_factor: 0.5 }));
    expect(rec.ciclismo).toBeCloseTo(full.ciclismo * 0.5, 5);
    expect(hoursSum(rec)).toBeCloseTo(5, 5);
  });

  it("running modality puts all hours on carrera", () => {
    const h = resolveDisciplineHours(
      hoursInput({ modality: "running", distance: "marathon", phase: "build", weekly_hours: 6 }),
    );
    expect(h.natacion).toBe(0);
    expect(h.ciclismo).toBe(0);
    expect(h.carrera).toBeCloseTo(6, 5);
  });

  it("sin horas declaradas cae a un presupuesto PRUDENTE (principiante ≈ 7h, P2 it02)", () => {
    // Volumen desconocido → prudente, no competitivo: subir volumen a ciegas
    // es lo que lesiona. El plan lo avisa (horas_asumidas).
    const h = resolveDisciplineHours(hoursInput({ weekly_hours: null, level_n: 5, phase: "build" }));
    expect(hoursSum(h)).toBeCloseTo(7, 1);
    expect(h.ciclismo).toBeGreaterThan(0);
  });

  it("el fallback de horas es INDEPENDIENTE del nivel (prudente para todos)", () => {
    // El nivel modula sesiones/complejidad, pero el fallback de VOLUMEN es
    // prudente igual para principiante y élite (ninguno declaró horas).
    const beginner = resolveDisciplineHours(hoursInput({ weekly_hours: null, level_n: 2 }));
    const elite = resolveDisciplineHours(hoursInput({ weekly_hours: null, level_n: 9 }));
    expect(hoursSum(elite)).toBeCloseTo(hoursSum(beginner), 1);
  });

  it("ignora weekly_hours no positivo (usa el fallback prudente)", () => {
    const zero = resolveDisciplineHours(hoursInput({ weekly_hours: 0, level_n: 5, phase: "build" }));
    expect(hoursSum(zero)).toBeCloseTo(7, 1);
  });

  it("custom distance falls back to olympic shares", () => {
    const custom = resolveDisciplineHours(hoursInput({ distance: "custom", weekly_hours: 10 }));
    const olympic = resolveDisciplineHours(hoursInput({ distance: "olympic", weekly_hours: 10 }));
    expect(custom).toEqual(olympic);
  });

  it("is deterministic", () => {
    const a = resolveDisciplineHours(hoursInput({ distance: "70.3", phase: "build", weekly_hours: 13 }));
    const b = resolveDisciplineHours(hoursInput({ distance: "70.3", phase: "build", weekly_hours: 13 }));
    expect(a).toEqual(b);
  });

  it("periodizes total volume by phase: base & peak < build, taper ~50%", () => {
    const base = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "base", weekly_hours: 14 }));
    const build = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "build", weekly_hours: 14 }));
    const peak = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "peak", weekly_hours: 14 }));
    const taper = resolveDisciplineHours(hoursInput({ distance: "ironman", phase: "taper", weekly_hours: 14 }));
    expect(hoursSum(build)).toBeCloseTo(14, 5); // build = reference (factor 1)
    expect(hoursSum(base)).toBeLessThan(hoursSum(build));
    expect(hoursSum(peak)).toBeLessThan(hoursSum(build));
    expect(hoursSum(taper)).toBeLessThan(hoursSum(peak));
    expect(hoursSum(taper) / hoursSum(build)).toBeCloseTo(0.5, 2); // ~50% taper cut
  });

  it("running volume also periodizes by phase (not flat)", () => {
    const build = resolveDisciplineHours(
      hoursInput({ modality: "running", distance: "marathon", phase: "build", weekly_hours: 8 }),
    );
    const taper = resolveDisciplineHours(
      hoursInput({ modality: "running", distance: "marathon", phase: "taper", weekly_hours: 8 }),
    );
    expect(taper.carrera).toBeLessThan(build.carrera);
    expect(taper.carrera).toBeCloseTo(4, 5); // 8 × 0.5 taper
  });
});

describe("planPhaseFromTrainingPhaseCode", () => {
  it("maps Spanish training-phase codes", () => {
    expect(planPhaseFromTrainingPhaseCode("base")).toBe("base");
    expect(planPhaseFromTrainingPhaseCode("especifico")).toBe("build");
    expect(planPhaseFromTrainingPhaseCode("pico")).toBe("peak");
    expect(planPhaseFromTrainingPhaseCode("descarga")).toBe("taper");
    // Phase 1 detraining (jun-2026): transicion → "transition" (NOT "base" anymore)
    expect(planPhaseFromTrainingPhaseCode("transicion")).toBe("transition");
    expect(planPhaseFromTrainingPhaseCode("mantenimiento")).toBe("maintenance");
    expect(planPhaseFromTrainingPhaseCode(null)).toBe("base");
  });
});

describe("isRunningDistance", () => {
  it("classifies running vs triathlon distances", () => {
    expect(isRunningDistance("marathon")).toBe(true);
    expect(isRunningDistance("10k")).toBe(true);
    expect(isRunningDistance("ironman")).toBe(false);
    expect(isRunningDistance("olympic")).toBe(false);
  });
});

describe("resolveWeeklySessionsByDiscipline — cycling (T-1.6)", () => {
  it("cycling/build → only ciclismo > 0, natacion = carrera = 0", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "cycling", distance: "custom", phase: "build", level_n: 5 }),
    );
    expect(out.natacion).toBe(0);
    expect(out.carrera).toBe(0);
    expect(out.ciclismo).toBeGreaterThan(0);
  });

  it("cycling/build competitive = 5 sessions", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "cycling", distance: "custom", phase: "build", level_n: 5 }),
    );
    expect(out.ciclismo).toBe(5);
  });

  it("cycling beginner is reduced (floor 2)", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "cycling", distance: "custom", phase: "base", level_n: 2 }),
    );
    expect(out.ciclismo).toBeGreaterThanOrEqual(2);
    expect(out.natacion).toBe(0);
    expect(out.carrera).toBe(0);
  });
});

describe("resolveWeeklySessionsByDiscipline — swimming (T-1.6)", () => {
  it("swimming/base → only natacion > 0, ciclismo = carrera = 0", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "swimming", distance: "custom", phase: "base", level_n: 5 }),
    );
    expect(out.ciclismo).toBe(0);
    expect(out.carrera).toBe(0);
    expect(out.natacion).toBeGreaterThan(0);
  });

  it("swimming/base competitive = 4 sessions", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "swimming", distance: "custom", phase: "base", level_n: 5 }),
    );
    expect(out.natacion).toBe(4);
  });
});

describe("resolveWeeklySessionsByDiscipline — duathlon (T-1.6)", () => {
  it("duathlon/peak → natacion = 0, ciclismo > 0, carrera > 0", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "duathlon", distance: "custom", phase: "peak", level_n: 5 }),
    );
    expect(out.natacion).toBe(0);
    expect(out.ciclismo).toBeGreaterThan(0);
    expect(out.carrera).toBeGreaterThan(0);
  });

  it("duathlon/peak competitive → ciclismo=5 carrera=4", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "duathlon", distance: "custom", phase: "peak", level_n: 5 }),
    );
    expect(out.ciclismo).toBe(5);
    expect(out.carrera).toBe(4);
  });

  it("duathlon limiter on carrera adds +1 to carrera", () => {
    const base = resolveWeeklySessionsByDiscipline(
      input({ modality: "duathlon", distance: "custom", phase: "build", level_n: 5 }),
    );
    const withLimiter = resolveWeeklySessionsByDiscipline(
      input({ modality: "duathlon", distance: "custom", phase: "build", level_n: 5, weakest_discipline: "carrera" }),
    );
    expect(withLimiter.carrera).toBe(base.carrera + 1);
    expect(withLimiter.natacion).toBe(0);
  });
});

describe("No-regression: triathlon and running unchanged (T-1.6)", () => {
  it("triathlon ironman build competitive still = 4·4·4", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "triathlon", distance: "ironman", phase: "build", level_n: 5 }),
    );
    expect(out).toEqual({ natacion: 4, ciclismo: 4, carrera: 4 });
  });

  it("running marathon build puts all sessions on carrera", () => {
    const out = resolveWeeklySessionsByDiscipline(
      input({ modality: "running", distance: "marathon", phase: "build", level_n: 5 }),
    );
    expect(out.natacion).toBe(0);
    expect(out.ciclismo).toBe(0);
    expect(out.carrera).toBe(6);
  });

  it("triathlon hours olympic build still split natacion/ciclismo/carrera", () => {
    const h = resolveDisciplineHours(hoursInput({ modality: "triathlon", distance: "olympic", phase: "build", weekly_hours: 10 }));
    expect(h).toEqual({ natacion: 2.2, ciclismo: 5, carrera: 2.8 });
  });

  it("running hours marathon build still all on carrera", () => {
    const h = resolveDisciplineHours(hoursInput({ modality: "running", distance: "marathon", phase: "build", weekly_hours: 6 }));
    expect(h.natacion).toBe(0);
    expect(h.ciclismo).toBe(0);
    expect(h.carrera).toBeCloseTo(6, 5);
  });
});

// ---------------------------------------------------------------------------
// D-A - computeLimiterVolumeBonus (sesgo del limitador proporcional a la brecha)
// ---------------------------------------------------------------------------

describe("computeLimiterVolumeBonus - D-A sesgo proporcional a la brecha", () => {
  const EQUAL_SHARE = { natacion: 1 / 3, ciclismo: 1 / 3, carrera: 1 / 3 };

  it("sin limitador declarado (none) → bonus 0, applied=false, rationale [heuristica]", () => {
    const r = computeLimiterVolumeBonus(EQUAL_SHARE, "none", { natacion: 3, ciclismo: 7, carrera: 7 });
    expect(r.bonus).toEqual({ natacion: 0, ciclismo: 0, carrera: 0 });
    expect(r.applied).toBe(false);
    expect(r.rationale).toContain("[heuristica]");
  });

  it("sin limitador declarado (null/undefined) → bonus 0", () => {
    expect(computeLimiterVolumeBonus(EQUAL_SHARE, null, {}).applied).toBe(false);
    expect(computeLimiterVolumeBonus(EQUAL_SHARE, undefined, {}).applied).toBe(false);
  });

  it("limitador declarado pero SIN niveles por disciplina → bonus 0 (R4: rationale lo dice)", () => {
    const r = computeLimiterVolumeBonus(EQUAL_SHARE, "natacion", null);
    expect(r.bonus).toEqual({ natacion: 0, ciclismo: 0, carrera: 0 });
    expect(r.applied).toBe(false);
    expect(r.rationale).toContain("[heuristica]");
    expect(r.rationale.toLowerCase()).toContain("niveles");
  });

  it("limitador declarado con niveles IGUALES (gap=0) → bonus 0, applied=true", () => {
    const r = computeLimiterVolumeBonus(EQUAL_SHARE, "natacion", { natacion: 5, ciclismo: 5, carrera: 5 });
    expect(r.bonus).toEqual({ natacion: 0, ciclismo: 0, carrera: 0 });
    expect(r.applied).toBe(true);
  });

  it("brecha real (natacion peor) → bonus positivo en natacion, negativo repartido en ciclismo/carrera, suma 0", () => {
    // gap = (otherAvg - limiterLevel)/9 = ((7+7)/2 - 3)/9 = (7-3)/9 = 4/9 ≈ 0.444
    const r = computeLimiterVolumeBonus(EQUAL_SHARE, "natacion", { natacion: 3, ciclismo: 7, carrera: 7 });
    expect(r.applied).toBe(true);
    expect(r.bonus.natacion).toBeGreaterThan(0);
    expect(r.bonus.ciclismo).toBeLessThan(0);
    expect(r.bonus.carrera).toBeLessThan(0);
    const sum = r.bonus.natacion + r.bonus.ciclismo + r.bonus.carrera;
    expect(sum).toBeCloseTo(0, 10);
    // bonusPct = k(0.10) * gap(4/9) ≈ 0.0444; bonusAbs = share(1/3) * bonusPct ≈ 0.0148
    expect(r.bonus.natacion).toBeCloseTo((1 / 3) * (DEFAULT_LIMITER_K * (4 / 9)), 5);
    expect(r.rationale).toContain("[heuristica]");
    expect(r.rationale).not.toContain("[evidencia]");
  });

  it("k mas alto (dial limiter_emphasis al maximo, 0.20) produce un bonus mayor que k=0.10", () => {
    const low = computeLimiterVolumeBonus(EQUAL_SHARE, "natacion", { natacion: 2, ciclismo: 8, carrera: 8 }, 0.10);
    const high = computeLimiterVolumeBonus(EQUAL_SHARE, "natacion", { natacion: 2, ciclismo: 8, carrera: 8 }, 0.20);
    expect(high.bonus.natacion).toBeGreaterThan(low.bonus.natacion);
  });

  it("gap negativo (limitador declarado en realidad va MEJOR que las otras) se clampea a 0, no invierte el bonus", () => {
    const r = computeLimiterVolumeBonus(EQUAL_SHARE, "natacion", { natacion: 9, ciclismo: 3, carrera: 3 });
    expect(r.bonus).toEqual({ natacion: 0, ciclismo: 0, carrera: 0 });
  });

  it("NUNCA emite [evidencia] en ningun caso (R4, regla de oro)", () => {
    const cases: Array<[Parameters<typeof computeLimiterVolumeBonus>[1], Partial<Record<"natacion" | "ciclismo" | "carrera", number>> | null]> = [
      ["none", null],
      [null, {}],
      ["natacion", null],
      ["natacion", { natacion: 5, ciclismo: 5, carrera: 5 }],
      ["carrera", { natacion: 8, ciclismo: 8, carrera: 2 }],
    ];
    for (const [limiter, levels] of cases) {
      const r = computeLimiterVolumeBonus(EQUAL_SHARE, limiter, levels);
      expect(r.rationale).not.toContain("[evidencia]");
      expect(r.rationale).toContain("[heuristica]");
    }
  });

  it("resolveDisciplineHours sin limiter_discipline/levels_by_discipline: comportamiento identico al previo (bonus 0)", () => {
    const withoutBonus = resolveDisciplineHours(
      hoursInput({ modality: "triathlon", distance: "olympic", phase: "build", weekly_hours: 10 }),
    );
    const withNoneLimiter = resolveDisciplineHours(
      hoursInput({
        modality: "triathlon",
        distance: "olympic",
        phase: "build",
        weekly_hours: 10,
        limiter_discipline: "none",
        levels_by_discipline: { natacion: 3, ciclismo: 7, carrera: 7 },
      }),
    );
    expect(withNoneLimiter).toEqual(withoutBonus);
  });

  it("resolveDisciplineHours CON limitador declarado y brecha real desplaza horas hacia la disciplina limitante", () => {
    const baseline = resolveDisciplineHours(
      hoursInput({ modality: "triathlon", distance: "olympic", phase: "build", weekly_hours: 10 }),
    );
    const biased = resolveDisciplineHours(
      hoursInput({
        modality: "triathlon",
        distance: "olympic",
        phase: "build",
        weekly_hours: 10,
        limiter_discipline: "natacion",
        levels_by_discipline: { natacion: 2, ciclismo: 8, carrera: 8 },
      }),
    );
    expect(biased.natacion).toBeGreaterThan(baseline.natacion);
    // El total de horas semanales no cambia - solo se redistribuye entre disciplinas.
    const totalBaseline = baseline.natacion + baseline.ciclismo + baseline.carrera;
    const totalBiased = biased.natacion + biased.ciclismo + biased.carrera;
    expect(totalBiased).toBeCloseTo(totalBaseline, 1);
  });
});

// ---------------------------------------------------------------------------
// resolveLongSessionDuration — el LARGO (sesión firma) escala con la DISTANCIA
// del objetivo, no con el nivel (raíz del veredicto de realismo it13).
// ---------------------------------------------------------------------------

const MIN = 60; // segundos por minuto

function longInput(overrides: Partial<LongSessionInput> = {}): LongSessionInput {
  return {
    modality: "triathlon",
    distance: "olympic",
    discipline: "ciclismo",
    phase: "build",
    ...overrides,
  };
}

describe("resolveLongSessionDuration — el largo escala con la distancia (it13)", () => {
  it("EL HALLAZGO: el rodaje largo crece con la distancia (maratón > olímpico > sprint)", () => {
    const marathon = resolveLongSessionDuration(
      longInput({ modality: "running", distance: "marathon", discipline: "carrera" }),
    );
    const olympic = resolveLongSessionDuration(
      longInput({ modality: "triathlon", distance: "olympic", discipline: "carrera" }),
    );
    const sprint = resolveLongSessionDuration(
      longInput({ modality: "triathlon", distance: "sprint", discipline: "carrera" }),
    );
    expect(marathon).toBeGreaterThan(olympic);
    expect(olympic).toBeGreaterThan(sprint);
  });

  it("la salida larga de bici crece con la distancia (IM > 70.3 > olímpico > sprint)", () => {
    const im = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo" }));
    const half = resolveLongSessionDuration(longInput({ distance: "70.3", discipline: "ciclismo" }));
    const oly = resolveLongSessionDuration(longInput({ distance: "olympic", discipline: "ciclismo" }));
    const sprint = resolveLongSessionDuration(longInput({ distance: "sprint", discipline: "ciclismo" }));
    expect(im).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(oly);
    expect(oly).toBeGreaterThan(sprint);
  });

  it("picos REALISTAS por distancia: IM bici 4-6h, maratón 2.5-3h (doctrina de entrenador)", () => {
    // Pico absoluto = fase build en la semana de mayor rampa (IMPACTO), sin cap de presupuesto.
    const imBike = resolveLongSessionDuration(
      longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", micro_type_factor: 1.18 }),
    );
    const marathon = resolveLongSessionDuration(
      longInput({ modality: "running", distance: "marathon", discipline: "carrera", phase: "build", micro_type_factor: 1.18 }),
    );
    expect(imBike).toBeGreaterThanOrEqual(4 * 60 * MIN); // ≥ 4 h
    expect(imBike).toBeLessThanOrEqual(6 * 60 * MIN); // ≤ 6 h
    expect(marathon).toBeGreaterThanOrEqual(150 * MIN); // ≥ 2.5 h
    expect(marathon).toBeLessThanOrEqual(180 * MIN); // ≤ 3 h
  });

  it("el pico de la distancia es el TECHO absoluto: la rampa nunca lo rebasa", () => {
    const atImpacto = resolveLongSessionDuration(
      longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", micro_type_factor: 1.18 }),
    );
    const overdriven = resolveLongSessionDuration(
      longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", micro_type_factor: 5 }),
    );
    expect(overdriven).toBe(atImpacto); // clampa al pico realista, no crece sin fin
  });

  it("olímpico/sprint quedan por debajo (el techo del catálogo ya bastaba ahí): olímpico bici ≤ 2h", () => {
    const oly = resolveLongSessionDuration(
      longInput({ distance: "olympic", discipline: "ciclismo", phase: "build", micro_type_factor: 1.18 }),
    );
    expect(oly).toBeLessThanOrEqual(120 * MIN);
  });

  it("PROGRESA por bloque: base < build (arranca moderado, sube hacia el pico)", () => {
    const base = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "base" }));
    const build = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "build" }));
    expect(base).toBeLessThan(build);
  });

  it("RECORTA en pico y descarga/taper (baja volumen): taper < peak < build", () => {
    const build = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "build" }));
    const peak = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "peak" }));
    const taper = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "taper" }));
    expect(peak).toBeLessThan(build);
    expect(taper).toBeLessThan(peak);
  });

  it("rampa intra-bloque: IMPACTO ≥ CARGA > REC dentro del mismo bloque", () => {
    const impacto = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", micro_type_factor: 1.18 }));
    const carga = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", micro_type_factor: 1.0 }));
    const rec = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", micro_type_factor: 0.59 }));
    expect(impacto).toBeGreaterThanOrEqual(carga);
    expect(carga).toBeGreaterThan(rec);
  });

  it("CAP por presupuesto: en pocas horas el largo se acorta (no revienta el presupuesto)", () => {
    const ample = resolveLongSessionDuration(
      longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", weekly_discipline_hours: 12, weekly_sessions: 4 }),
    );
    const tight = resolveLongSessionDuration(
      longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", weekly_discipline_hours: 6, weekly_sessions: 4 }),
    );
    expect(tight).toBeLessThan(ample);
    // Nunca > 60% de las horas semanales de la disciplina (deja hueco a las demás sesiones).
    expect(tight).toBeLessThanOrEqual(Math.round(6 * 3600 * 0.6));
  });

  it("SUELO del cap: el largo nunca baja de la sesión media de su semana (barrido 13-oct: 92' en 3 sesiones daban un «largo» de 10')", () => {
    const largo = resolveLongSessionDuration(
      longInput({ distance: "olympic", discipline: "carrera", phase: "base", weekly_discipline_hours: 92 / 60, weekly_sessions: 3 }),
    );
    expect(largo).toBeGreaterThanOrEqual(25 * MIN); // ≥ 92/3 ≈ 30,7' redondeado de entrenador
    expect(largo).toBeLessThanOrEqual(Math.round((92 / 60) * 3600 * 0.6));
    // Y con 75' en 3 sesiones ya no sale 0 (sin largo).
    const antesCero = resolveLongSessionDuration(
      longInput({ distance: "olympic", discipline: "carrera", phase: "base", weekly_discipline_hours: 75 / 60, weekly_sessions: 3 }),
    );
    expect(antesCero).toBeGreaterThan(0);
  });

  it("TECHO del largo: lo de la distancia sin el cap de horas, nunca por debajo del objetivo capado", () => {
    const input = longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", weekly_discipline_hours: 6, weekly_sessions: 4 });
    expect(resolveLongSessionCeiling(input)).toBe(300 * MIN); // = el largo sin presupuesto
    expect(resolveLongSessionCeiling(input)).toBeGreaterThanOrEqual(resolveLongSessionDuration(input));
    expect(resolveLongSessionCeiling(longInput({ modality: "running", distance: "marathon", discipline: "ciclismo" }))).toBe(0);
  });

  it("sin presupuesto declarado escala solo por distancia × progresión (sin cap)", () => {
    const im = resolveLongSessionDuration(longInput({ distance: "ironman", discipline: "ciclismo", phase: "build" }));
    // Pico 330' × fracción build 0.92 = 303,6' → REDONDEO DE ENTRENADOR (banda
    // >120' → múltiplo de 15', lib/workouts/coach-duration.ts): 300', no "304'".
    expect(im).toBe(300 * MIN);
  });

  it("0 para disciplinas sin largo en el evento (natación en duatlón; bici en carrera pura)", () => {
    expect(resolveLongSessionDuration(longInput({ modality: "duathlon", distance: "sprint", discipline: "natacion" }))).toBe(0);
    expect(resolveLongSessionDuration(longInput({ modality: "running", distance: "marathon", discipline: "ciclismo" }))).toBe(0);
    expect(resolveLongSessionDuration(longInput({ modality: "cycling", distance: "custom", discipline: "carrera" }))).toBe(0);
  });

  it("distancias de carrera pura monótonas (5k < 10k < half < marathon < ultra)", () => {
    const d = (distance: EventDistance) =>
      resolveLongSessionDuration(longInput({ modality: "running", distance, discipline: "carrera", phase: "build" }));
    expect(d("5k")).toBeLessThan(d("10k"));
    expect(d("10k")).toBeLessThan(d("half_marathon"));
    expect(d("half_marathon")).toBeLessThan(d("marathon"));
    expect(d("marathon")).toBeLessThan(d("ultra"));
  });

  it("es determinista y devuelve minutos enteros (múltiplos de 60 s)", () => {
    const a = resolveLongSessionDuration(longInput({ distance: "70.3", discipline: "ciclismo", weekly_discipline_hours: 10, weekly_sessions: 4 }));
    const b = resolveLongSessionDuration(longInput({ distance: "70.3", discipline: "ciclismo", weekly_discipline_hours: 10, weekly_sessions: 4 }));
    expect(a).toBe(b);
    expect(a % 60).toBe(0);
  });

  // ── REDONDEO DE ENTRENADOR (petición del coach 2026-08-03: "valores más
  // enteros como 150") — bandas ≤60'→5' · 60-120'→10' · >120'→15' en
  // lib/workouts/coach-duration.ts. Solo bici/carrera; natación intacta. ──────

  it("REDONDEO DE ENTRENADOR: el rodaje largo de maratón en build sale 150' (165×0.92=151,8'), no 152'", () => {
    const marathon = resolveLongSessionDuration(
      longInput({ modality: "running", distance: "marathon", discipline: "carrera", phase: "build" }),
    );
    expect(marathon).toBe(150 * MIN);
  });

  it("bici/carrera caen SIEMPRE en el múltiplo de su banda (5'/10'/15'), en todas las fases", () => {
    const phases = ["base", "build", "peak", "taper", "maintenance", "transition"] as const;
    const cases = [
      { distance: "ironman", discipline: "ciclismo" },
      { distance: "70.3", discipline: "ciclismo" },
      { distance: "olympic", discipline: "carrera" },
      { distance: "sprint", discipline: "carrera" },
    ] as const;
    let evaluadas = 0;
    for (const c of cases) {
      for (const phase of phases) {
        const s = resolveLongSessionDuration(longInput({ ...c, phase }));
        if (s === 0) continue;
        evaluadas += 1;
        const min = s / 60;
        const multiple = min <= 60 ? 5 : min <= 120 ? 10 : 15;
        expect(min % multiple, `${c.discipline} ${c.distance} ${phase} → ${min}'`).toBe(0);
      }
    }
    // El `continue` de arriba es una rama de escape: si todas las
    // combinaciones devolvieran 0 el test pasaría sin una sola aserción, y el
    // "SIEMPRE" del nombre no estaría garantizado por nada.
    expect(evaluadas).toBe(cases.length * phases.length);
  });

  it("NATACIÓN no se toca: conserva el minuto entero crudo de siempre (su redondeo es a piscina, en metros)", () => {
    // Nado puro en build: pico 75' × 0.92 = 69' — 69 NO es múltiplo de 5:
    // prueba de que la política de bici/carrera no se le aplica.
    const swim = resolveLongSessionDuration(
      longInput({ modality: "swimming", distance: "custom", discipline: "natacion", phase: "build" }),
    );
    expect(swim).toBe(69 * MIN);
  });

  it("el redondeo al alza NUNCA revienta el cap de presupuesto: cae al múltiplo por debajo del cap", () => {
    // IM bici build sin cap = 303,6'. Con 6,2 h semanales y 3 sesiones el cap
    // es byShare = 6,2×60×0,6 = 223,2' (byBudget 292'). El más cercano de
    // 223,2' sería 225' (> cap): debe caer a 210' (múltiplo de 15' ≤ cap).
    const s = resolveLongSessionDuration(
      longInput({ distance: "ironman", discipline: "ciclismo", phase: "build", weekly_discipline_hours: 6.2, weekly_sessions: 3 }),
    );
    expect(s).toBe(210 * MIN);
    expect(s).toBeLessThanOrEqual(6.2 * 3600 * 0.6);
  });
});

describe("resolveEffectiveLimiterDiscipline — increment 2: override por-mesociclo (BD) vs limitador declarado del atleta", () => {
  it("sin override (null/undefined) -> usa el declarado del atleta", () => {
    expect(resolveEffectiveLimiterDiscipline(null, "natacion")).toBe("natacion");
    expect(resolveEffectiveLimiterDiscipline(undefined, "ciclismo")).toBe("ciclismo");
  });

  it("con override -> gana sobre el declarado (el coach prioriza OTRA disciplina para este bloque)", () => {
    expect(resolveEffectiveLimiterDiscipline("carrera", "natacion")).toBe("carrera");
  });

  it("sin override y sin declarado (\"none\"/null) -> \"none\"", () => {
    expect(resolveEffectiveLimiterDiscipline(null, "none")).toBe("none");
    expect(resolveEffectiveLimiterDiscipline(undefined, null)).toBe("none");
    expect(resolveEffectiveLimiterDiscipline(undefined, undefined)).toBe("none");
  });

  it("override presente incluso sin limitador declarado (el bloque puede priorizar sin que el atleta tenga limitador de perfil)", () => {
    expect(resolveEffectiveLimiterDiscipline("natacion", "none")).toBe("natacion");
    expect(resolveEffectiveLimiterDiscipline("natacion", null)).toBe("natacion");
  });

  it("nunca devuelve null/undefined -- siempre Discipline | \"none\" (contrato de computeGapNormalizado)", () => {
    const cases: Array<[Parameters<typeof resolveEffectiveLimiterDiscipline>[0], Parameters<typeof resolveEffectiveLimiterDiscipline>[1]]> = [
      [null, null],
      [undefined, undefined],
      [null, "none"],
      ["ciclismo", "natacion"],
    ];
    for (const [override, declared] of cases) {
      const result = resolveEffectiveLimiterDiscipline(override, declared);
      expect(result === "none" || result === "natacion" || result === "ciclismo" || result === "carrera").toBe(true);
    }
  });
});

describe("availableDaysOrAssumed (días entrenables asumidos)", () => {
  it("días declarados → se devuelven tal cual", () => {
    expect(availableDaysOrAssumed([2, 4, 6])).toEqual([2, 4, 6]);
  });

  it("null/undefined/vacío → los 7 asumidos", () => {
    expect(availableDaysOrAssumed(null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(availableDaysOrAssumed(undefined)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(availableDaysOrAssumed([])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("devuelve una COPIA: mutar el resultado no toca la constante", () => {
    const a = availableDaysOrAssumed(null);
    a.push(99);
    expect(availableDaysOrAssumed(null)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([...ASSUMED_AVAILABLE_DAYS]).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("el cap de agenda con días asumidos usa capacidad 14, no 0", () => {
    // Es la razón de ser del aviso: asumir 7 ensancha el tope de sesiones.
    const dias = availableDaysOrAssumed(null).length;
    const out = capSessionsByDays({ natacion: 5, ciclismo: 5, carrera: 5 }, dias, 2);
    expect(out.natacion + out.ciclismo + out.carrera).toBe(14);
  });
});

describe("timeShareFor / phaseVolumeFactor (lectura pública del modelo de horas)", () => {
  it("reparte el 100% del tiempo en cada modalidad", () => {
    for (const modality of ["triathlon", "running", "cycling", "swimming", "duathlon"] as const) {
      for (const phase of ["base", "build", "peak", "taper", "maintenance", "transition"] as const) {
        const s = timeShareFor(modality, "sprint", phase);
        expect(s.natacion + s.ciclismo + s.carrera).toBeCloseTo(1, 10);
      }
    }
    expect(timeShareFor("duathlon", "sprint", "base")).toEqual({ natacion: 0, ciclismo: 0.55, carrera: 0.45 });
  });

  it("es la misma cuenta que resolveDisciplineHours sin limitador", () => {
    for (const phase of ["base", "build", "peak", "taper", "maintenance", "transition"] as const) {
      const h = resolveDisciplineHours({ modality: "triathlon", distance: "70.3", phase, weekly_hours: 10 });
      const s = timeShareFor("triathlon", "70.3", phase);
      const f = phaseVolumeFactor(phase);
      expect(h.ciclismo).toBeCloseTo(10 * f * s.ciclismo, 2);
      expect(h.natacion).toBeCloseTo(10 * f * s.natacion, 2);
    }
  });
});
