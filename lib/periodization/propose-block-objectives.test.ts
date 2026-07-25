import { describe, it, expect } from "vitest";
import {
  enduranceDisciplinesForModality,
  practicedDisciplines,
  proposeDisciplineIntent,
  proposeDisciplineIntents,
  proposeBlockObjectives,
  type ExistingBlockState,
  type ProposeContext,
} from "./propose-block-objectives";

describe("enduranceDisciplinesForModality — disciplinas de resistencia de la modalidad", () => {
  it("triatlon -> las tres", () => {
    expect(enduranceDisciplinesForModality("triathlon")).toEqual([
      "natacion",
      "ciclismo",
      "carrera",
    ]);
  });
  it("duatlon -> bici + carrera", () => {
    expect(enduranceDisciplinesForModality("duathlon")).toEqual(["ciclismo", "carrera"]);
  });
  it("mono-deporte -> solo la suya", () => {
    expect(enduranceDisciplinesForModality("running")).toEqual(["carrera"]);
    expect(enduranceDisciplinesForModality("cycling")).toEqual(["ciclismo"]);
    expect(enduranceDisciplinesForModality("swimming")).toEqual(["natacion"]);
  });
});

describe("practicedDisciplines — resistencia + fuerza si la incluye, ordenadas", () => {
  it("sin gym -> solo las de resistencia", () => {
    expect(practicedDisciplines("triathlon", false)).toEqual(["natacion", "ciclismo", "carrera"]);
  });
  it("con gym -> añade gimnasio al final (orden INTENT_DISCIPLINES)", () => {
    expect(practicedDisciplines("triathlon", true)).toEqual([
      "natacion",
      "ciclismo",
      "carrera",
      "gimnasio",
    ]);
    expect(practicedDisciplines("running", true)).toEqual(["carrera", "gimnasio"]);
  });
});

describe("proposeDisciplineIntent — fila neutra por disciplina", () => {
  it("resistencia: enfasis 0 y banda por distancia (larga->mid, corta/generico->high)", () => {
    expect(proposeDisciplineIntent("carrera", "long")).toEqual({
      disciplineCode: "carrera",
      intentText: null,
      qualityEmphasis: 0,
      qualityBand: "mid",
    });
    expect(proposeDisciplineIntent("natacion", "short").qualityBand).toBe("high");
    expect(proposeDisciplineIntent("ciclismo", "all").qualityBand).toBe("high");
  });

  it("fuerza (gimnasio): sin banda de zona (null) y enfasis 0", () => {
    expect(proposeDisciplineIntent("gimnasio", "long")).toEqual({
      disciplineCode: "gimnasio",
      intentText: null,
      qualityEmphasis: 0,
      qualityBand: null,
    });
  });
});

describe("proposeDisciplineIntents — el conjunto completo del bloque", () => {
  it("triatleta con gym en larga -> 4 filas, resistencia mid + fuerza null", () => {
    const rows = proposeDisciplineIntents("triathlon", "long", true);
    expect(rows.map((r) => r.disciplineCode)).toEqual([
      "natacion",
      "ciclismo",
      "carrera",
      "gimnasio",
    ]);
    expect(rows.every((r) => r.qualityEmphasis === 0)).toBe(true);
    expect(rows.filter((r) => r.disciplineCode !== "gimnasio").every((r) => r.qualityBand === "mid")).toBe(
      true,
    );
    expect(rows.find((r) => r.disciplineCode === "gimnasio")?.qualityBand).toBeNull();
  });
});

const TRI_LONG_CTX: ProposeContext = {
  distanceBand: "long",
  modality: "triathlon",
  declaredLimiter: "natacion",
  includesGym: false,
};

describe("proposeBlockObjectives — propuesta por bloque, idempotente", () => {
  it("bloques FRESCOS (al crear): propone modo por fase + limitador declarado + intencion", () => {
    const blocks: ExistingBlockState<number>[] = [
      { key: 0, phaseCode: "base" },
      { key: 1, phaseCode: "especifico" },
      { key: 2, phaseCode: "pico" },
      { key: 3, phaseCode: "descarga" },
    ];
    const out = proposeBlockObjectives(blocks, TRI_LONG_CTX);
    expect(out.map((o) => o.mode)).toEqual(["base", "calidad", "calidad", "afinamiento"]);
    // Limitador declarado propuesto en TODOS los bloques.
    expect(out.every((o) => o.limiter === "natacion")).toBe(true);
    // Intencion propuesta (no null) y con las 3 disciplinas de resistencia.
    for (const o of out) {
      expect(o.disciplineIntents).not.toBeNull();
      expect(o.disciplineIntents?.map((d) => d.disciplineCode)).toEqual([
        "natacion",
        "ciclismo",
        "carrera",
      ]);
    }
  });

  it("sin limitador declarado -> limiter null (sin prioridad)", () => {
    const out = proposeBlockObjectives([{ key: 0, phaseCode: "base" }], {
      ...TRI_LONG_CTX,
      declaredLimiter: "none",
    });
    expect(out[0].limiter).toBeNull();
  });

  it("NO PISA lo que el coach ya fijó (modo/limitador/intención existentes se conservan)", () => {
    const blocks: ExistingBlockState<number>[] = [
      // Bloque editado a mano: modo 'descarga', limitador 'carrera', ya con intención.
      {
        key: 0,
        phaseCode: "base", // la fase propondría 'base', pero el coach puso 'descarga'
        existingMode: "descarga",
        existingLimiter: "carrera",
        hasDisciplineIntents: true,
      },
      // Bloque intacto: se propone normalmente.
      { key: 1, phaseCode: "especifico" },
    ];
    const out = proposeBlockObjectives(blocks, TRI_LONG_CTX);
    // Bloque editado: se respeta TODO lo del coach.
    expect(out[0].mode).toBe("descarga");
    expect(out[0].limiter).toBe("carrera");
    expect(out[0].disciplineIntents).toBeNull(); // no se re-propone intención
    // Bloque intacto: propuesta normal.
    expect(out[1].mode).toBe("calidad");
    expect(out[1].limiter).toBe("natacion");
    expect(out[1].disciplineIntents).not.toBeNull();
  });

  it("isDeload en un bloque -> modo descarga (respeta la precedencia de suggestBlockModeByPhase)", () => {
    const out = proposeBlockObjectives(
      [{ key: 0, phaseCode: "especifico", isDeload: true }],
      TRI_LONG_CTX,
    );
    expect(out[0].mode).toBe("descarga");
  });
});
