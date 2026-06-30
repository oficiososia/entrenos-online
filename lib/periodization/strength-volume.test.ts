import { describe, it, expect } from "vitest";

import { strengthSessionsForPhase } from "./strength-volume";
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
