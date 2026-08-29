import { describe, it, expect } from "vitest";

import {
  buildProposalNotices,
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
    };
    expect(formatCurrentValue(cur, "natacion")).toBe("1:30 /100m");
  });
});

describe("isProposalRedundant", () => {
  it("mismo valor exacto → redundante", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
    };
    expect(isProposalRedundant(pace(SWIM, 90), cur)).toBe(true);
  });

  it("valor distinto → no redundante", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: 90,
      thresholdCyclingDecimal: null,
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
    };
    expect(resolveDirection(pace(SWIM, 85), cur, "natacion")).toBe("faster");
    expect(resolveDirection(pace(SWIM, 95), cur, "natacion")).toBe("slower");
  });

  it("ciclismo: más W/kg = up", () => {
    const cur: CurrentThreshold = {
      thresholdPaceSeconds: null,
      thresholdCyclingDecimal: 4.0,
    };
    expect(resolveDirection(bike(4.3), cur, "ciclismo")).toBe("up");
    expect(resolveDirection(bike(3.8), cur, "ciclismo")).toBe("down");
  });

  it("sin umbral previo → new", () => {
    expect(resolveDirection(pace(SWIM, 85), null, "natacion")).toBe("new");
    expect(
      resolveDirection(
        bike(4.2),
        { thresholdPaceSeconds: null, thresholdCyclingDecimal: null },
        "ciclismo",
      ),
    ).toBe("new");
  });
});

describe("buildProposalNotices", () => {
  it("resuelve una propuesta a un aviso pintable con dirección y valor actual", () => {
    const current = new Map<number, CurrentThreshold>([
      [SWIM, { thresholdPaceSeconds: 90, thresholdCyclingDecimal: null }],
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
      [SWIM, { thresholdPaceSeconds: 85, thresholdCyclingDecimal: null }],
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
    expect(notices[0].direction).toBe("new");
  });
});
