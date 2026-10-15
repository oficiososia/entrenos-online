import { describe, it, expect } from "vitest";

import {
  buildProposalNotices,
  etiquetaDeFuente,
  formatCurrentValue,
  formatProposedValue,
  isProposalRedundant,
  resolveDirection,
  type CurrentThreshold,
  type ThresholdProposalRow,
} from "./threshold-proposals";

/** discipline ids: 1 natación, 2 ciclismo, 3 carrera (BD compartida). */
const SWIM = 1;
const BIKE = 2;
const RUN = 3;

function pace(disciplineId: number, seconds: number): ThresholdProposalRow {
  return {
    disciplineId,
    proposedPaceSeconds: seconds,
    proposedCyclingDecimal: null,
    proposedAt: "2026-07-20T10:00:00.000Z",
    status: "pending",
  };
}

/** SU umbral (fila en `athlete_thresholds`). */
function propio(
  paceSeconds: number | null,
  cyclingDecimal: number | null,
): CurrentThreshold {
  return {
    thresholdPaceSeconds: paceSeconds,
    thresholdCyclingDecimal: cyclingDecimal,
    source: "athlete",
    levelN: 8,
  };
}

/** El Z4 de su nivel N8: con lo que se calculan las zonas sin umbral propio. */
function delNivel(
  paceSeconds: number | null,
  cyclingDecimal: number | null,
): CurrentThreshold {
  return {
    thresholdPaceSeconds: paceSeconds,
    thresholdCyclingDecimal: cyclingDecimal,
    source: "level",
    levelN: 8,
  };
}

function bike(wkg: number): ThresholdProposalRow {
  return {
    disciplineId: BIKE,
    proposedPaceSeconds: null,
    proposedCyclingDecimal: wkg,
    proposedAt: "2026-07-20T10:00:00.000Z",
    status: "pending",
  };
}

describe("formatProposedValue", () => {
  it("natación → ritmo /100m", () => {
    expect(formatProposedValue(pace(SWIM, 88), "natacion")).toBe("1:28 /100m");
  });

  it("carrera → ritmo /km", () => {
    expect(formatProposedValue(pace(RUN, 240), "carrera")).toBe("4:00 /km");
  });

  it("ciclismo → W/kg en castellano", () => {
    expect(formatProposedValue(bike(4.15), "ciclismo")).toBe("4,15 W/kg");
  });

  it("valor ausente para su disciplina → null", () => {
    // ciclismo sin decimal, natación sin pace
    expect(formatProposedValue(bike(4), "natacion")).toBeNull();
    expect(formatProposedValue(pace(SWIM, 90), "ciclismo")).toBeNull();
  });
});

describe("formatCurrentValue", () => {
  it("null current → null", () => {
    expect(formatCurrentValue(null, "natacion")).toBeNull();
  });

  it("formatea el ancla actual del coach", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
      source: "athlete",
      levelN: 8,
    };
    expect(formatCurrentValue(cur, "natacion")).toBe("1:30 /100m");
  });
});

describe("isProposalRedundant", () => {
  it("mismo valor exacto → redundante", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
      source: "athlete",
      levelN: 8,
    };
    expect(isProposalRedundant(pace(SWIM, 90), cur)).toBe(true);
  });

  it("valor distinto → no redundante", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
      source: "athlete",
      levelN: 8,
    };
    expect(isProposalRedundant(pace(SWIM, 88), cur)).toBe(false);
  });

  it("sin umbral actual → nunca redundante", () => {
    expect(isProposalRedundant(pace(SWIM, 90), null)).toBe(false);
  });
});

describe("resolveDirection", () => {
  it("ritmo: menos segundos = más rápido", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
      source: "athlete",
      levelN: 8,
    };
    expect(resolveDirection(pace(SWIM, 85), cur, "natacion")).toBe("faster");
    expect(resolveDirection(pace(SWIM, 95), cur, "natacion")).toBe("slower");
  });

  it("ciclismo: más W/kg = up", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.0,
      source: "athlete",
      levelN: 8,
    };
    expect(resolveDirection(bike(4.3), cur, "ciclismo")).toBe("up");
    expect(resolveDirection(bike(3.8), cur, "ciclismo")).toBe("down");
  });

  it("sin umbral previo → new", () => {
    expect(resolveDirection(pace(SWIM, 85), null, "natacion")).toBe("new");
    expect(
      resolveDirection(
        bike(4.2),
        propio(null, null),
        "ciclismo",
      ),
    ).toBe("new");
  });
});

