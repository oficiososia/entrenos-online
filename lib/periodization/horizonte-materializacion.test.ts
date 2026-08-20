/**
 * horizonte-materializacion.test.ts — el interruptor, la cascada de doctrina y
 * el reparto de semanas. Todo puro: sin BD y sin reloj (se inyecta `today`).
 */

import { describe, it, expect } from "vitest";

import {
  HORIZONTE_ENV_FLAG,
  HORIZONTE_SEMANAS_POR_DEFECTO,
  isHorizonteEnabled,
  resolverHorizonte,
} from "./doctrina-horizonte";
import {
  estaDentroDelHorizonte,
  resolverAlcanceMaterializacion,
} from "./horizonte-materializacion";

/* -------------------------------------------------------------------------- */
/* El interruptor                                                              */
/* -------------------------------------------------------------------------- */

describe("isHorizonteEnabled — apagado salvo que alguien lo encienda a propósito", () => {
  it("apagado sin variable, con la variable vacía y con cualquier basura", () => {
    expect(isHorizonteEnabled({})).toBe(false);
    expect(isHorizonteEnabled({ [HORIZONTE_ENV_FLAG]: "" })).toBe(false);
    expect(isHorizonteEnabled({ [HORIZONTE_ENV_FLAG]: "0" })).toBe(false);
    expect(isHorizonteEnabled({ [HORIZONTE_ENV_FLAG]: "false" })).toBe(false);
    expect(isHorizonteEnabled({ [HORIZONTE_ENV_FLAG]: "quizá" })).toBe(false);
  });

  it("encendido con 1/true/on/si/sí, en cualquier caja y con espacios", () => {
    for (const v of ["1", "true", "TRUE", "on", " On ", "si", "sí"]) {
      expect(isHorizonteEnabled({ [HORIZONTE_ENV_FLAG]: v })).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* La cascada doctrina → atleta → plan                                         */
/* -------------------------------------------------------------------------- */

describe("resolverHorizonte — cascada de tres niveles, con el ORIGEN siempre visible", () => {
  it("sin nada, la doctrina: 2 semanas (la de hoy y la siguiente)", () => {
    expect(resolverHorizonte()).toEqual({
      semanas: HORIZONTE_SEMANAS_POR_DEFECTO,
      origen: "doctrina",
    });
    expect(HORIZONTE_SEMANAS_POR_DEFECTO).toBe(2);
  });

  it("el atleta manda sobre la doctrina", () => {
    expect(resolverHorizonte(null, { horizonte_semanas: 4 })).toEqual({
      semanas: 4,
      origen: "atleta",
    });
  });

  it("el plan manda sobre el atleta (gana el más específico)", () => {
    expect(resolverHorizonte({ horizonte_semanas: 6 }, { horizonte_semanas: 4 })).toEqual({
      semanas: 6,
      origen: "plan",
    });
  });

  it("un override basura NO se usa: cae al siguiente nivel", () => {
    // 0 dejaría al atleta sin la semana que está haciendo.
    expect(resolverHorizonte({ horizonte_semanas: 0 }, { horizonte_semanas: 3 }).origen).toBe("atleta");
    expect(resolverHorizonte({ horizonte_semanas: -2 }, null).origen).toBe("doctrina");
    expect(resolverHorizonte({ horizonte_semanas: 1.5 }, null).origen).toBe("doctrina");
    expect(resolverHorizonte({ horizonte_semanas: Number.NaN }, null).origen).toBe("doctrina");
  });

  it("NUNCA devuelve el número sin decir de dónde sale", () => {
    const r = resolverHorizonte();
    expect(["plan", "atleta", "doctrina"]).toContain(r.origen);
  });
});

/* -------------------------------------------------------------------------- */
/* El reparto de semanas                                                       */
/* -------------------------------------------------------------------------- */

// Jueves 2026-07-09; el lunes de la semana en curso es 2026-07-06.
const HOY = "2026-07-09";
const SEMANAS = [
  { id: "s-1", week_start: "2026-06-29" }, // offset −1 (vivida)
  { id: "s0", week_start: "2026-07-06" }, //  offset  0 (en curso)
  { id: "s1", week_start: "2026-07-13" }, //  offset  1
  { id: "s2", week_start: "2026-07-20" }, //  offset  2
  { id: "s3", week_start: "2026-07-27" }, //  offset  3
];
const DOCTRINA = { semanas: 2, origen: "doctrina" } as const;

describe("estaDentroDelHorizonte", () => {
  it("horizonte 2 = la semana en curso y la siguiente", () => {
    expect(estaDentroDelHorizonte("2026-07-06", 2, HOY)).toBe(true);
    expect(estaDentroDelHorizonte("2026-07-13", 2, HOY)).toBe(true);
    expect(estaDentroDelHorizonte("2026-07-20", 2, HOY)).toBe(false);
  });

  it("la semana EN CURSO está dentro de cualquier horizonte >= 1", () => {
    for (const n of [1, 2, 3, 12]) {
      expect(estaDentroDelHorizonte("2026-07-06", n, HOY)).toBe(true);
    }
  });

  it("el horizonte mira hacia DELANTE: una semana vivida nunca está dentro", () => {
    expect(estaDentroDelHorizonte("2026-06-29", 12, HOY)).toBe(false);
  });
});

describe("resolverAlcanceMaterializacion — el horizonte es un SUELO, no un techo", () => {
  it("sin nada materializado: entran la semana en curso y la siguiente; el resto queda como intención", () => {
    const r = resolverAlcanceMaterializacion(SEMANAS, { horizonte: DOCTRINA, today: HOY });
    expect(r.microcycleIds).toEqual(["s0", "s1"]);
    expect(r.dentroDelHorizonte).toEqual(["s0", "s1"]);
    expect(r.yaMaterializadasFuera).toEqual([]);
    expect(r.fueraDelHorizonte).toEqual(["s-1", "s2", "s3"]);
    expect(r.horizonte).toEqual(DOCTRINA);
  });

  it("SUELO · una semana ya materializada FUERA del horizonte sigue en el alcance (no se desmaterializa)", () => {
    const r = resolverAlcanceMaterializacion(SEMANAS, {
      horizonte: DOCTRINA,
      materializadas: ["s3"], // el atleta se fue de viaje y se le puso esa semana
      today: HOY,
    });
    expect(r.microcycleIds).toEqual(["s0", "s1", "s3"]);
    expect(r.yaMaterializadasFuera).toEqual(["s3"]);
    expect(r.fueraDelHorizonte).toEqual(["s-1", "s2"]);
  });

  it("SUELO · el plan que ya estaba escrito ENTERO se queda entero", () => {
    const todas = SEMANAS.map((s) => s.id);
    const r = resolverAlcanceMaterializacion(SEMANAS, {
      horizonte: DOCTRINA,
      materializadas: new Set(todas),
      today: HOY,
    });
    expect(r.microcycleIds).toEqual(todas);
    expect(r.fueraDelHorizonte).toEqual([]);
  });

  it("las tres listas son una PARTICIÓN: ni se pierde ni se duplica ninguna semana", () => {
    const r = resolverAlcanceMaterializacion(SEMANAS, {
      horizonte: DOCTRINA,
      materializadas: ["s2"],
      today: HOY,
    });
    const todas = [...r.dentroDelHorizonte, ...r.yaMaterializadasFuera, ...r.fueraDelHorizonte];
    expect(todas.slice().sort()).toEqual(SEMANAS.map((s) => s.id).slice().sort());
    expect(new Set(todas).size).toBe(SEMANAS.length);
    expect(r.microcycleIds).toEqual([...r.dentroDelHorizonte, ...r.yaMaterializadasFuera].sort((a, b) =>
      SEMANAS.findIndex((s) => s.id === a) - SEMANAS.findIndex((s) => s.id === b),
    ));
  });

  it("un horizonte mayor materializa más, y siempre incluye lo que ya incluía el menor", () => {
    const dos = resolverAlcanceMaterializacion(SEMANAS, { horizonte: DOCTRINA, today: HOY });
    const cuatro = resolverAlcanceMaterializacion(SEMANAS, {
      horizonte: { semanas: 4, origen: "plan" },
      today: HOY,
    });
    expect(cuatro.microcycleIds).toEqual(["s0", "s1", "s2", "s3"]);
    for (const id of dos.microcycleIds) expect(cuatro.microcycleIds).toContain(id);
  });

  it("plan vacío o sin semanas futuras: no revienta y no inventa ids", () => {
    expect(resolverAlcanceMaterializacion([], { horizonte: DOCTRINA, today: HOY }).microcycleIds).toEqual([]);
    const soloPasado = resolverAlcanceMaterializacion([SEMANAS[0]], { horizonte: DOCTRINA, today: HOY });
    expect(soloPasado.microcycleIds).toEqual([]);
    expect(soloPasado.fueraDelHorizonte).toEqual(["s-1"]);
  });
});
