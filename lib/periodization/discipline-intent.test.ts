/**
 * Tests del vocabulario PURO de la intención por disciplina (Fase 2a).
 *
 * Lo que importa aquí: (a) que la fuerza esté en la lista de disciplinas
 * elegibles pero NO se cuele en la rejilla de zonas, (b) que "" y `null` sean
 * el mismo estado (para que abrir un chip sin escribir no cuente como cambio),
 * y (c) que la comparación de conjuntos no dependa del orden — la clave es
 * `discipline_code`, no la posición.
 */

import { describe, it, expect } from "vitest";

import {
  INTENT_DISCIPLINES,
  INTENT_DISCIPLINE_META,
  NO_QUALITY_BAND,
  QUALITY_EMPHASIS_MAX,
  QUALITY_EMPHASIS_MIN,
  clampQualityEmphasis,
  emptyDisciplineIntent,
  isIntentDisciplineCode,
  isQualityBand,
  normalizeIntentText,
  sameDisciplineIntents,
  sortDisciplineIntents,
  type BlockDisciplineIntent,
} from "./discipline-intent";
import type { Discipline } from "./discipline-volume";

describe("INTENT_DISCIPLINES · la fuerza es una disciplina más (§3.3)", () => {
  it("incluye las 3 de resistencia + gimnasio, en ese orden", () => {
    expect(INTENT_DISCIPLINES).toEqual(["natacion", "ciclismo", "carrera", "gimnasio"]);
  });

  it("gimnasio NO es una Discipline de la rejilla de zonas (guard de COMPILACIÓN)", () => {
    // Si alguien mete 'gimnasio' en `Discipline` (discipline-volume.ts), la
    // directiva de abajo se queda sin error que suprimir y `tsc --noEmit` falla
    // con TS2578: es el aviso de que la fuerza se ha colado en el reparto de
    // zonas, justo lo que §3.3 prohíbe (una sesión de fuerza no tiene zona
    // aeróbica). OJO: no empezar una línea de comentario con el nombre de la
    // directiva, o TypeScript la cuenta como una directiva más.
    // @ts-expect-error — 'gimnasio' no pertenece a Discipline, a propósito.
    const notAZoneDiscipline: Discipline = "gimnasio";
    void notAZoneDiscipline;

    const endurance: Discipline[] = ["natacion", "ciclismo", "carrera"];
    for (const code of endurance) {
      expect(INTENT_DISCIPLINES).toContain(code);
    }
    expect(INTENT_DISCIPLINES).toHaveLength(endurance.length + 1);
  });

  it("solo gimnasio se marca como NO-resistencia (no tiene banda de calidad)", () => {
    const nonEndurance = INTENT_DISCIPLINES.filter((c) => !INTENT_DISCIPLINE_META[c].isEndurance);
    expect(nonEndurance).toEqual(["gimnasio"]);
  });

  it("todas tienen etiqueta y placeholder", () => {
    for (const code of INTENT_DISCIPLINES) {
      expect(INTENT_DISCIPLINE_META[code].label.length).toBeGreaterThan(0);
      expect(INTENT_DISCIPLINE_META[code].placeholder.length).toBeGreaterThan(0);
    }
  });

  it("isIntentDisciplineCode acepta las 4 y rechaza cualquier otra", () => {
    for (const code of INTENT_DISCIPLINES) expect(isIntentDisciplineCode(code)).toBe(true);
    expect(isIntentDisciplineCode("trail")).toBe(false);
    expect(isIntentDisciplineCode("")).toBe(false);
  });
});

describe("normalizeIntentText", () => {
  it('"" / espacios / null / undefined son el MISMO estado: null', () => {
    for (const raw of ["", "   ", "\n\t ", null, undefined]) {
      expect(normalizeIntentText(raw)).toBeNull();
    }
  });

  it("trima el texto real", () => {
    expect(normalizeIntentText("  Volumen en Z2  ")).toBe("Volumen en Z2");
  });
});

