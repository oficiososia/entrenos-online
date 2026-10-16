/**
 * «DERIVADAS QUE ROMPEN UN RECHAZO = 0» — sobre sus peldaños reales (fixture
 * del SELECT del 15-oct), los diez niveles de las nueve celdas del oráculo. Y
 * cada ley, rota a propósito, se caza: si el verificador no viera nada, el cero
 * no diría nada.
 */
import { describe, expect, it } from "vitest";

import { CELDAS_ORACULO, celdaDeFixture } from "@/lib/library/derivar/oraculo-fixture";
import { rejillaDeNivel } from "@/lib/library/rejilla-derivada";

import { contarNivel, motivoDeRechazo } from "./rejilla";

describe("la rejilla derivada no ofrece nada que rompa una ley suya", () => {
  it("cero derivadas rotas en los diez niveles de las nueve celdas", () => {
    let derivadas = 0;
    const rotas: string[] = [];
    for (const fija of CELDAS_ORACULO) {
      const celda = celdaDeFixture(fija);
      for (let n = 1; n <= 10; n++) {
        const c = contarNivel(celda.disciplina, celda.zona, rejillaDeNivel(celda, n), `${fija.zona}|N${n}`);
        derivadas += c.derivadas;
        rotas.push(...c.rotas);
      }
    }
    expect(derivadas).toBeGreaterThan(100);
    expect(rotas).toEqual([]);
  }, 60_000);
});

describe("cada ley, rota a propósito, se caza", () => {
  it("30 repeticiones", () => {
    expect(motivoDeRechazo("natacion", "Z6", "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "mas_vol", "3x(200Z6 r=100Z1 + 9x50 Z6 C/1’ )R=200Z1")).toMatch(/<30/);
  });

  it("una −vol que no baja y una +vol que no sube", () => {
    expect(motivoDeRechazo("carrera", "Z4", "6x4’Z4 r=2’Z1", "menos_vol", "6x5’Z4 r=2’Z1")).toMatch(/no baja/);
    expect(motivoDeRechazo("carrera", "Z4", "6x4’Z4 r=2’Z1", "mas_vol", "6x3’30Z4 r=2’Z1")).toMatch(/no sube/);
  });

  it("un salto de más de un tercio", () => {
    expect(motivoDeRechazo("carrera", "Z4", "2x25’ Z4 r=5’ Z1", "menos_vol", "1x25’ Z4 r=5’ Z1")).not.toBeNull();
  });

  it("n = 1 con una recuperación detrás", () => {
    expect(motivoDeRechazo("carrera", "Z4", "2x25’ Z4 r=5’ Z1", "mas_dens", "1x50’ Z4 r=5’ Z1")).toMatch(/1x|salto/);
  });

  it("una distancia que no es múltiplo de 25 en el agua", () => {
    expect(motivoDeRechazo("natacion", "Z6", "3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1", "menos_vol", "3x(200Z6 r=100Z1 + 4x90Z6 C/1’45)R=200Z1")).toMatch(/25/);
  });

  it("mover una r= o una R= en metros", () => {
    expect(motivoDeRechazo("natacion", "Z6", "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "menos_vol", "3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=175Z1")).toMatch(/R=175/);
    expect(motivoDeRechazo("natacion", "Z6", "3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", "menos_vol", "3x(200Z6 r=75Z1 + 7x50 Z6 C/1’ )R=200Z1")).toMatch(/r=75/);
  });

  it("una recuperación en TIEMPO sí se puede mover (su menosRecup de carrera)", () => {
    expect(motivoDeRechazo("carrera", "Z4", "2x25’ Z4 r=5’ Z1", "mas_dens", "2x25’ Z4 r=4’30 Z1")).toBeNull();
  });

  it("y sus casillas del §4 pasan", () => {
    expect(motivoDeRechazo("carrera", "Z4", "6x4’Z4 r=2’Z1", "menos_vol", "6x3’30Z4 r=2’Z1")).toBeNull();
    expect(motivoDeRechazo("natacion", "Z6", "3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1", "menos_vol", "3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1")).toBeNull();
  });
});
