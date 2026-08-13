import { describe, it, expect } from "vitest";

import {
  composeDisciplineIntentHooks,
  qualityEmphasisFreqFactor,
  QUALITY_EMPHASIS_FREQ_FACTOR,
} from "./discipline-intent-bias";
import type { BlockDisciplineIntent } from "./discipline-intent";
import {
  computeZoneDistribution,
  disciplineQualityFreqFactor,
  disciplineZoneBiasFactor,
  type FotoFillWeekInput,
} from "./foto-fill";

const ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"];
const DISCIPLINES = ["natacion", "ciclismo", "carrera"];

function intent(
  disciplineCode: BlockDisciplineIntent["disciplineCode"],
  qualityEmphasis: number,
  qualityBand: BlockDisciplineIntent["qualityBand"] = null,
): BlockDisciplineIntent {
  return { disciplineCode, intentText: null, qualityEmphasis, qualityBand };
}

/** Un mesociclo ("M1") con 1 microciclo ("w1"). */
const MICRO_TO_MESO = new Map([["w1", "M1"]]);

describe("qualityEmphasisFreqFactor (§2.4 — las magnitudes son contrato)", () => {
  it("mapea −2..+2 exactamente como dice la spec", () => {
    expect(QUALITY_EMPHASIS_FREQ_FACTOR[-2]).toBe(0.35);
    expect(QUALITY_EMPHASIS_FREQ_FACTOR[-1]).toBe(0.7);
    expect(QUALITY_EMPHASIS_FREQ_FACTOR[0]).toBe(1);
    expect(QUALITY_EMPHASIS_FREQ_FACTOR[1]).toBe(1.35);
    expect(QUALITY_EMPHASIS_FREQ_FACTOR[2]).toBe(1.7);
  });

  it("es monótona creciente (más énfasis nunca da menos calidad)", () => {
    const factors = [-2, -1, 0, 1, 2].map(qualityEmphasisFreqFactor);
    for (let i = 1; i < factors.length; i += 1) {
      expect(factors[i]!).toBeGreaterThan(factors[i - 1]!);
    }
  });

  it("null / NaN / fuera de rango → 1 (neutro, nunca rompe el reparto)", () => {
    expect(qualityEmphasisFreqFactor(null)).toBe(1);
    expect(qualityEmphasisFreqFactor(undefined)).toBe(1);
    expect(qualityEmphasisFreqFactor(Number.NaN)).toBe(1);
    expect(qualityEmphasisFreqFactor(7)).toBe(1);
  });
});

describe("composeDisciplineIntentHooks — SIN intención es la doctrina, punto", () => {
  it("mapa vacío → devuelve LOS MISMOS defaults de doctrina (identidad, no coincidencia)", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map(),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    expect(hooks.disciplineZoneBias).toBe(disciplineZoneBiasFactor);
    expect(hooks.disciplineQualityFreq).toBe(disciplineQualityFreqFactor);
  });

  it("una disciplina SIN fila conserva su doctrina aunque otra del bloque sí declare", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("carrera", 2, "high")]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    for (const d of ["natacion", "ciclismo"]) {
      expect(hooks.disciplineQualityFreq(d, "w1")).toBe(disciplineQualityFreqFactor(d));
      for (const z of ZONES) {
        expect(hooks.disciplineZoneBias(d, z, "w1")).toBe(disciplineZoneBiasFactor(d, z));
      }
    }
  });

  it("sin microcycleId (llamador antiguo) → doctrina intacta: el 3er argumento es opcional de verdad", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("carrera", -2, "mid")]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    expect(hooks.disciplineQualityFreq("carrera")).toBe(disciplineQualityFreqFactor("carrera"));
    expect(hooks.disciplineZoneBias("carrera", "Z4")).toBe(disciplineZoneBiasFactor("carrera", "Z4"));
  });

  it("un microciclo de OTRO mesociclo no hereda la intención del bloque vecino", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("carrera", 2)]]]),
      microcycleToMesocycle: new Map([
        ["w1", "M1"],
        ["w9", "M2"],
      ]),
    });
    expect(hooks.disciplineQualityFreq("carrera", "w1")).toBeGreaterThan(
      hooks.disciplineQualityFreq("carrera", "w9"),
    );
    expect(hooks.disciplineQualityFreq("carrera", "w9")).toBe(disciplineQualityFreqFactor("carrera"));
  });

  it("gimnasio no participa en la rejilla: su fila no altera a nadie", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("gimnasio", 2, "high")]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    for (const d of DISCIPLINES) {
      expect(hooks.disciplineQualityFreq(d, "w1")).toBe(disciplineQualityFreqFactor(d));
    }
  });
});

