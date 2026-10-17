import { describe, expect, it } from "vitest";

import {
  FACTOR_DESCARGA_POR_DEFECTO,
  PORCENTAJES_DE_DESCARGA,
  SUELO_FACTOR_DESCARGA,
  TECHO_FACTOR_DESCARGA,
  acotarFactorDeDescarga,
  factorDeDescarga,
  factorDeDescargaPorDefecto,
  porcentajeDeFactor,
} from "./factor-de-descarga";
import { MICROCYCLE_TYPE_FACTORS } from "./microcycle-type-factors";
import { DELOAD_HOURS_MULTIPLIER } from "./block-modes";

describe("factorDeDescarga (decisión del entrenador del 17-oct-2026)", () => {
  it("por nº de cargas del ciclo: 1+1 0,80 · 2+1 0,75 · 3+1 0,70 · 4+1 o más 0,65", () => {
    expect(factorDeDescarga(1)).toBe(0.8);
    expect(factorDeDescarga(2)).toBe(0.75);
    expect(factorDeDescarga(3)).toBe(0.7);
    expect(factorDeDescarga(4)).toBe(0.65);
    expect(factorDeDescarga(5)).toBe(0.65);
    expect(factorDeDescarga(9)).toBe(0.65);
  });

  it("menos de una carga, o un número que no lo es, se trata como 1+1", () => {
    expect(factorDeDescargaPorDefecto(0)).toBe(0.8);
    expect(factorDeDescargaPorDefecto(-3)).toBe(0.8);
    expect(factorDeDescargaPorDefecto(Number.NaN)).toBe(0.8);
  });

  it("el ajuste del entrenador manda, acotado al suelo (0,60) y al techo (0,95)", () => {
    expect(factorDeDescarga(3, 0.8)).toBe(0.8);
    expect(factorDeDescarga(4, 0.9)).toBe(0.9);
    expect(factorDeDescarga(3, 0.4)).toBe(SUELO_FACTOR_DESCARGA);
    expect(factorDeDescarga(3, 1)).toBe(TECHO_FACTOR_DESCARGA);
    expect(acotarFactorDeDescarga(0.6)).toBe(0.6);
    expect(acotarFactorDeDescarga(0.95)).toBe(0.95);
  });

  it("sin ajuste (null, undefined, 0, NaN) = la tabla", () => {
    expect(factorDeDescarga(3, null)).toBe(0.7);
    expect(factorDeDescarga(3, undefined)).toBe(0.7);
    expect(factorDeDescarga(3, 0)).toBe(0.7);
    expect(factorDeDescarga(3, Number.NaN)).toBe(0.7);
  });

  it("los chips del pop-up incluyen todos los defectos y respetan suelo y techo", () => {
    for (const n of [1, 2, 3, 4]) expect(PORCENTAJES_DE_DESCARGA).toContain(porcentajeDeFactor(factorDeDescarga(n)));
    for (const p of PORCENTAJES_DE_DESCARGA) {
      expect(p / 100).toBeGreaterThanOrEqual(SUELO_FACTOR_DESCARGA);
      expect(p / 100).toBeLessThanOrEqual(TECHO_FACTOR_DESCARGA);
    }
  });

  it("es la fuente única: el REC del tipo de semana y el modo «descarga» leen el defecto (3+1)", () => {
    expect(FACTOR_DESCARGA_POR_DEFECTO).toBe(0.7);
    expect(MICROCYCLE_TYPE_FACTORS.REC).toBe(FACTOR_DESCARGA_POR_DEFECTO);
    expect(DELOAD_HOURS_MULTIPLIER).toBe(FACTOR_DESCARGA_POR_DEFECTO);
  });
});
