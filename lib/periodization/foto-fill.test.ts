import { describe, it, expect } from "vitest";

import {
  allocateByWeights,
  computeZoneDistribution,
  DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE,
  MICROCYCLE_TYPE_FACTORS,
  microcycleTypeZoneWeightFactor,
  modulateZoneTargetsByType,
  disciplineZoneBiasFactor,
  disciplineQualityFreqFactor,
  type FotoFillWeekInput,
} from "./foto-fill";

describe("modulateZoneTargetsByType (fila de zonas por tipo de semana, P2 it02)", () => {
  const phaseMix = [
    { zone_code: "Z1", target_pct: 14 },
    { zone_code: "Z2", target_pct: 46 },
    { zone_code: "Z3", target_pct: 15 },
    { zone_code: "Z4", target_pct: 15 },
    { zone_code: "Z6", target_pct: 10 },
  ];
  const sumOf = (rows: Array<{ target_pct: number }>) => rows.reduce((a, r) => a + r.target_pct, 0);
  const lowOf = (rows: Array<{ zone_code: string; target_pct: number }>) =>
    rows.filter((r) => r.zone_code === "Z1" || r.zone_code === "Z2").reduce((a, r) => a + r.target_pct, 0);
  const highOf = (rows: Array<{ zone_code: string; target_pct: number }>) =>
    rows.filter((r) => /^Z[5-8]$/.test(r.zone_code)).reduce((a, r) => a + r.target_pct, 0);

  it("CARGA y null no modulan (fase = referencia)", () => {
    expect(modulateZoneTargetsByType(phaseMix, "CARGA")).toEqual(phaseMix);
    expect(modulateZoneTargetsByType(phaseMix, null)).toEqual(phaseMix);
  });

  it("REC recorta el AERÓBICO y sube el peso relativo de la calidad (P8), y renormaliza a 100", () => {
    // ANTES este test exigía lo contrario (más baja, menos alta). La doctrina
    // MEDIDA sobre 2 años del entrenador (P8, metodologia-destilada.md) dice que
    // en descarga cae el volumen aeróbico y se conservan los estímulos de
    // calidad → el % de tiempo en zonas altas SUBE (+2,6pp de media).
    const rec = modulateZoneTargetsByType(phaseMix, "REC");
    expect(sumOf(rec)).toBeCloseTo(100, 0);
    expect(lowOf(rec)).toBeLessThan(lowOf(phaseMix));
    expect(highOf(rec)).toBeGreaterThan(highOf(phaseMix));
  });

  it("RECU (descarga TOTAL, excepción tipo Navidad) sí empuja a fácil y retira el HIT", () => {
    const recu = modulateZoneTargetsByType(phaseMix, "RECU");
    expect(sumOf(recu)).toBeCloseTo(100, 0);
    expect(lowOf(recu)).toBeGreaterThan(lowOf(phaseMix));
    expect(highOf(recu)).toBeLessThan(highOf(phaseMix));
  });

  it("IMPACTO sube la banda alta (calidad del pico) y suma 100", () => {
    const imp = modulateZoneTargetsByType(phaseMix, "IMPACTO");
    expect(sumOf(imp)).toBeCloseTo(100, 0);
    expect(highOf(imp)).toBeGreaterThan(highOf(phaseMix));
  });

  it("respeta ediciones del coach (algún is_manual_override → sin cambio)", () => {
    const edited = [
      { zone_code: "Z1", target_pct: 50, is_manual_override: true },
      { zone_code: "Z4", target_pct: 50, is_manual_override: false },
    ];
    expect(modulateZoneTargetsByType(edited, "REC")).toEqual(edited);
  });
});

// ─── microcycleTypeZoneWeightFactor (diferenciación de zonas por semana) ────

describe("microcycleTypeZoneWeightFactor", () => {
  it("CARGA y null no sesgan (1.0)", () => {
    expect(microcycleTypeZoneWeightFactor("CARGA", "Z5")).toBe(1);
    expect(microcycleTypeZoneWeightFactor(null, "Z5")).toBe(1);
  });

  it("REC recorta el aeróbico y NO aplasta la calidad (P8)", () => {
    // Invertido respecto a la doctrina vieja: el recorte de una descarga cae en
    // Z1/Z2, y Z4+ conserva (de hecho sube) su peso relativo.
    expect(microcycleTypeZoneWeightFactor("REC", "Z1")).toBeLessThan(1);
    expect(microcycleTypeZoneWeightFactor("REC", "Z4")).toBeGreaterThan(1);
    expect(microcycleTypeZoneWeightFactor("REC", "Z5")).toBeGreaterThan(1);
  });

  it("RECU sí retira el HIT (descarga total — la excepción, no el defecto)", () => {
    expect(microcycleTypeZoneWeightFactor("RECU", "Z1")).toBeGreaterThan(1);
    expect(microcycleTypeZoneWeightFactor("RECU", "Z5")).toBeLessThan(0.6);
  });

  it("IMPACTO sube la zona alta", () => {
    expect(microcycleTypeZoneWeightFactor("IMPACTO", "Z5")).toBeGreaterThan(1);
    expect(microcycleTypeZoneWeightFactor("IMPACTO", "Z1")).toBeLessThan(1);
  });

  it("una REC recorta VOLUMEN pero conserva la calidad; la IMPACTO sigue siendo la de más calidad", () => {
    const zones = [
      { zone_code: "Z1", target_pct: 40 },
      { zone_code: "Z2", target_pct: 30 },
      { zone_code: "Z4", target_pct: 20 },
      { zone_code: "Z5", target_pct: 10 },
    ];
    const mk = (type: string): FotoFillWeekInput => ({
      microcycle_id: `mc-${type}`,
      microcycle_type: type,
      zone_targets: zones,
    });
    const cells = computeZoneDistribution([mk("REC"), mk("IMPACTO")], {
      disciplines: ["ciclismo"],
      baselineWeeklySessions: { ciclismo: 6 },
    });
    const sum = (mcId: string, zs: string[]) =>
      cells
        .filter((c) => c.microcycle_id === mcId && zs.includes(c.zone_code))
        .reduce((a, c) => a + c.sessions, 0);
    const total = (mcId: string) => sum(mcId, ["Z1", "Z2", "Z4", "Z5"]);
    // ANTES: `expect(sum("mc-REC", ["Z4","Z5"])).toBe(0)` — el motor dejaba la
    // descarga literalmente SIN una sola sesión dura. P8: en 10 de 11 semanas de
    // descarga el entrenador sigue prescribiendo Z4+.
    expect(sum("mc-REC", ["Z4", "Z5"])).toBeGreaterThanOrEqual(1);
    // Lo que sí recorta la REC es el VOLUMEN...
    expect(total("mc-REC")).toBeLessThan(total("mc-IMPACTO"));
    // ...y la semana de impacto sigue siendo la que más calidad acumula.
    expect(sum("mc-IMPACTO", ["Z4", "Z5"])).toBeGreaterThan(sum("mc-REC", ["Z4", "Z5"]));
  });
});

