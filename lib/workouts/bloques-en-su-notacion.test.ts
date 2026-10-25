import { describe, expect, it } from "vitest";

import { bloquesDeLaLinea, cicloDelBloque, repartoQueNoCuadra } from "./bloques-en-su-notacion";

// Su lunes del 19-oct tal como lo pega TP: la sesión entera en una línea.
const LUNES_TP = `4x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 6x200/20"Z1 variado 200Z1`;

describe("bloquesDeLaLinea — su TP en una sola línea", () => {
  it("cada bloque con sus repeticiones y su dosis, también el suelto del final", () => {
    expect(bloquesDeLaLinea(LUNES_TP).map((b) => [b.tipo, b.reps, b.dosis])).toEqual([
      ["repeticiones", 4, 100],
      ["repeticiones", 6, 100],
      ["repeticiones", 8, 50],
      ["repeticiones", 6, 200],
      ["suelto", 1, 200],
    ]);
  });
  it("un suelto más largo que la dosis no es una pieza («600 AL.» tras «6x100»), y el «-----» corta", () => {
    const l = `2x100/10" Z1 6x100/10" 25PROG 75Z1 600 AL. 50 ESP 50Z1 6x100/10". 1X 1Z1`;
    expect(bloquesDeLaLinea(l).map((b) => b.dosis)).toEqual([100, 100, 600, 100]);
    expect(bloquesDeLaLinea(`5x200/10" BR PA 8x25/10" PN ------------ 100Z1`).map((b) => b.dosis)).toEqual([200, 25, 100]);
  });
  it("el ciclo: «PROG 1-4» en 8 es 4; la rotación «2- A … 2- E» en 10 es 10; si no cuadra con sus reps, ninguno", () => {
    const [a, , c] = bloquesDeLaLinea(LUNES_TP);
    expect(cicloDelBloque(a!)).toBe(2);
    expect(cicloDelBloque(c!)).toBe(4);
    expect(cicloDelBloque(bloquesDeLaLinea(`10x75/10" 2- Z1 2- RESP 2- TCA 2- PN 2- PROG`)[0]!)).toBe(10);
    expect(cicloDelBloque(bloquesDeLaLinea(`12x75/10" 2- Z1 2- RESP 2- TCA 2- PN 2- PROG`)[0]!)).toBe(1);
  });
});

describe("repartoQueNoCuadra — las piezas suman su dosis", () => {
  it("«1- 25 REM-25 Z1 1- 50 Z1» en 100 no cuadra (el juicio v2)", () => {
    expect(repartoQueNoCuadra(`6x100/15" TUBO 1- 25 REM-25 Z1 1- 50 Z1`)).toEqual([`«6x100/15" TUBO 1- 25 REM-25 Z1 1- 50 Z1»: 50 m en una repetición de 100`]);
  });
  it("sus repartos que sí cuadran: dosis entera, un divisor, sus cuentas, sin contar PROG ni ciclos", () => {
    for (const t of [
      `8x50/10" 25PMD-25prog`,
      `8x100/10" br pa tubo (25 REM-25Z1)`,
      `6x100/15" 50PROG 1-3 / 50Z1`,
      `4x150/15" 50Z1-25BZ`,
      `2x400/20" 100Z1-100 (puños-ok-manos-prog)-100Z1-100RESC C3-C5`,
      `6x150/15" 3/50Z1-25ESP 3/25N1BZO-50Z1`,
      `2x100/15" 5CL PROG - 5CLZ1`,
      `200/20" prog 0-100 100PN 4POS.`,
      `Nado 2.500 m: 10x100 Z3 r20"`,
    ]) {
      expect(repartoQueNoCuadra(t), t).toEqual([]);
    }
  });
});
