import { describe, expect, it } from "vitest";

import { corregirLaPrincipal, unirDescansosSeguidos } from "@/lib/library/pedido/descansos";
import { contraLoSuyo } from "@/lib/library/pedido/dureza";
import { sinParentesisDeUnaSola } from "@/lib/workouts/ley-dura";
import { horquillaDeDescanso, REPERTORIO_DE_DESCANSO_M } from "@/lib/workouts/repertorio-de-descanso";
import { descansoEnSuRejilla } from "@/lib/workouts/grano";

describe("su doctrina del descanso, de vuelta (repertorio-de-descanso.ts)", () => {
  it("sus extremos del 29-ago: ciclismo·Z4 1’-2’, carrera·Z4 30”-5’; ciclismo·Z5 sin población", () => {
    expect(horquillaDeDescanso("ciclismo", "Z4")).toMatchObject({ suelo: 60, techo: 120 });
    expect(horquillaDeDescanso("carrera", "Z4")).toMatchObject({ suelo: 30, techo: 300 });
    expect(horquillaDeDescanso("ciclismo", "Z5")).toBeNull();
    expect(REPERTORIO_DE_DESCANSO_M).toEqual([50, 100, 200]);
  });

  it("su rejilla del descanso: 5” por debajo de 2’, 30” desde ahí", () => {
    expect(descansoEnSuRejilla(118)).toBe(120);
    expect(descansoEnSuRejilla(37)).toBe(35);
    expect(descansoEnSuRejilla(200)).toBe(210);
  });
});

describe("corregirLaPrincipal", () => {
  it("su pedido: «3x(5'PZ4 r=2'PZ2)R=10'» → «3x5'PZ4 r=2'PZ2»", () => {
    expect(sinParentesisDeUnaSola("3x(5'PZ4 r=2'PZ2)R=10'")).toBe("3x5'PZ4 r=2'PZ2");
    const c = corregirLaPrincipal("3x(5'PZ4 r=2'PZ2)R=10'", "ciclismo", "Z4", 120);
    expect(c.texto).toBe("3x5'PZ4 r=2'PZ2");
  });

  it("sin r= dentro, la R= de fuera pasa a ser su r=", () => {
    expect(sinParentesisDeUnaSola("6x(5' PZ4)R=3'")).toBe("6x5' PZ4 r=3'");
  });

  it("lo que él dijo manda (también sobre sus extremos)", () => {
    expect(corregirLaPrincipal("4x6’ Z4 r=1’ Z1", "carrera", "Z4", 150).texto).toBe("4x6’ Z4 r=2’30\" Z1");
  });

  it("bici y carrera: dentro de sus extremos no se toca; fuera, a su extremo", () => {
    expect(corregirLaPrincipal("5x6’ PZ4 r=1’30\" PZ1", "ciclismo", "Z4", null)).toEqual({ texto: "5x6’ PZ4 r=1’30\" PZ1", correcciones: [] });
    expect(corregirLaPrincipal("5x6’ PZ4 r=4’ PZ1", "ciclismo", "Z4", null).texto).toBe("5x6’ PZ4 r=2’ PZ1");
    expect(corregirLaPrincipal("10x1’ Z4 r=15\" Z1", "carrera", "Z4", null).texto).toBe("10x1’ Z4 r=30\" Z1");
    // Su notación «R’:1’PZ1» (dentro de la serie, con mayúscula) se lee igual.
    expect(corregirLaPrincipal("16x1’ PZ4 en llano R’:3’PZ1", "ciclismo", "Z4", null).texto).toBe("16x1’ PZ4 en llano R’:2’PZ1");
  });

  it("donde no hay población suya no se toca (ciclismo·Z5)", () => {
    expect(corregirLaPrincipal("5x3’ PZ5 r=6’ PZ1", "ciclismo", "Z5", null).correcciones).toEqual([]);
  });

  it("entre bloques, su horquilla de R=: carrera·Z5 1’-5’", () => {
    expect(corregirLaPrincipal("2x(4x2’Z5 r=2’Z1)r=8’Z1", "carrera", "Z5", null).texto).toBe("2x(4x2’Z5 r=2’Z1)r=5’Z1");
  });

  it("nado: el r= en metros se elige de su lista {50, 100, 200}; la salida no se toca", () => {
    expect(corregirLaPrincipal("3x(5x100Z6 C/1’40\") r=150Z1", "natacion", "Z6", null).texto).toBe("3x(5x100Z6 C/1’40\") r=150Z1");
    expect(corregirLaPrincipal("8x100Z4 r=75", "natacion", "Z4", null).texto).toBe("8x100Z4 r=100");
  });
});

describe("contraLoSuyo", () => {
  const SUYOS = ["4x8’ PZ4 r=2’ PZ1", "3x10’ PZ4 r=2’ PZ1", "16x1’ PZ4 r=1’ PZ1"];

  it("lo que cabe en lo suyo no dice nada", () => {
    expect(contraLoSuyo("5x6’ PZ4 r=2’ PZ1", SUYOS, "ciclismo", "Z4", 10)).toEqual([]);
  });

  it("mucho más trabajo en zona que su peldaño más grande: lo dice con las cifras", () => {
    expect(contraLoSuyo("6x10’ PZ4 r=2’ PZ1", SUYOS, "ciclismo", "Z4", 10).join()).toMatch(/lleva 60’ de trabajo en Z4 y el peldaño más grande de N10 lleva 32’/);
  });

  it("sin peldaños suyos, o en Z1-Z2, no se inventa listón", () => {
    expect(contraLoSuyo("6x10’ PZ4 r=2’ PZ1", [], "ciclismo", "Z4", 10)).toEqual([]);
    expect(contraLoSuyo("180’ Z2", ["60’ Z2"], "ciclismo", "Z2", 10)).toEqual([]);
  });
});

describe("unirDescansosSeguidos (arriba, fuera de grupos)", () => {
  it("la R= colgando detrás de la serie se quita: «4x8' PZ4 r=2' PZ2 R=2' PZ1» → «4x8' PZ4 r=2' PZ2»", () => {
    expect(unirDescansosSeguidos("4x8' PZ4 r=2' PZ2 R=2' PZ1", "ciclismo").texto).toBe("4x8' PZ4 r=2' PZ2");
  });

  it("dos sueltos pegados pasan a uno con la suma", () => {
    expect(unirDescansosSeguidos("10' PZ4 r=2' PZ1 R=3' PZ1 10' PZ4", "ciclismo").texto).toBe("10' PZ4 r=5' PZ1 10' PZ4");
  });

  it("su R= entre series, con más trabajo detrás, no se toca", () => {
    const t = "4x3' PZ4 r=1' R=4' 4x3' PZ4 r=1'";
    expect(unirDescansosSeguidos(t, "ciclismo")).toEqual({ texto: t, correccion: null });
  });
});