// ─── P8: la descarga recorta volumen aeróbico y conserva la calidad ─────────

/**
 * Calibración contra la doctrina MEDIDA sobre 2 años del entrenador destinatario
 * (docs/specs/importacion-historico-coach/metodologia-destilada.md, P8). En sus
 * 11 semanas de descarga:
 *     volumen total ×0,67 · nº de sesiones de calidad ×0,94-1,04 ·
 *     horas EN calidad ×0,84-0,93 · horas SIN calidad ×0,55-0,62
 * En 10 de 11 sigue prescribiendo Z4+ y el % de tiempo en zonas altas SUBE.
 *
 * ANTES de este cambio el motor hacía lo CONTRARIO (medido con este mismo
 * escenario): sesiones Z4+ ×0,00 (¡la descarga se quedaba sin una sola sesión
 * dura!), aeróbico ×0,86, horas en Z4+ ×0,26 y el % de tiempo en Z4+ caía
 * −8,1pp. El recorte entero caía sobre la calidad, que es justo lo que el
 * entrenador NO hace.
 */
describe("P8 — la descarga recorta volumen AERÓBICO, no calidad (doctrina medida)", () => {
  const ZONES = [
    { zone_code: "Z1", target_pct: 20 },
    { zone_code: "Z2", target_pct: 55 },
    { zone_code: "Z3", target_pct: 8 },
    { zone_code: "Z4", target_pct: 10 },
    { zone_code: "Z5", target_pct: 5 },
    { zone_code: "Z6", target_pct: 2 },
  ];
  const DISC = ["natacion", "ciclismo", "carrera"];
  const BASELINE = { natacion: 3, ciclismo: 3, carrera: 4 };

  /** Foto + % de tiempo modulado de una semana de tipo `type` en fase build. */
  const snapshot = (type: string) => {
    const cells = computeZoneDistribution(
      [{ microcycle_id: `mc-${type}`, microcycle_type: type, phase: "build", zone_targets: ZONES }],
      { disciplines: DISC, baselineWeeklySessions: BASELINE, availableDaysCount: 6 },
    );
    const sessions = (pred: (z: string) => boolean) =>
      cells.filter((c) => pred(c.zone_code)).reduce((a, c) => a + c.sessions, 0);
    const pct = modulateZoneTargetsByType(ZONES, type);
    const pctOf = (pred: (z: string) => boolean) =>
      pct.filter((r) => pred(r.zone_code)).reduce((a, r) => a + r.target_pct, 0);
    const isHard = (z: string) => /^Z[4-8]$/.test(z);
    const isAerobic = (z: string) => z === "Z1" || z === "Z2";
    const vol = MICROCYCLE_TYPE_FACTORS[type] ?? 1;
    return {
      hardSessions: sessions(isHard),
      aerobicSessions: sessions(isAerobic),
      vol,
      // horas ≈ volumen semanal × share de la banda
      hardHours: vol * pctOf(isHard),
      aerobicHours: vol * pctOf(isAerobic),
      pctHard: pctOf(isHard),
    };
  };

  const carga = snapshot("CARGA");
  const rec = snapshot("REC");
  const recu = snapshot("RECU");

  it("el volumen total cae ×0,67 (no ×0,5: la descarga del coach es menos profunda)", () => {
    expect(rec.vol / carga.vol).toBeCloseTo(0.67, 2);
  });

  it("el NÚMERO de sesiones de calidad (Z4+) se CONSERVA (×0,94-1,04)", () => {
    expect(carga.hardSessions).toBeGreaterThan(0);
    const ratio = rec.hardSessions / carga.hardSessions;
    expect(ratio).toBeGreaterThanOrEqual(0.9);
    expect(ratio).toBeLessThanOrEqual(1.1);
  });

  it("el recorte cae sobre las sesiones AERÓBICAS", () => {
    expect(rec.aerobicSessions / carga.aerobicSessions).toBeLessThan(
      rec.hardSessions / carga.hardSessions,
    );
  });

  it("horas EN calidad ×0,84-0,93 y horas SIN calidad ×0,55-0,62", () => {
    const hq = rec.hardHours / carga.hardHours;
    const ha = rec.aerobicHours / carga.aerobicHours;
    expect(hq).toBeGreaterThanOrEqual(0.84);
    expect(hq).toBeLessThanOrEqual(0.93);
    expect(ha).toBeGreaterThanOrEqual(0.55);
    expect(ha).toBeLessThanOrEqual(0.62);
  });

  it("el % de tiempo en zonas altas SUBE en la descarga (validación cruzada del histórico)", () => {
    expect(rec.pctHard).toBeGreaterThan(carga.pctHard);
  });

  it("RECU sigue siendo la DESCARGA TOTAL: la excepción que sí baja la calidad", () => {
    expect(recu.hardSessions).toBeLessThan(rec.hardSessions);
    expect(recu.pctHard).toBeLessThan(carga.pctHard);
    expect(recu.vol).toBeLessThan(rec.vol);
  });
});

// ─── disciplineZoneBiasFactor (énfasis por disciplina) ──────────────────────

