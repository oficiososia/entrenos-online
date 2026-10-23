import { describe, it, expect } from "vitest";
import {
  rampaDeCargas,
  rampaDeLaLarga,
  subidaDelCiclo,
  SUBIDA_DE_LA_LARGA_POR_PASO,
  SUBIDA_DEL_CICLO_POR_DEFECTO,
  TECHO_SUBIDA_DEL_CICLO,
} from "./rampa-del-ciclo";

const r3 = (xs: number[]) => xs.map((x) => Math.round(x * 1000) / 1000);

describe("rampaDeCargas", () => {
  it("un 3+1 por defecto: 1,00 · 1,035 · 1,07 (su +7 % de la semana 1 a la 3)", () => {
    expect(r3(rampaDeCargas(3))).toEqual([1, 1.035, 1.07]);
  });

  it("la subida es la del ciclo entero: un 4+1 llega al mismo 1,07", () => {
    expect(r3(rampaDeCargas(4))).toEqual([1, 1.023, 1.047, 1.07]);
  });

  it("una carga sola vale 1; cero o basura, nada", () => {
    expect(rampaDeCargas(1)).toEqual([1]);
    expect(rampaDeCargas(0)).toEqual([]);
    expect(rampaDeCargas(Number.NaN)).toEqual([]);
  });

  it("el ajuste manda, acotado de 0 a 0,5", () => {
    expect(r3(rampaDeCargas(3, 0))).toEqual([1, 1, 1]);
    expect(r3(rampaDeCargas(3, 0.1))).toEqual([1, 1.05, 1.1]);
    expect(r3(rampaDeCargas(3, 2))).toEqual([1, 1.25, 1.5]);
    expect(r3(rampaDeCargas(3, -1))).toEqual([1, 1, 1]);
  });
});

describe("subidaDelCiclo", () => {
  it("sin ajuste usable, la de por defecto (0,07)", () => {
    expect(SUBIDA_DEL_CICLO_POR_DEFECTO).toBe(0.07);
    expect(subidaDelCiclo()).toBe(0.07);
    expect(subidaDelCiclo(null)).toBe(0.07);
    expect(subidaDelCiclo(Number.POSITIVE_INFINITY)).toBe(0.07);
  });

  it("acota al techo", () => {
    expect(subidaDelCiclo(9)).toBe(TECHO_SUBIDA_DEL_CICLO);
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
