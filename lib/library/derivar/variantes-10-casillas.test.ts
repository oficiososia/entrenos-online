/**
 * Las diez casillas reales de `docs/progresiones-10-casillas.md` (leídas de
 * producción el 20-dic): −vol y +vol con el generador nuevo
 * (`alternativasDeVolumen`), que es el que pinta la rejilla desde el 21-dic.
 * Cada caso fija la variante «nuevo» del documento.
 */
import { describe, expect, it } from "vitest";

import { alternativasDeVolumen, validarVariante } from "./variantes";

type Disc = "carrera" | "ciclismo";
const CASILLAS: Array<{ celda: string; disc: Disc; zona: string; texto: string; menos: string; mas: string }> = [
  { celda: "Carrera Z4 desarrollo N7", disc: "carrera", zona: "Z4", texto: "10x4’Z4 r=1’20\"Z1", menos: "9x4’Z4 r=1’20\"Z1", mas: "11x4’Z4 r=1’20\"Z1" },
  { celda: "Carrera Z5 desarrollo N9", disc: "carrera", zona: "Z5", texto: "2x(3x800Z5 r=3’ +4x500Z5 r=1’)r=3’", menos: "2x(3x800Z5 r=3’ +3x500Z5 r=1’)r=3’", mas: "2x(3x800Z5 r=3’ +5x500Z5 r=1’)r=3’" },
  { celda: "Carrera Z5 mantenimiento N4", disc: "carrera", zona: "Z5", texto: "9x1’Z5 r=1’Z1", menos: "8x1’Z5 r=1’Z1", mas: "10x1’Z5 r=1’Z1" },
  { celda: "Ciclismo Z4 mantenimiento N10", disc: "ciclismo", zona: "Z4", texto: "13x2’ PZ4 en llano. R’:2’PZ1", menos: "12x2’ PZ4 en llano. R’:2’PZ1", mas: "14x2’ PZ4 en llano. R’:2’PZ1" },
  { celda: "Carrera Z5 progresión N3", disc: "carrera", zona: "Z5", texto: "2x7’ Z5 R=5’Z1", menos: "2x6’ Z5 R=4’15Z1", mas: "2x8’ Z5 R=5’45Z1" },
  { celda: "Carrera Z4 mantenimiento N10 (2x8)", disc: "carrera", zona: "Z4", texto: "2x(8x2’Z4 r=1’Z1) r=3’Z1", menos: "2x(7x2’Z4 r=1’Z1) r=3’Z1", mas: "2x(9x2’Z4 r=1’Z1) r=3’Z1" },
  { celda: "Carrera Z4 desarrollo N3", disc: "carrera", zona: "Z4", texto: "8x3’Z4 r=1’ Z1", menos: "7x3’Z4 r=1’ Z1", mas: "9x3’Z4 r=1’ Z1" },
  { celda: "Carrera Z5 habilidad N8", disc: "carrera", zona: "Z5", texto: "2x4000Z5 r=5’Z1", menos: "2x3500Z5 r=4’30Z1", mas: "2x4500Z5 r=5’30Z1" },
  { celda: "Carrera Z4 mantenimiento N10 (3x10)", disc: "carrera", zona: "Z4", texto: "3x10’Z4 r=3’Z1", menos: "3x9’Z4 r=2’45Z1", mas: "3x11’Z4 r=3’15Z1" },
  { celda: "Carrera Z5 mantenimiento N5", disc: "carrera", zona: "Z5", texto: "7x1’30\"Z5 r=1’30\"Z1", menos: "6x1’30\"Z5 r=1’30\"Z1", mas: "8x1’30\"Z5 r=1’30\"Z1" },
];

const sinEspacios = (t: string) => t.replace(/\s+/g, "");

describe("−vol y +vol con el generador nuevo, en las diez casillas del documento", () => {
  for (const c of CASILLAS) {
    it(`${c.celda}: ${c.texto}`, () => {
      const menos = alternativasDeVolumen(c.texto, c.disc, c.zona, "menos_vol").validas[0]?.texto;
      const mas = alternativasDeVolumen(c.texto, c.disc, c.zona, "mas_vol").validas[0]?.texto;
      expect(sinEspacios(menos ?? "∅")).toBe(sinEspacios(c.menos));
      expect(sinEspacios(mas ?? "∅")).toBe(sinEspacios(c.mas));
    });
  }

  it("las dos que el motor de antes no cumplía (2x4000 y 2x7’) las tumba el validador", () => {
    expect(validarVariante("2x4000Z5 r=5’Z1", "2x3000Z5 r=5’Z1", "menos_vol", "carrera", "Z5").ok).toBe(false);
    expect(validarVariante("2x4000Z5 r=5’Z1", "2x5000Z5 r=5’Z1", "mas_vol", "carrera", "Z5").ok).toBe(false);
    expect(validarVariante("2x7’ Z5 R=5’Z1", "2x6’ Z5 R=5’Z1", "menos_vol", "carrera", "Z5").ok).toBe(false);
  });

  it("todas las alternativas que devuelve cumplen su columna", () => {
    for (const c of CASILLAS) {
      for (const col of ["menos_vol", "mas_vol"] as const) {
        for (const v of alternativasDeVolumen(c.texto, c.disc, c.zona, col).validas) {
          expect(validarVariante(c.texto, v.texto, col, c.disc, c.zona).ok).toBe(true);
        }
      }
    }
  });
});