describe("disciplineZoneBiasFactor", () => {
  it("el ciclismo carga el Z2 (endurance) más que la carrera", () => {
    expect(disciplineZoneBiasFactor("ciclismo", "Z2")).toBeGreaterThan(
      disciplineZoneBiasFactor("carrera", "Z2"),
    );
  });

  it("la carrera enfatiza el umbral (Z3/Z4) más que la natación", () => {
    expect(disciplineZoneBiasFactor("carrera", "Z4")).toBeGreaterThan(
      disciplineZoneBiasFactor("natacion", "Z4"),
    );
  });

  it("la carrera RECORTA la banda alta (VO2/anaeróbico) por impacto, más que el ciclismo", () => {
    // Evidencia (Andersen 2022, Coratella 2024): la carrera dosifica el Z5+; el
    // ciclismo es neutro en la capa disciplina (la distancia modula su banda alta).
    expect(disciplineZoneBiasFactor("carrera", "Z6")).toBeLessThan(1);
    expect(disciplineZoneBiasFactor("carrera", "Z6")).toBeLessThan(
      disciplineZoneBiasFactor("ciclismo", "Z6"),
    );
  });

  it("disciplina desconocida no sesga (1.0 neutro)", () => {
    expect(disciplineZoneBiasFactor("triatlon-x", "Z2")).toBe(1);
    expect(disciplineZoneBiasFactor("triatlon-x", "Z5")).toBe(1);
  });
});

describe("disciplineQualityFreqFactor (frecuencia de calidad por disciplina)", () => {
  it("la carrera admite MENOS frecuencia de calidad que la natación (impacto vs bajo coste)", () => {
    expect(disciplineQualityFreqFactor("carrera")).toBeLessThan(
      disciplineQualityFreqFactor("natacion"),
    );
    expect(disciplineQualityFreqFactor("carrera")).toBeLessThan(1);
    expect(disciplineQualityFreqFactor("natacion")).toBeGreaterThan(1);
  });

  it("disciplina desconocida no sesga (1.0)", () => {
    expect(disciplineQualityFreqFactor("triatlon-x")).toBe(1);
  });
});

describe("computeZoneDistribution - diferenciación por disciplina", () => {
  const wk = (): FotoFillWeekInput => ({
    microcycle_id: "mc",
    microcycle_type: "CARGA",
    zone_targets: [
      { zone_code: "Z1", target_pct: 40 },
      { zone_code: "Z2", target_pct: 40 },
      { zone_code: "Z4", target_pct: 20 },
    ],
  });
  const sessOf = (cells: ReturnType<typeof computeZoneDistribution>, d: string, z: string) =>
    cells.find((c) => c.discipline_code === d && c.zone_code === z)?.sessions ?? 0;
  const aerobicOf = (cells: ReturnType<typeof computeZoneDistribution>, d: string) =>
    sessOf(cells, d, "Z1") + sessOf(cells, d, "Z2");

  it("el ciclismo hace MÁS calidad (Z4) que la carrera; la carrera hace MÁS aeróbico total", () => {
    const cells = computeZoneDistribution([wk()], {
      disciplines: ["ciclismo", "carrera"],
      baselineWeeklySessions: { ciclismo: 12, carrera: 12 },
    });
    // Lever de frecuencia: la carrera se protege del impacto → menos calidad.
    expect(sessOf(cells, "ciclismo", "Z4")).toBeGreaterThan(sessOf(cells, "carrera", "Z4"));
    // ...y por tanto acumula más volumen aeróbico.
    expect(aerobicOf(cells, "carrera")).toBeGreaterThan(aerobicOf(cells, "ciclismo"));
  });

  it("dentro del aeróbico, el ciclismo pesa MÁS hacia Z2 que la carrera (Z2:Z1)", () => {
    const cells = computeZoneDistribution([wk()], {
      disciplines: ["ciclismo", "carrera"],
      baselineWeeklySessions: { ciclismo: 12, carrera: 12 },
    });
    const ratio = (d: string) =>
      sessOf(cells, d, "Z2") / Math.max(1, sessOf(cells, d, "Z1"));
    expect(ratio("ciclismo")).toBeGreaterThan(ratio("carrera"));
  });

  it("se puede desactivar (ambos levers a () => 1) → misma forma por disciplina", () => {
    // 8+8 sesiones → 2 duras/disciplina (4 total ≤ cap 7−2=5): el cap de duras
    // no interviene y la única fuente de asimetría serían los levers.
    const cells = computeZoneDistribution([wk()], {
      disciplines: ["ciclismo", "carrera"],
      baselineWeeklySessions: { ciclismo: 8, carrera: 8 },
      disciplineZoneBias: () => 1,
      disciplineQualityFreq: () => 1,
    });
    const shape = (d: string) =>
      ["Z1", "Z2", "Z4"].map((z) => sessOf(cells, d, z));
    expect(shape("ciclismo")).toEqual(shape("carrera"));
  });
});

// ─── cobertura mínima de zonas (anti-monocultivo, P1 it01) ─────────────────

describe("computeZoneDistribution - cobertura mínima", () => {
  it("Z2 con % relevante SIEMPRE recibe ≥1 sesión (la base no desaparece)", () => {
    // it01: Z2=44% del tiempo y 0 sesiones Z2 (todo el aeróbico a Z1).
    const cells = computeZoneDistribution(
      [
        {
          microcycle_id: "mc",
          microcycle_type: "CARGA",
          phase: "peak",
          zone_targets: [
            { zone_code: "Z1", target_pct: 18 },
            { zone_code: "Z2", target_pct: 44 },
            { zone_code: "Z4", target_pct: 10 },
            { zone_code: "Z5", target_pct: 4 },
            { zone_code: "Z6", target_pct: 4 },
          ],
        },
      ],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 5 } },
    );
    const z2 = cells.find((c) => c.zone_code === "Z2")?.sessions ?? 0;
    expect(z2).toBeGreaterThanOrEqual(1);
  });

  it("la calidad CUBRE zonas activas antes de concentrar (no 3×Z6 con Z4 activa)", () => {
    const cells = computeZoneDistribution(
      [
        {
          microcycle_id: "mc",
          microcycle_type: "IMPACTO",
          phase: "peak",
          zone_targets: [
            { zone_code: "Z1", target_pct: 30 },
            { zone_code: "Z2", target_pct: 40 },
            { zone_code: "Z4", target_pct: 15 },
            { zone_code: "Z6", target_pct: 15 },
          ],
        },
      ],
      { disciplines: ["natacion"], baselineWeeklySessions: { natacion: 8 } },
    );
    const z4 = cells.find((c) => c.zone_code === "Z4")?.sessions ?? 0;
    const z6 = cells.find((c) => c.zone_code === "Z6")?.sessions ?? 0;
    // Con ≥2 sesiones de calidad y dos zonas activas, ambas quedan cubiertas.
    expect(z4).toBeGreaterThanOrEqual(1);
    expect(z6).toBeGreaterThanOrEqual(1);
  });
});