describe("composeDisciplineIntentHooks — CON intención compone doctrina × factor", () => {
  it("el énfasis multiplica la FRECUENCIA de calidad sobre la doctrina de esa disciplina", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("carrera", 2), intent("natacion", -2)]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    expect(hooks.disciplineQualityFreq("carrera", "w1")).toBeCloseTo(
      disciplineQualityFreqFactor("carrera") * 1.7,
      10,
    );
    expect(hooks.disciplineQualityFreq("natacion", "w1")).toBeCloseTo(
      disciplineQualityFreqFactor("natacion") * 0.35,
      10,
    );
  });

  it("la BANDA solo toca su banda (mid = Z3/Z4, high = Z5+); Z1/Z2 nunca se mueven", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("ciclismo", 0, "high")]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    const ratio = (z: string) =>
      hooks.disciplineZoneBias("ciclismo", z, "w1") / disciplineZoneBiasFactor("ciclismo", z);
    expect(ratio("Z1")).toBeCloseTo(1, 10);
    expect(ratio("Z2")).toBeCloseTo(1, 10);
    expect(ratio("Z3")).toBeCloseTo(1, 10);
    expect(ratio("Z4")).toBeCloseTo(1, 10);
    expect(ratio("Z5")).toBeGreaterThan(1);
    expect(ratio("Z6")).toBeGreaterThan(1);
  });

  it("banda mid mueve Z3/Z4 y deja quieta la alta (el eje es de TIPO, no de cantidad)", () => {
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("ciclismo", 0, "mid")]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    const ratio = (z: string) =>
      hooks.disciplineZoneBias("ciclismo", z, "w1") / disciplineZoneBiasFactor("ciclismo", z);
    expect(ratio("Z3")).toBeGreaterThan(1);
    expect(ratio("Z4")).toBeGreaterThan(1);
    expect(ratio("Z5")).toBeCloseTo(1, 10);
    // La banda NO cambia CUÁNTA calidad hay: eso es el énfasis.
    expect(hooks.disciplineQualityFreq("ciclismo", "w1")).toBe(disciplineQualityFreqFactor("ciclismo"));
  });
});

// ---------------------------------------------------------------------------
// El reparto de verdad: computeZoneDistribution con los hooks compuestos
// ---------------------------------------------------------------------------

const BUILD_TARGETS = [
  { zone_code: "Z1", target_pct: 15 },
  { zone_code: "Z2", target_pct: 50 },
  { zone_code: "Z3", target_pct: 10 },
  { zone_code: "Z4", target_pct: 15 },
  { zone_code: "Z5", target_pct: 7 },
  { zone_code: "Z6", target_pct: 3 },
];

function buildWeek(sessions: number): FotoFillWeekInput {
  return {
    microcycle_id: "w1",
    microcycle_type: "CARGA",
    phase: "build",
    zone_targets: BUILD_TARGETS,
    planned_sessions_by_discipline: Object.fromEntries(DISCIPLINES.map((d) => [d, sessions])),
  };
}

/** Agenda holgada a propósito: el cap de duras no debe enmascarar el efecto. */
const WIDE_OPTIONS = {
  disciplines: DISCIPLINES,
  availableDaysCount: 7,
  longDayReservations: 0,
  distanceBand: "long" as const,
};

function hardSessions(
  cells: ReturnType<typeof computeZoneDistribution>,
  discipline: string,
): number {
  return cells
    .filter((c) => c.discipline_code === discipline && /^Z[4-8]$/.test(c.zone_code))
    .reduce((a, c) => a + c.sessions, 0);
}

function withIntent(rows: BlockDisciplineIntent[], sessions: number) {
  const hooks = composeDisciplineIntentHooks({
    intentsByMesocycle: new Map([["M1", rows]]),
    microcycleToMesocycle: MICRO_TO_MESO,
  });
  return computeZoneDistribution([buildWeek(sessions)], {
    ...WIDE_OPTIONS,
    disciplineZoneBias: hooks.disciplineZoneBias,
    disciplineQualityFreq: hooks.disciplineQualityFreq,
  });
}