describe("clampQualityEmphasis", () => {
  it("recorta al rango del CHECK y redondea", () => {
    expect(clampQualityEmphasis(-7)).toBe(QUALITY_EMPHASIS_MIN);
    expect(clampQualityEmphasis(9)).toBe(QUALITY_EMPHASIS_MAX);
    expect(clampQualityEmphasis(1.4)).toBe(1);
    expect(clampQualityEmphasis(0)).toBe(0);
  });

  it("un valor no numérico cae a 0 (doctrina por defecto), no a NaN", () => {
    expect(clampQualityEmphasis(Number.NaN)).toBe(0);
  });
});

describe("emptyDisciplineIntent", () => {
  it("activar un chip crea una fila neutra: participa, sin frase, sin tocar doctrina", () => {
    expect(emptyDisciplineIntent("gimnasio")).toEqual({
      disciplineCode: "gimnasio",
      intentText: null,
      qualityEmphasis: 0,
      qualityBand: null,
    });
  });
});

describe("sameDisciplineIntents", () => {
  const swim: BlockDisciplineIntent = {
    disciplineCode: "natacion",
    intentText: "Técnica",
    qualityEmphasis: 1,
    qualityBand: "mid",
  };
  const gym: BlockDisciplineIntent = {
    disciplineCode: "gimnasio",
    intentText: null,
    qualityEmphasis: 0,
    qualityBand: null,
  };

  it("no depende del orden (la clave es discipline_code)", () => {
    expect(sameDisciplineIntents([swim, gym], [gym, swim])).toBe(true);
  });

  it('"" y null en la frase NO cuentan como cambio', () => {
    expect(sameDisciplineIntents([{ ...gym, intentText: "  " }], [gym])).toBe(true);
  });

  it("detecta un cambio de énfasis, de banda o de frase", () => {
    expect(sameDisciplineIntents([swim], [{ ...swim, qualityEmphasis: 2 }])).toBe(false);
    expect(sameDisciplineIntents([swim], [{ ...swim, qualityBand: "high" }])).toBe(false);
    expect(sameDisciplineIntents([swim], [{ ...swim, intentText: "Otra cosa" }])).toBe(false);
  });

  it("detecta activar o desactivar una disciplina", () => {
    expect(sameDisciplineIntents([swim], [swim, gym])).toBe(false);
    expect(sameDisciplineIntents([swim, gym], [swim])).toBe(false);
    // Mismo número de filas, disciplina distinta.
    expect(sameDisciplineIntents([gym], [{ ...gym, disciplineCode: "carrera" }])).toBe(false);
  });
});

describe("sortDisciplineIntents", () => {
  it("ordena por INTENT_DISCIPLINES, no alfabéticamente", () => {
    const rows = ["gimnasio", "carrera", "natacion"].map(
      (c) => emptyDisciplineIntent(c as (typeof INTENT_DISCIPLINES)[number]),
    );
    expect(sortDisciplineIntents(rows).map((r) => r.disciplineCode)).toEqual([
      "natacion",
      "carrera",
      "gimnasio",
    ]);
  });

  it("no muta el array de entrada", () => {
    const rows = [emptyDisciplineIntent("gimnasio"), emptyDisciplineIntent("natacion")];
    sortDisciplineIntents(rows);
    expect(rows[0].disciplineCode).toBe("gimnasio");
  });
});

describe("sentinela del <Select> de banda (§7, @base-ui no acepta value=\"\")", () => {
  it("NO_QUALITY_BAND no colisiona con ninguna banda real", () => {
    expect(NO_QUALITY_BAND).toBe("__none__");
    expect(isQualityBand(NO_QUALITY_BAND)).toBe(false);
    expect(isQualityBand("mid")).toBe(true);
    expect(isQualityBand("high")).toBe(true);
  });
});