// ─── opener en el taper (race-week, P2 it02) ────────────────────────────────

describe("computeZoneDistribution - opener en el taper", () => {
  const taperWk = (sessions: number): FotoFillWeekInput => ({
    microcycle_id: "mc",
    microcycle_type: "AJUSTE",
    phase: "taper",
    zone_targets: [
      { zone_code: "Z1", target_pct: 23 },
      { zone_code: "Z2", target_pct: 52 },
      { zone_code: "Z3", target_pct: 7 },
      { zone_code: "Z4", target_pct: 10 },
      { zone_code: "Z6", target_pct: 8 },
    ],
  });
  const quality = (cells: ReturnType<typeof computeZoneDistribution>, disc: string) =>
    cells.filter((c) => c.discipline_code === disc && /^Z[3-8]$/.test(c.zone_code)).reduce((a, c) => a + c.sessions, 0);

  it("una semana de taper con 2 sesiones lleva ≥1 opener de calidad (no llega a competir sin ritmo)", () => {
    const cells = computeZoneDistribution([taperWk(2)], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 2 },
    });
    expect(quality(cells, "carrera")).toBeGreaterThanOrEqual(1);
  });

  it("con 1 SOLA sesión de taper, esa sesión ES el opener (no queda Z2 — regresión H4 it04)", () => {
    const cells = computeZoneDistribution([taperWk(1)], {
      disciplines: ["natacion"],
      baselineWeeklySessions: { natacion: 1 },
    });
    expect(quality(cells, "natacion")).toBeGreaterThanOrEqual(1);
  });

  it("el opener NO aparece en una REC de bloque (solo en taper)", () => {
    const recWk: FotoFillWeekInput = { ...taperWk(2), microcycle_type: "REC", phase: "peak" };
    const cells = computeZoneDistribution([recWk], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 2 },
    });
    expect(quality(cells, "carrera")).toBe(0);
  });
});

// ─── cap de duras por agenda + SUELO de intensidad (it01b / P1 it13) ────────

describe("computeZoneDistribution - cap de duras + suelo de intensidad", () => {
  const wk = (): FotoFillWeekInput => ({
    microcycle_id: "mc",
    microcycle_type: "IMPACTO",
    phase: "peak",
    zone_targets: [
      { zone_code: "Z1", target_pct: 23 },
      { zone_code: "Z2", target_pct: 53 },
      { zone_code: "Z3", target_pct: 7 },
      { zone_code: "Z4", target_pct: 10 },
      { zone_code: "Z6", target_pct: 7 },
    ],
  });
  const hardOf = (cells: ReturnType<typeof computeZoneDistribution>) =>
    cells.filter((c) => /^Z[4-8]$/.test(c.zone_code)).reduce((a, c) => a + c.sessions, 0);
  const totalOf = (cells: ReturnType<typeof computeZoneDistribution>) =>
    cells.reduce((a, c) => a + c.sessions, 0);
  const hardOfDisc = (cells: ReturnType<typeof computeZoneDistribution>, d: string) =>
    cells
      .filter((c) => c.discipline_code === d && /^Z[4-8]$/.test(c.zone_code))
      .reduce((a, c) => a + c.sessions, 0);
  // baseline alto → cada disciplina llega con VARIAS duras (Z4/Z6), hay EXCESO
  // que el cap puede recortar (sin ello no se distingue degradación de suelo).
  const highBase = { natacion: 9, ciclismo: 9, carrera: 9 };

  it("menos huecos degradan el EXCESO de duras (ninguna sesión se pierde)", () => {
    const base = {
      disciplines: ["natacion", "ciclismo", "carrera"] as const,
      baselineWeeklySessions: highBase,
    };
    const with7 = computeZoneDistribution([wk()], { ...base, availableDaysCount: 7 });
    const with4 = computeZoneDistribution([wk()], { ...base, availableDaysCount: 4 });
    expect(hardOf(with4)).toBeLessThan(hardOf(with7)); // menos días → menos duras
    expect(totalOf(with4)).toBe(totalOf(with7)); // el exceso se degrada a Z3/Z2, no desaparece
  });

  it("CAPACITY-AWARE (it15): con 4 días / 3 deportes el TOTAL de duras no supera hardCap", () => {
    // hardCap = 4 − 2 largas = 2 < 3 disciplinas que piden su suelo (1 Z4
    // c/u). Antes (P1 it13) se forzaba 1 a CADA una sin mirar el cap → total
    // 3 > hardCap 2, y el scheduler dejaba sesiones sin colocar (sprint-novato,
    // it15: schedUnplaced=4). Ahora se prioriza a quién se protege (ver el
    // test siguiente) en vez de sobre-prescribir: el total nunca supera el cap.
    const cells = computeZoneDistribution([wk()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      baselineWeeklySessions: highBase,
      availableDaysCount: 4,
    });
    expect(hardOf(cells)).toBeLessThanOrEqual(2);
  });

  it("el EXCESO se recorta antes en la carrera (impacto), pero deja su suelo", () => {
    const cells = computeZoneDistribution([wk()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      baselineWeeklySessions: highBase,
      availableDaysCount: 6,
    });
    // La carrera cede su exceso antes que la natación (coste de impacto)...
    expect(hardOfDisc(cells, "carrera")).toBeLessThanOrEqual(hardOfDisc(cells, "natacion"));
    // ...pero nunca por debajo de 1 (suelo protegido).
    expect(hardOfDisc(cells, "carrera")).toBeGreaterThanOrEqual(1);
  });
});

// ─── suelo de calidad DURA por disciplina (Z4+) en intensidad (P1 it13) ─────