describe("La intención MUEVE el reparto (Fase 2c — el efecto que faltaba)", () => {
  // ── RE-BASE FASE 3 — el PUNTO de partida se movió, el efecto no ───────────
  // Los enteros de estos dos tests estaban calibrados contra el redondeo de
  // `qualitySessionCount` CUANDO el reparto declarado entraba como un booleano.
  // Ahora entra como cantidad, y este fixture declara un 35 % de calidad en
  // build — el doble de lo que declara el reparto de referencia (17 %) — así que
  // la línea base sube de 1 dura a 2. Las magnitudes de
  // `QUALITY_EMPHASIS_FREQ_FACTOR` NO se han tocado: son doctrina del entrenador
  // y recalibrarlas es suyo, no de este cambio. Lo que estos tests garantizan —
  // que el énfasis MUEVE, y en la dirección declarada— sigue exactamente igual.
  // `quality_emphasis` gobierna `nQuality`, que es la bolsa de CALIDAD (Z3+).
  // Se mide sobre Z3+ y no sobre Z4+ porque desde Fase 3 el % declarado decide
  // en qué zona cae la sesión que se añade: aquí el fixture da a Z3 un 10 % y la
  // tercera plaza aterriza en tempo, no en umbral. El lever hizo su trabajo —
  // una sesión de calidad más— y en qué zona cae lo dice el reparto, que es
  // exactamente el reparto de responsabilidades que persigue esta fase.
  const qualitySessions = (
    cells: ReturnType<typeof computeZoneDistribution>,
    discipline: string,
  ): number =>
    cells
      .filter((c) => c.discipline_code === discipline && /^Z[3-8]$/.test(c.zone_code))
      .reduce((a, c) => a + c.sessions, 0);

  it("4 sesiones/sem en build: la carrera sube una sesión de calidad con +2 (calibración de §2.4)", () => {
    const base = computeZoneDistribution([buildWeek(4)], WIDE_OPTIONS);
    const boosted = withIntent([intent("carrera", 2)], 4);
    expect(qualitySessions(base, "carrera")).toBe(2);
    expect(qualitySessions(boosted, "carrera")).toBe(3);
  });

  it("4 sesiones/sem en build: el ciclismo baja una dura con −2 (calibración de §2.4)", () => {
    const base = computeZoneDistribution([buildWeek(4)], WIDE_OPTIONS);
    const cut = withIntent([intent("ciclismo", -2)], 4);
    expect(hardSessions(base, "ciclismo")).toBe(2);
    expect(hardSessions(cut, "ciclismo")).toBe(1);
  });

  it("con 6 sesiones/sem el −2 NO llega a cero — y la UI no debe decir 'sin calidad'", () => {
    const cut = withIntent([intent("carrera", -2)], 6);
    expect(hardSessions(cut, "carrera")).toBeGreaterThan(0);
  });

  it("es monótono: −2 ≤ −1 ≤ 0 ≤ +1 ≤ +2 duras para la misma disciplina y semana", () => {
    const counts = [-2, -1, 0, 1, 2].map((e) =>
      hardSessions(withIntent([intent("natacion", e)], 6), "natacion"),
    );
    for (let i = 1; i < counts.length; i += 1) {
      expect(counts[i]!).toBeGreaterThanOrEqual(counts[i - 1]!);
    }
    expect(counts[4]!).toBeGreaterThan(counts[0]!);
  });

  it("mover UNA disciplina no mueve a las otras (el énfasis es por disciplina, no del bloque)", () => {
    const base = computeZoneDistribution([buildWeek(5)], WIDE_OPTIONS);
    const only = withIntent([intent("carrera", 2)], 5);
    const shape = (cells: ReturnType<typeof computeZoneDistribution>, d: string) =>
      cells
        .filter((c) => c.discipline_code === d)
        .map((c) => `${c.zone_code}=${c.sessions}`)
        .sort();
    expect(shape(only, "natacion")).toEqual(shape(base, "natacion"));
    expect(shape(only, "ciclismo")).toEqual(shape(base, "ciclismo"));
    expect(shape(only, "carrera")).not.toEqual(shape(base, "carrera"));
  });

  it("el énfasis NO inventa calidad donde la metodología no la abre (0 zonas Z3+ → 0 duras)", () => {
    const aerobicOnly: FotoFillWeekInput = {
      microcycle_id: "w1",
      microcycle_type: "CARGA",
      phase: "base",
      zone_targets: [
        { zone_code: "Z1", target_pct: 40 },
        { zone_code: "Z2", target_pct: 60 },
      ],
      planned_sessions_by_discipline: { natacion: 5, ciclismo: 5, carrera: 5 },
    };
    const hooks = composeDisciplineIntentHooks({
      intentsByMesocycle: new Map([["M1", [intent("carrera", 2, "high")]]]),
      microcycleToMesocycle: MICRO_TO_MESO,
    });
    const cells = computeZoneDistribution([aerobicOnly], {
      ...WIDE_OPTIONS,
      disciplineZoneBias: hooks.disciplineZoneBias,
      disciplineQualityFreq: hooks.disciplineQualityFreq,
    });
    expect(hardSessions(cells, "carrera")).toBe(0);
    expect(cells.every((c) => c.zone_code === "Z1" || c.zone_code === "Z2")).toBe(true);
  });
});
