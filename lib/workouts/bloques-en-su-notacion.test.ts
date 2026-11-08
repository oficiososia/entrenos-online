import { describe, expect, it } from "vitest";

import { bloquesDeLaLinea, cicloDelBloque, metrosDelCambio, repartoQueNoCuadra } from "./bloques-en-su-notacion";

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

describe("metrosDelCambio — una repetición de más en SU notación (ronda 4c: los casos del AJUSTE y las sondas del validador)", () => {
  const mas = (txt: string, pieza: string) => {
    const [n, d] = pieza.split("x");
    return metrosDelCambio(txt, txt.replace(pieza, `${Number(n) + 1}x${d}`));
  };
  it("pegada a una pieza, la cabecera alcanza solo a ese grupo", () => {
    expect(mas(`8x25/10" 1Z4-1Z1 3x 2x200Z2/10"+3x100Z4/20" 200Z1`, "3x100")).toBe(300); // C4
    expect(mas(`---------- 3x 4x100/30" Z6 100. 50 ESP 50Z1 100. PN Z1`, "4x100")).toBe(300); // C7
    expect(mas(`8x75/10" 1-Z1 1-PROG Z3 2x 8x50/10" TUBO BR (25REM-25Z1) 8x25/10" PROG 1-4 22x100/10" BR PA Z2 200Z1`, "22x100")).toBe(100); // C3
    expect(mas(`200 RESP C3-C5 2X 6x75/10" 25 puño/mano 4x75/10" M-ESP-BZ 4x50/10" prog 1-4 11x200/10"Z2 BR PA`, "11x200")).toBe(200); // C4 d1
    expect(mas(`12x75/10" 2Z1-1EST ---- 3x 8x25/10" 1PROG-1suave 2x200/20" Z4 BR PA 8x50/15" Z5 200Z1`, "8x50")).toBe(50); // C17
    expect(mas(`8x75/10" 2Z1-2EST ---- 3x 6x25/10" 1PROG-1suave 2x200/20" Z4 BR PA 6x50/15" Z5 200Z1`, "2x200")).toBe(200); // C18
    expect(mas(`12x75/10" 2Z1-1EST ---- 3x 6x25/10" 1PROG-1suave 1º 2x400/30" Z4 BR PA 2º 4x200/20" pa`, "2x400")).toBe(400); // C15
    expect(mas(`6x100/10" TUBO ----- 2x 6x75/10". 25 PROG 200/10" VML 8x150/10" BR PA Z2 ----- 200z1`, "8x150")).toBe(150); // C13
    expect(mas(`3x\n4x25/15"Z8`, "4x25")).toBe(75);
  });
  it("con descripción o un trozo suelto, a su parte (C5, C6, C1); con una rotación, solo a su siguiente pieza (C19)", () => {
    expect(mas(`600 Z1 2X 1400Z1 5x200/15" Z2`, "5x200")).toBe(400);
    expect(mas(`200 resp c3-c5 ------ 3x BR PA Z2 400/20" 4x100/10" ----- 8x50/15" MMP`, "4x100")).toBe(300);
    expect(mas(`200 resp c3-c5 ------ 2x BR PA Z2 600/20" 6x100/10" ----- 8x50/15" MMP`, "6x100")).toBe(200);
    expect(mas(`8x50/10" prog 1-4 4X (1BRPA-1PA-1pa-1N) 400/30" Z2 2x200/20 Z2 200Z1`, "2x200")).toBe(200);
  });
  it("las vueltas de una cabecera o una dosis no son una repetición de una pieza: null (decide el lector)", () => {
    expect(metrosDelCambio(`3x 4x100/30" Z6`, `4x 4x100/30" Z6`)).toBeNull();
    expect(metrosDelCambio(`400Z1 8x 4x50/10" Z3 200Z1`, `400Z1 9x 4x50/10" Z3 200Z1`)).toBeNull();
    expect(metrosDelCambio(`8x500/30" Z1`, `8x600/30" Z1`)).toBeNull();
  });
});