describe("computeZoneDistribution - suelo de calidad DURA (P1 it13)", () => {
  // Metodología con Z3 DOMINANTE sobre Z4: reproduce la evidencia (IM 24 sem,
  // carrera 76 aeróbicas / 0 Z4+). La única sesión de calidad de la carrera
  // caía en Z3 (más peso que Z4) y NUNCA en una zona dura. Z4 está activa: la
  // metodología la abre, así que el suelo puede cubrirla sin inventar nada.
  const peakWeek = (): FotoFillWeekInput => ({
    microcycle_id: "mc",
    microcycle_type: "CARGA",
    phase: "peak",
    zone_targets: [
      { zone_code: "Z1", target_pct: 22 },
      { zone_code: "Z2", target_pct: 48 },
      { zone_code: "Z3", target_pct: 18 }, // Z3 pesa MÁS que Z4...
      { zone_code: "Z4", target_pct: 12 }, // ...pero Z4 está activa
    ],
  });
  const hard = (cells: ReturnType<typeof computeZoneDistribution>, d: string) =>
    cells
      .filter((c) => c.discipline_code === d && /^Z[4-8]$/.test(c.zone_code))
      .reduce((a, c) => a + c.sessions, 0);

  it("carrera en pico con ≥2 sesiones recibe su calidad en Z4 (dura), no en Z3", () => {
    // Sin el suelo, la única sesión de calidad caía en Z3 (0 Z4+). Con él, en Z4.
    const cells = computeZoneDistribution([peakWeek()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 4 },
    });
    expect(hard(cells, "carrera")).toBeGreaterThanOrEqual(1);
  });

  it("triatlón en pico: las TRES disciplinas reciben ≥1 Z4+ (carrera y bici incluidas)", () => {
    const cells = computeZoneDistribution([peakWeek()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      availableDaysCount: 6,
    });
    expect(hard(cells, "carrera")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "ciclismo")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "natacion")).toBeGreaterThanOrEqual(1);
  });

  it("en build también aterriza en Z4 (fase específica = intensidad)", () => {
    const cells = computeZoneDistribution([{ ...peakWeek(), phase: "build" }], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 4 },
    });
    expect(hard(cells, "carrera")).toBeGreaterThanOrEqual(1);
  });

  it("en BASE la calidad se queda en Z3 (tempo): el suelo es SOLO de intensidad", () => {
    // El suelo NO aplica en base ni fuerza Z4 donde la fase pide tempo.
    const cells = computeZoneDistribution([{ ...peakWeek(), phase: "base" }], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 4 },
    });
    const z3 = cells.find((c) => c.zone_code === "Z3")?.sessions ?? 0;
    expect(z3).toBeGreaterThanOrEqual(1); // la calidad de base es Z3...
    expect(hard(cells, "carrera")).toBe(0); // ...y NO se fuerza una zona dura
  });

  it("respeta el techo Z5+: la ÚNICA dura va a Z4 (umbral), no a Z6, cuando ambas están activas", () => {
    // Z4 es el SUELO; Z6 (VO2) solo se cubre con más presupuesto de calidad.
    const cells = computeZoneDistribution(
      [
        {
          microcycle_id: "mc",
          microcycle_type: "CARGA",
          phase: "peak",
          zone_targets: [
            { zone_code: "Z1", target_pct: 25 },
            { zone_code: "Z2", target_pct: 51 },
            { zone_code: "Z4", target_pct: 12 },
            { zone_code: "Z6", target_pct: 12 },
          ],
        },
      ],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 4 } },
    );
    const z4 = cells.find((c) => c.zone_code === "Z4")?.sessions ?? 0;
    const z6 = cells.find((c) => c.zone_code === "Z6")?.sessions ?? 0;
    expect(z4).toBeGreaterThanOrEqual(1); // el suelo duro es el umbral
    expect(z6).toBe(0); // con 1 sola dura no se salta a VO2 (techo Z5+)
  });

  it("agenda apretada (4 días/3 deportes): el suelo se PRIORIZA, no se fuerza en las 3 (it15)", () => {
    // hardCap = 4 − 2 largas = 2 < 3 disciplinas pidiendo su Z4. Con el
    // baseline por defecto (DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE: natación 3,
    // ciclismo 3, carrera 4) la carrera entrena MÁS veces/semana → gana la
    // prioridad de frecuencia/volumen. Natación y ciclismo empatan a 3: el
    // empate lo rompe el orden en que el llamador listó `disciplines`
    // (natación antes que ciclismo) → ciclismo cede su suelo ESTA semana. El
    // total nunca supera hardCap (antes se forzaba 1 a cada una y el
    // scheduler dejaba sesiones sin colocar, it15 sprint-novato).
    const cells = computeZoneDistribution([peakWeek()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      availableDaysCount: 4,
    });
    expect(hard(cells, "carrera")).toBeGreaterThanOrEqual(1); // más volumen (4/sem) → prioridad 1
    expect(hard(cells, "natacion")).toBeGreaterThanOrEqual(1); // empata con ciclismo, gana por orden
    expect(hard(cells, "ciclismo")).toBe(0); // cede su suelo esta semana
    const total = hard(cells, "natacion") + hard(cells, "ciclismo") + hard(cells, "carrera");
    expect(total).toBeLessThanOrEqual(2);
  });
});

// ─── suelo capacity-aware: prioridad cuando hardCap < disciplinas (it15) ────

