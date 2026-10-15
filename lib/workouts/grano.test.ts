import { describe, expect, it } from "vitest";

import {
  GRANO_DE_DOSIS_M,
  GRANO_DE_DOSIS_S,
  dosisEnSuRejilla,
  granoDeDosis,
} from "./grano";

describe("granos de dosis — medidos sobre sus 2.341 peldaños de carrera y ciclismo", () => {
  it("el grano de tiempo crece con la dosis: 5\" · 15\" · 30\" · 1'", () => {
    expect(granoDeDosis(45, GRANO_DE_DOSIS_S)).toBe(5);
    expect(granoDeDosis(75, GRANO_DE_DOSIS_S)).toBe(15);
    expect(granoDeDosis(210, GRANO_DE_DOSIS_S)).toBe(30);
    expect(granoDeDosis(600, GRANO_DE_DOSIS_S)).toBe(60);
  });

  it("trocear su 6x4’ en siete escribe 3’30 (24'/7 = 3'26\")", () => {
    expect(dosisEnSuRejilla((24 * 60) / 7, GRANO_DE_DOSIS_S, "techo")).toBe(210);
  });

  it("concentrar su 6x4’ en cinco escribe 5’ (4'48\" → 5', ya en la rejilla de 1')", () => {
    expect(dosisEnSuRejilla((24 * 60) / 5, GRANO_DE_DOSIS_S, "techo")).toBe(300);
  });

  it("su 2x25’ en tres escribe 17’ (16'40\" → 17'), no 20'", () => {
    expect(dosisEnSuRejilla((50 * 60) / 3, GRANO_DE_DOSIS_S, "techo")).toBe(1020);
  });

  it("su 4x7’ en tres escribe 10’ (9'20\" → 10')", () => {
    expect(dosisEnSuRejilla((28 * 60) / 3, GRANO_DE_DOSIS_S, "techo")).toBe(600);
  });

  it("un valor que ya está en la rejilla no se mueve", () => {
    for (const v of [30, 75, 210, 300, 1500]) {
      expect(dosisEnSuRejilla(v, GRANO_DE_DOSIS_S, "techo")).toBe(v);
      expect(dosisEnSuRejilla(v, GRANO_DE_DOSIS_S, "suelo")).toBe(v);
    }
  });

  it("los metros fuera del agua: 50 · 500 · 1000", () => {
    expect(dosisEnSuRejilla(320, GRANO_DE_DOSIS_M, "cercana")).toBe(300);
    expect(dosisEnSuRejilla(2300, GRANO_DE_DOSIS_M, "cercana")).toBe(2500);
    expect(dosisEnSuRejilla(7400, GRANO_DE_DOSIS_M, "cercana")).toBe(7000);
  });
});