describe("buildProposalNotices", () => {
  it("resuelve una propuesta a un aviso pintable con dirección y valor actual", () => {
    const current = new Map<number, CurrentThreshold>([
      [SWIM, propio(90, null)],
    ]);
    const notices = buildProposalNotices([pace(SWIM, 85)], current);

    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      disciplineId: SWIM,
      code: "natacion",
      proposedLabel: "1:25 /100m",
      currentLabel: "1:30 /100m",
      direction: "faster",
      proposedPaceSeconds: 85,
      proposedCyclingDecimal: null,
    });
  });

  it("descarta propuestas no pendientes", () => {
    const adopted = { ...pace(SWIM, 85), status: "adopted" as const };
    expect(buildProposalNotices([adopted], new Map())).toHaveLength(0);
  });

  it("descarta propuestas redundantes (coach ya tiene ese valor)", () => {
    const current = new Map<number, CurrentThreshold>([
      [SWIM, propio(85, null)],
    ]);
    expect(buildProposalNotices([pace(SWIM, 85)], current)).toHaveLength(0);
  });

  it("descarta disciplinas desconocidas", () => {
    const bogus = pace(99, 85);
    expect(buildProposalNotices([bogus], new Map())).toHaveLength(0);
  });

  it("descarta filas sin el valor de su disciplina", () => {
    // ciclismo sin decimal (fila corrupta)
    const broken: ThresholdProposalRow = {
      disciplineId: BIKE,
      proposedPaceSeconds: 200,
      proposedCyclingDecimal: null,
      proposedAt: "2026-07-20T10:00:00.000Z",
      status: "pending",
    };
    expect(buildProposalNotices([broken], new Map())).toHaveLength(0);
  });

  it("ordena por disciplina (natación → ciclismo → carrera) de forma estable", () => {
    const notices = buildProposalNotices(
      [pace(RUN, 240), bike(4.2), pace(SWIM, 85)],
      new Map(),
    );
    expect(notices.map((n) => n.disciplineId)).toEqual([SWIM, BIKE, RUN]);
  });

  it("sin umbral previo → currentLabel null y dirección new", () => {
    const notices = buildProposalNotices([pace(RUN, 240)], new Map());
    expect(notices[0].currentLabel).toBeNull();
    expect(notices[0].levelLabel).toBeNull();
    expect(notices[0].direction).toBe("new");
  });

  it("umbral propio → «ahora» es el suyo, sin nivel", () => {
    const [n] = buildProposalNotices(
      [pace(RUN, 220)],
      new Map([[RUN, propio(210, null)]]),
    );
    expect(n.currentLabel).toBe("3:30 /km");
    expect(n.levelLabel).toBeNull();
    expect(n.direction).toBe("slower");
  });

  it("caso f9c8: sin umbral propio, el del nivel N8 NO es «ahora» — se nombra como del nivel", () => {
    const notices = buildProposalNotices(
      [pace(RUN, 220), bike(2.66)],
      new Map([
        [RUN, delNivel(200, null)],
        [BIKE, delNivel(null, 5.2)],
      ]),
    );
    expect(notices.map((n) => [n.currentLabel, n.levelLabel, n.direction])).toEqual([
      [null, "nivel N8: 5,20 W/kg", "new"],
      [null, "nivel N8: 3:20 /km", "new"],
    ]);
  });

  it("una propuesta igual al Z4 del nivel NO es redundante: él no ha escrito ese número", () => {
    const current = new Map([[RUN, delNivel(200, null)]]);
    expect(isProposalRedundant(pace(RUN, 200), delNivel(200, null))).toBe(false);
    expect(buildProposalNotices([pace(RUN, 200)], current)).toHaveLength(1);
  });
});

describe("etiquetaDeFuente", () => {
  it("«propio», «nivel N8» o nada", () => {
    expect(etiquetaDeFuente("athlete", 8)).toBe("propio");
    expect(etiquetaDeFuente("level", 8)).toBe("nivel N8");
    expect(etiquetaDeFuente("level", null)).toBe("nivel");
    expect(etiquetaDeFuente("none", 8)).toBeNull();
  });
});