describe("computeZoneDistribution - suelo capacity-aware (prioridad, it15)", () => {
  // Mismo peakWeek() del bloque anterior (fase peak, Z4 activa) pero con
  // VOLÚMENES DISTINTOS por disciplina para que "más frecuencia/volumen" sea
  // observable: natación 2 sesiones/semana (la menor), carrera 4, ciclismo 6
  // (la mayor). Las tres siguen pidiendo su suelo (1 Z4 c/u) antes del cap.
  const peakWeek = (): FotoFillWeekInput => ({
    microcycle_id: "mc",
    microcycle_type: "CARGA",
    phase: "peak",
    zone_targets: [
      { zone_code: "Z1", target_pct: 22 },
      { zone_code: "Z2", target_pct: 48 },
      { zone_code: "Z3", target_pct: 18 },
      { zone_code: "Z4", target_pct: 12 },
    ],
  });
  const asymBaseline = { natacion: 2, ciclismo: 6, carrera: 4 };
  const hard = (cells: ReturnType<typeof computeZoneDistribution>, d: string) =>
    cells
      .filter((c) => c.discipline_code === d && /^Z[4-8]$/.test(c.zone_code))
      .reduce((a, c) => a + c.sessions, 0);

  it("sin limitador: prioriza el suelo a la disciplina de MÁS frecuencia/volumen esta semana", () => {
    // hardCap=2 (4 días, 2 largas) < 3 disciplinas con suelo. Sin limitador
    // conocido, se prioriza por volumen semanal: natación (2 sesiones, la
    // menor) cede su suelo; ciclismo (6) y carrera (4) lo conservan.
    const cells = computeZoneDistribution([peakWeek()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      baselineWeeklySessions: asymBaseline,
      availableDaysCount: 4,
    });
    expect(hard(cells, "ciclismo")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "carrera")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "natacion")).toBe(0);
    const total = hard(cells, "natacion") + hard(cells, "ciclismo") + hard(cells, "carrera");
    expect(total).toBeLessThanOrEqual(2);
  });

  it("con limitador conocido, ESE conserva el suelo aunque tenga menos volumen", () => {
    // Mismo escenario, pero natación es la disciplina LIMITADORA del atleta:
    // conserva su suelo pese a ser la de menos volumen — la prioridad 1
    // (limitador) manda sobre la 2 (frecuencia/volumen).
    const cells = computeZoneDistribution([peakWeek()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      baselineWeeklySessions: asymBaseline,
      availableDaysCount: 4,
      limiterDiscipline: "natacion",
    });
    expect(hard(cells, "natacion")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "ciclismo")).toBeGreaterThanOrEqual(1); // sigue siendo la de más volumen tras el limitador
    expect(hard(cells, "carrera")).toBe(0); // cede: ni limitador ni la de más volumen
  });

  it("hardCap holgado (6 días): las TRES conservan su suelo pase lo que pase con volumen/limitador", () => {
    // hardCap=4 (6 días, 2 largas) ≥ 3 disciplinas: ninguna cede, igual que
    // antes de este fix — la capacidad sobra y no hay nada que priorizar.
    const cells = computeZoneDistribution([peakWeek()], {
      disciplines: ["natacion", "ciclismo", "carrera"],
      baselineWeeklySessions: asymBaseline,
      availableDaysCount: 6,
    });
    expect(hard(cells, "natacion")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "ciclismo")).toBeGreaterThanOrEqual(1);
    expect(hard(cells, "carrera")).toBeGreaterThanOrEqual(1);
  });

  it("empate real de volumen + agenda justa: la protección del suelo ROTA por semana (P1 it15: carrera no queda SIEMPRE sin Z4)", () => {
    // 3 disciplinas, MISMO volumen (empate real), hardCap=2 (4 días) < 3 → cada
    // semana solo 2 conservan su Z4. Con orden estático, carrera (última en el
    // array) quedaba a 0 las 3 semanas del pico. Rotando por weekIndex, cada
    // disciplina toca su turno a lo largo del bloque.
    const weeks: FotoFillWeekInput[] = [0, 1, 2].map((i) => ({
      microcycle_id: `mc-${i}`,
      microcycle_type: "CARGA",
      phase: "peak",
      zone_targets: [
        { zone_code: "Z1", target_pct: 22 },
        { zone_code: "Z2", target_pct: 48 },
        { zone_code: "Z3", target_pct: 18 },
        { zone_code: "Z4", target_pct: 12 },
      ],
    }));
    const cells = computeZoneDistribution(weeks, {
      disciplines: ["natacion", "ciclismo", "carrera"],
      baselineWeeklySessions: { natacion: 4, ciclismo: 4, carrera: 4 },
      availableDaysCount: 4,
    });
    const hardInWeek = (mc: string, d: string) =>
      cells
        .filter((c) => c.microcycle_id === mc && c.discipline_code === d && /^Z[4-8]$/.test(c.zone_code))
        .reduce((a, c) => a + c.sessions, 0);
    const weeksWithHard = (d: string) =>
      ["mc-0", "mc-1", "mc-2"].filter((mc) => hardInWeek(mc, d) >= 1).length;
    // Rotación justa: cada disciplina consigue Z4 en AL MENOS una semana.
    expect(weeksWithHard("natacion")).toBeGreaterThanOrEqual(1);
    expect(weeksWithHard("ciclismo")).toBeGreaterThanOrEqual(1);
    // carrera (la que quedaba SIEMPRE última con el orden estático) sí toca Z4.
    expect(weeksWithHard("carrera")).toBeGreaterThanOrEqual(1);
  });
});

// ─── allocateByWeights ──────────────────────────────────────────────────────

