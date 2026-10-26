import { describe, it, expect } from "vitest";
import {
  esAjusteDeSubida,
  rampaDeCargas,
  rampaDeLaLarga,
  redondearSubida,
  ritmoDeSubida,
  RITMOS_DE_SUBIDA,
  subidaPorSemana,
  SUBIDA_DE_LA_LARGA_POR_PASO,
  SUBIDA_POR_SEMANA_POR_DEFECTO,
  TECHO_SUBIDA_POR_SEMANA,
  textoDeSubida,
} from "./rampa-del-ciclo";

const r3 = (xs: number[]) => xs.map((x) => Math.round(x * 1000) / 1000);

describe("rampaDeCargas — la subida es POR SEMANA de carga", () => {
  it("un 3+1 con la suya: 1,00 · 1,04 · 1,08", () => {
    expect(r3(rampaDeCargas(3))).toEqual([1, 1.04, 1.08]);
  });

  it("un 4+1 sube un paso más (cada semana lo mismo)", () => {
    expect(r3(rampaDeCargas(4))).toEqual([1, 1.04, 1.08, 1.12]);
  });

  it("una carga sola vale 1; cero o basura, nada", () => {
    expect(rampaDeCargas(1)).toEqual([1]);
    expect(rampaDeCargas(0)).toEqual([]);
    expect(rampaDeCargas(Number.NaN)).toEqual([]);
  });

  it("el ajuste manda, acotado de 0 a 0,15", () => {
    expect(r3(rampaDeCargas(3, 0))).toEqual([1, 1, 1]);
    expect(r3(rampaDeCargas(3, 0.13))).toEqual([1, 1.13, 1.26]);
    expect(r3(rampaDeCargas(3, 2))).toEqual([1, 1.15, 1.3]);
    expect(r3(rampaDeCargas(3, -1))).toEqual([1, 1, 1]);
  });
});

describe("subidaPorSemana y sus ritmos", () => {
  it("sin ajuste usable, la suya (0,04, la mediana medida)", () => {
    expect(SUBIDA_POR_SEMANA_POR_DEFECTO).toBe(0.04);
    expect(subidaPorSemana()).toBe(0.04);
    expect(subidaPorSemana(null)).toBe(0.04);
    expect(subidaPorSemana(Number.POSITIVE_INFINITY)).toBe(0.04);
  });

  it("acota al techo", () => {
    expect(subidaPorSemana(9)).toBe(TECHO_SUBIDA_POR_SEMANA);
  });

  it("suave < la suya < rápida, y se reconocen", () => {
    expect(RITMOS_DE_SUBIDA.suave).toBeLessThan(RITMOS_DE_SUBIDA.suya);
    expect(RITMOS_DE_SUBIDA.suya).toBeLessThan(RITMOS_DE_SUBIDA.rapida);
    expect(ritmoDeSubida(null)).toBe("suya");
    expect(ritmoDeSubida(0.065)).toBe("rapida");
    expect(ritmoDeSubida(0.02)).toBe("suave");
    expect(ritmoDeSubida(0.13)).toBeNull();
  });

  it("lo guardable, el redondeo y el texto", () => {
    expect(esAjusteDeSubida(0.13)).toBe(true);
    expect(esAjusteDeSubida(0.2)).toBe(false);
    expect(esAjusteDeSubida(-0.01)).toBe(false);
    expect(esAjusteDeSubida("0.1")).toBe(false);
    expect(redondearSubida(0.0650000001)).toBe(0.065);
    expect(textoDeSubida(0.065)).toBe("6,5 %");
    expect(textoDeSubida(0.04)).toBe("4 %");
  });
});

describe("rampaDeLaLarga", () => {
  it("+7,5 % por semana de carga, centrada en 1", () => {
    expect(r3(rampaDeLaLarga(3))).toEqual([0.925, 1, 1.075]);
    expect(r3(rampaDeLaLarga(4))).toEqual([0.888, 0.963, 1.038, 1.113]);
    expect(rampaDeLaLarga(1)).toEqual([1]);
    expect(rampaDeLaLarga(0)).toEqual([]);
  });

  it("el paso es un parámetro", () => {
    expect(SUBIDA_DE_LA_LARGA_POR_PASO).toBe(0.075);
    expect(r3(rampaDeLaLarga(3, 0))).toEqual([1, 1, 1]);
    expect(r3(rampaDeLaLarga(3, -1))).toEqual([0.925, 1, 1.075]);
  });
});