describe("allocateByWeights", () => {
  it("preserves the total (largest-remainder, no drift)", () => {
    const out = allocateByWeights(10, [70, 20, 10]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it("gives more units to larger weights", () => {
    const out = allocateByWeights(10, [70, 20, 10]);
    expect(out[0]).toBeGreaterThan(out[1]!);
    expect(out[1]).toBeGreaterThanOrEqual(out[2]!);
  });

  it("zero-weight buckets get zero", () => {
    const out = allocateByWeights(5, [50, 0, 50]);
    expect(out[1]).toBe(0);
    expect(out.reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("total 0 → all zeros", () => {
    expect(allocateByWeights(0, [1, 2, 3])).toEqual([0, 0, 0]);
  });

  it("sum of weights 0 → all zeros", () => {
    expect(allocateByWeights(7, [0, 0])).toEqual([0, 0]);
  });

  it("distributes a single unit to the largest fractional remainder", () => {
    // 1 unit across equal thirds → exactly one bucket gets it
    const out = allocateByWeights(1, [1, 1, 1]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(1);
    expect(out.filter((x) => x === 1)).toHaveLength(1);
  });

  it("rounds a fractional total before allocating", () => {
    const out = allocateByWeights(4.6, [1, 1]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(5);
  });
});

// ─── computeZoneDistribution ────────────────────────────────────────────────

function week(overrides: Partial<FotoFillWeekInput> = {}): FotoFillWeekInput {
  return {
    microcycle_id: "mc-1",
    microcycle_type: "CARGA",
    zone_targets: [
      { zone_code: "Z1", target_pct: 50 },
      { zone_code: "Z2", target_pct: 30 },
      { zone_code: "Z4", target_pct: 20 },
    ],
    ...overrides,
  };
}

describe("computeZoneDistribution", () => {
  it("sum of a discipline's cells equals its weekly sessions", () => {
    const cells = computeZoneDistribution([week()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
      typeFactors: { CARGA: 1.0 },
    });
    const total = cells
      .filter((c) => c.discipline_code === "carrera")
      .reduce((a, c) => a + c.sessions, 0);
    expect(total).toBe(10);
  });

  it("allocates more sessions to higher-% zones", () => {
    const cells = computeZoneDistribution([week()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
      typeFactors: { CARGA: 1.0 },
    });
    const z1 = cells.find((c) => c.zone_code === "Z1")?.sessions ?? 0;
    const z4 = cells.find((c) => c.zone_code === "Z4")?.sessions ?? 0;
    expect(z1).toBeGreaterThan(z4);
  });

  it("emits no cell for a zone with 0% target", () => {
    const cells = computeZoneDistribution(
      [
        week({
          zone_targets: [
            { zone_code: "Z1", target_pct: 100 },
            { zone_code: "Z5", target_pct: 0 },
          ],
        }),
      ],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 5 } },
    );
    expect(cells.find((c) => c.zone_code === "Z5")).toBeUndefined();
    expect(cells.filter((c) => c.zone_code === "Z1")).toHaveLength(1);
  });

  it("coach-entered session counts override the baseline", () => {
    const cells = computeZoneDistribution(
      [
        week({
          microcycle_type: "REC", // factor 0.5 would normally halve baseline
          planned_sessions_by_discipline: { carrera: 8 },
        }),
      ],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 4 } },
    );
    const total = cells.reduce((a, c) => a + c.sessions, 0);
    expect(total).toBe(8); // used the coach value, not baseline*factor
  });

  it("scales the baseline by the microcycle-type factor (REC < CARGA)", () => {
    const carga = computeZoneDistribution([week({ microcycle_type: "CARGA" })], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
    });
    const rec = computeZoneDistribution([week({ microcycle_type: "REC" })], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 10 },
    });
    const sum = (cs: typeof carga) => cs.reduce((a, c) => a + c.sessions, 0);
    expect(sum(rec)).toBeLessThan(sum(carga));
  });

  it("returns no cells when there are no positive zone targets", () => {
    const cells = computeZoneDistribution(
      [week({ zone_targets: [{ zone_code: "Z1", target_pct: 0 }] })],
      { disciplines: ["carrera"], baselineWeeklySessions: { carrera: 5 } },
    );
    expect(cells).toHaveLength(0);
  });

  it("returns no cells when weekly sessions resolve to zero", () => {
    const cells = computeZoneDistribution([week()], {
      disciplines: ["carrera"],
      baselineWeeklySessions: { carrera: 0 },
    });
    expect(cells).toHaveLength(0);
  });

  it("is deterministic (same input → identical output)", () => {
    const a = computeZoneDistribution([week()], { disciplines: ["natacion", "ciclismo", "carrera"] });
    const b = computeZoneDistribution([week()], { disciplines: ["natacion", "ciclismo", "carrera"] });
    expect(a).toEqual(b);
  });

  it("handles multiple disciplines and weeks independently", () => {
    const cells = computeZoneDistribution(
      [
        week({ microcycle_id: "mc-1" }),
        week({ microcycle_id: "mc-2", microcycle_type: "REC" }),
      ],
      {
        disciplines: ["natacion", "carrera"],
        baselineWeeklySessions: { natacion: 4, carrera: 6 },
      },
    );
    const mc1 = cells.filter((c) => c.microcycle_id === "mc-1");
    const mc2 = cells.filter((c) => c.microcycle_id === "mc-2");
    expect(mc1.length).toBeGreaterThan(0);
    expect(mc2.length).toBeGreaterThan(0);
    // never produces negative or fractional sessions
    for (const c of cells) {
      expect(Number.isInteger(c.sessions)).toBe(true);
      expect(c.sessions).toBeGreaterThan(0);
    }
  });

  it("exposes sane default constants", () => {
    expect(DEFAULT_WEEKLY_SESSIONS_BY_DISCIPLINE.carrera).toBeGreaterThan(0);
    expect(MICROCYCLE_TYPE_FACTORS.REC).toBeLessThan(MICROCYCLE_TYPE_FACTORS.CARGA!);
  });
});

// ─── SUELO DE VO2 en pico corto (olímpico/sprint) — P0 ──────────────────────
// Un plan OLÍMPICO no mostraba NADA por encima del 2º umbral (Z5+) en TODA la
// foto: el modelo session-goal deja ~1 sesión de calidad y esa única dura cae
// SIEMPRE en Z4 (suelo del umbral, ascendente), así que un % de Z5+ pequeño
// (Cejuela corta/pico REAL: Z5 7 / Z6 11 / Z7 8 / Z8 3, banda alta = 29% del
// TIEMPO) no materializa ni UNA sesión. El suelo de VO2 lo arregla SOLO en corta
// (distanceBand="short"), fases build/peak, semanas de TRABAJO (CARGA/IMPACTO).
describe("computeZoneDistribution - suelo de VO2 en pico corto (olímpico, P0)", () => {
  // % REAL de Cejuela corta / fase pico (migración 20260701120000).
  const olympicPeakTargets = [
    { zone_code: "Z1", target_pct: 18 },
    { zone_code: "Z2", target_pct: 44 },
    { zone_code: "Z3", target_pct: 5 },
    { zone_code: "Z4", target_pct: 4 },
    { zone_code: "Z5", target_pct: 7 },
    { zone_code: "Z6", target_pct: 11 },
    { zone_code: "Z7", target_pct: 8 },
    { zone_code: "Z8", target_pct: 3 },
  ];
  const peakWk = (over: Partial<FotoFillWeekInput> = {}): FotoFillWeekInput => ({
    microcycle_id: "mc",
    microcycle_type: "CARGA",
    phase: "peak",
    zone_targets: olympicPeakTargets,
    ...over,
  });
  const z5plus = (cells: ReturnType<typeof computeZoneDistribution>, d?: string) =>
    cells
      .filter((c) => (d ? c.discipline_code === d : true) && /^Z[5-8]$/.test(c.zone_code))
      .reduce((a, c) => a + c.sessions, 0);
  const zone = (cells: ReturnType<typeof computeZoneDistribution>, z: string, d?: string) =>
    cells
      .filter((c) => (d ? c.discipline_code === d : true) && c.zone_code === z)
      .reduce((a, c) => a + c.sessions, 0);
  // Triatlón olímpico realista: baseline por defecto (nat 3 / bici 3 / carr 4),
  // 7 días entrenables (atleta comprometido), los MISMOS parámetros que pasa el
  // llamador real (foto-fill-core: availableDaysCount desde el atleta, cap de
  // duras vía longDayReservations = bici+carrera).
  const triOpts = {
    disciplines: ["natacion", "ciclismo", "carrera"] as const,
    availableDaysCount: 7,
  };

  it("corta (short): el pico de CARGA garantiza VO2max = Z5 específicamente (antes: 0 Z5+)", () => {
    const cells = computeZoneDistribution([peakWk()], { ...triOpts, distanceBand: "short" });
    expect(z5plus(cells)).toBeGreaterThanOrEqual(1);
    // La zona garantizada es Z5 (VO2max), NUNCA Z6/Z7/Z8 (anaeróbico/neuromuscular),
    // aunque la plantilla los abra: en olímpico el trabajo específico es VO2max.
    expect(zone(cells, "Z5")).toBeGreaterThanOrEqual(1);
    // Todo el Z5+ que aparece ES Z5 (nada por encima forzado).
    expect(z5plus(cells)).toBe(zone(cells, "Z5"));
  });

  it("coexiste con el umbral: la disciplina con suelo conserva 1 Z4 + 1 Z5 (no se le quita al Z4)", () => {
    const cells = computeZoneDistribution([peakWk()], { ...triOpts, distanceBand: "short" });
    // natación es la ÚLTIMA en degradarse por el cap (DEMOTE_ORDER) → conserva ambos.
    expect(zone(cells, "Z4", "natacion")).toBeGreaterThanOrEqual(1);
    expect(zone(cells, "Z5", "natacion")).toBeGreaterThanOrEqual(1);
  });

  it("LONG no cambia: el MISMO input en larga sigue SIN Z5+ (pico sin VO2 es correcto)", () => {
    const cells = computeZoneDistribution([peakWk()], { ...triOpts, distanceBand: "long" });
    expect(z5plus(cells)).toBe(0);
  });

  it("sin banda (default): comportamiento previo, sin Z5+ forzado", () => {
    const cells = computeZoneDistribution([peakWk()], triOpts);
    expect(z5plus(cells)).toBe(0);
  });

  it("NO fuerza en semanas de recuperación (REC): short == long (el suelo no activa)", () => {
    // Gating robusto: el reparto en corta debe ser IDÉNTICO al de larga (donde el
    // suelo no existe) → el suelo de VO2 no toca las semanas de recuperación.
    const shortC = computeZoneDistribution([peakWk({ microcycle_type: "REC" })], { ...triOpts, distanceBand: "short" });
    const longC = computeZoneDistribution([peakWk({ microcycle_type: "REC" })], { ...triOpts, distanceBand: "long" });
    expect(shortC).toEqual(longC);
  });

  it("NO fuerza en base (solo build/peak): short == long (el suelo no activa)", () => {
    // En base la calidad va por peso (sin hard-floor) — con estos % la banda alta
    // ya puede aparecer por su cuenta; el gating correcto es que la banda NO
    // cambie nada (short idéntico a long), no un conteo absoluto.
    const shortC = computeZoneDistribution([peakWk({ phase: "base" })], { ...triOpts, distanceBand: "short" });
    const longC = computeZoneDistribution([peakWk({ phase: "base" })], { ...triOpts, distanceBand: "long" });
    expect(shortC).toEqual(longC);
  });

  it("también en build (fase específica de corta): garantiza Z5", () => {
    const cells = computeZoneDistribution([peakWk({ phase: "build" })], {
      ...triOpts,
      distanceBand: "short",
    });
    expect(zone(cells, "Z5")).toBeGreaterThanOrEqual(1);
  });

  // ── GUARDA DEL SUELO frente al hardCap (P0 pico-corta, 2026-07-27) ────────
  // Reproducido en vivo: olímpico con agenda de 4 días (hardCap = 4−2 = 2). El
  // reparto pedía 2×Z4 + 1×Z5 del suelo y el recorte del cap degradaba "desde
  // la zona más alta" → se comía justo el Z5 del suelo. Doctrina: si solo caben
  // N duras en pico/build de corta, UNA es la VO2 (la específica de la prueba).
  const hardTotalOf = (cells: ReturnType<typeof computeZoneDistribution>) =>
    ["Z4", "Z5", "Z6", "Z7", "Z8"].reduce((a, z) => a + zone(cells, z), 0);

  it("cap de duras (4 días → cap 2): el pico corto conserva 1 VO2 + 1 umbral, no 2 umbrales", () => {
    const cells = computeZoneDistribution([peakWk()], {
      ...triOpts,
      availableDaysCount: 4,
      distanceBand: "short",
    });
    expect(zone(cells, "Z5")).toBe(1); // la VO2 del suelo sobrevive al cap
    expect(hardTotalOf(cells)).toBeLessThanOrEqual(2); // el cap sigue mandando
    expect(zone(cells, "Z4")).toBe(1); // la otra dura es el umbral
  });

  it("cap extremo (3 días → cap 1): la única dura del pico corto es la VO2", () => {
    const cells = computeZoneDistribution([peakWk()], {
      ...triOpts,
      availableDaysCount: 3,
      distanceBand: "short",
    });
    expect(zone(cells, "Z5")).toBe(1);
    expect(hardTotalOf(cells)).toBeLessThanOrEqual(1);
  });

  it("larga con la misma agenda apretada: sin cambios (el guard no aplica, 0 Z5+)", () => {
    const cells = computeZoneDistribution([peakWk()], {
      ...triOpts,
      availableDaysCount: 4,
      distanceBand: "long",
    });
    expect(z5plus(cells)).toBe(0);
    expect(hardTotalOf(cells)).toBeLessThanOrEqual(2);
  });
});
