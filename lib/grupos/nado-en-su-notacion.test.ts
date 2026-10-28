import { describe, expect, it } from "vitest";

import {
  aSusMetros,
  calentamientoDeSuRepertorio,
  comprobarEnSuNotacion,
  conZonaEnElCalentamiento,
  sueltosFueraDeSuGramatica,
  densidadQueNoSeConserva,
  formasConSuDensidad,
  materialDeSuNado,
  escalarEnSuNotacion,
  medirEnSuNotacion,
  mismaFuncionEnSuNotacion,
  nadoPorNivel,
  rellenoDelNado,
  progresivoEnLaVuelta,
  palabrasFueraDeSuGlosario,
  RANGO_POR_DEFECTO,
  rangoDeSusNados,
} from "./nado-en-su-notacion";

// Sus nados reales de la semana del 26-oct-2026 (los de Alejandro, escritos en la app).
const LUNES_26 = `Natación\n6x100/10" AL Z1\n3x200/20". 100X-100C3C5\n8x75/10" 25 Pn estilos - 50 Z1\n6x100/15" 50PROG 1-3 / 50Z1\n200 Z1`;
const MIERCOLES_26 = `Natación\n4x150/15" 50Z1-25BZ\n8x50/10" 25PMD-25prog\n4x150/15" AL VML\n8x25/10" Prog 1-4\n4x150/15" 25 sensaciones - 25 Z1\n8x50/10" 25X-25Z1`;
const JUEVES_26 = `Natación\n2x200/20" pa tubo\n2x\n4x25/20" AL OND SUB\n2x100/10" VML\n200/20" resp c3/c5\n6x50/10" 1Z1-1PROGZ3\n-----\n12x75/10" Z2\n-----\n200Z1`;
// Su miércoles del grupo Adarraga, en una sola línea como lo pega TP.
const MIERCOLES_TP = `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`;

describe("medirEnSuNotacion — línea a línea, con sus secciones", () => {
  it("sus metros, bloques y material, también en una sola línea de TP", () => {
    expect(medirEnSuNotacion(MIERCOLES_26, "Z1")).toMatchObject({ metros: 2800, bloques: 6, trozoMaximo: 150, sinMedir: [] });
    const tp = medirEnSuNotacion(MIERCOLES_TP, "Z1");
    expect(tp).toMatchObject({ metros: 3000, bloques: 5, metrosConMaterial: 1600, metrosConPalas: 800 });
  });
  it("«2x … -----» multiplica la sección", () => {
    expect(medirEnSuNotacion(JUEVES_26, "Z1").metros).toBe(3100);
  });
  it("su «6x100/15\" 50PROG 1-3 / 50Z1» se mide desde el 26-oct (la barra entre trozos)", () => {
    expect(medirEnSuNotacion(LUNES_26, "Z1")).toMatchObject({ metros: 2600, sinMedir: [] });
  });
});

describe("palabrasFueraDeSuGlosario — sin prosa, solo sus siglas", () => {
  it("sus siglas pegadas a un número cuentan («25PMD-25prog», «AL OND SUB», «resp c3/c5»)", () => {
    expect(palabrasFueraDeSuGlosario(`8x50/10" 25PMD-25prog\n4x25/20" AL OND SUB\n200/20" resp c3/c5\n2x200/10 MAT CRUZ\n8x25/10" 25DESC-25Z1`)).toEqual([]);
  });
  it("la prosa queda fuera; VML (virajes muy largos, confirmado el 26-oct), la X de estilos y «sensaciones» (28-oct), dentro", () => {
    expect(palabrasFueraDeSuGlosario(MIERCOLES_26)).toEqual([]);
    expect(palabrasFueraDeSuGlosario(`3x200/20" 100X-100Z1 RESP C3`)).toEqual([]);
    expect(palabrasFueraDeSuGlosario(`4x50Z1 TEC r=10" foco: respirar dentro del giro`)).toEqual(expect.arrayContaining(["foco", "respirar"]));
  });
  it("«RESP» suelto es su palabra (juicio v3)", () => {
    expect(palabrasFueraDeSuGlosario(`10x75/10" 2- Z1 2- RESP 2- TCA 2- PN 2- PROG`)).toEqual([]);
  });
});

describe("comprobarEnSuNotacion — lo que tumba una propuesta", () => {
  const ctx = { funcion: { zona: "Z1", metros: 3000 }, original: MIERCOLES_TP, rango: RANGO_POR_DEFECTO };
  const BUENA = `400 Z1\n8x100/10" AL Z1\n8x50/10" 25PMD-25Z1\n6x100/10" BR PA TUBO\n6x50/10" 25REM-25Z1\n8x25/10" PROG 1-4\n200 Z1`;
  it("una de su función, en su notación, con su material y sus piezas, pasa", () => {
    expect(comprobarEnSuNotacion(BUENA, ctx)).toEqual([]);
  });
  it("Z2 escrito en suave, metros fuera, prosa y respirar de lado con tubo, no", () => {
    expect(comprobarEnSuNotacion(BUENA.replace("8x25/10\" PROG 1-4", "8x25/10\" Z2"), ctx).join(" ")).toMatch(/Z2/);
    expect(comprobarEnSuNotacion(BUENA.replace("400 Z1", "1400 Z1"), ctx).join(" ")).toMatch(/suma 3900 m/);
    expect(comprobarEnSuNotacion(BUENA.replace("25REM-25Z1", "25REM-25Z1 foco agarre"), ctx).join(" ")).toMatch(/glosario/);
    expect(comprobarEnSuNotacion(BUENA.replace("BR PA TUBO", "BR PA TUBO RESP C3"), ctx).join(" ")).toMatch(/tubo/);
  });
  it("palas por encima del 30 % y material lejos del suyo, no", () => {
    const palas = `8x100/10" BR PA\n4x100/10" AL PA\n8x50/10" 25PMD-25Z1\n8x25/10" PROG 1-4\n400 Z1`;
    expect(comprobarEnSuNotacion(palas, ctx).join(" ")).toMatch(/palas en el/);
  });
});

describe("escalarEnSuNotacion y aSusMetros — por nivel, cambiando repeticiones", () => {
  it("su reparto interno sigue valiendo y los trozos cortos siguen pares", () => {
    expect(escalarEnSuNotacion(MIERCOLES_26, 0.74).split("\n").slice(1, 3)).toEqual([`3x150/15" 50Z1-25BZ`, `6x50/10" 25PMD-25prog`]);
    expect(escalarEnSuNotacion(JUEVES_26, 1.3)).toContain("\n2x\n");
  });
  it("a sus metros reales, sin romper sus pares ni el ciclo del PROG", () => {
    const a = aSusMetros(MIERCOLES_26, 2800 * 0.74);
    expect(a.dentro).toBe(true);
    expect(a.texto).toMatch(/\n(4|8)x25\/10" Prog 1-4/);
    // Los trozos cortos (≤ 50 m) siguen pares; los largos pueden ir impares (3x150).
    expect(a.texto).not.toMatch(/(^|\n)[13579]x(25|50)\//);
  });
  it("un «PROG 1-4» entre repeticiones escala en múltiplos de 4", () => {
    expect(escalarEnSuNotacion(`8x25/10" PROG 1-4`, 1.3)).toBe(`12x25/10" PROG 1-4`);
  });
});

describe("rangoDeSusNados y mismaFuncionEnSuNotacion", () => {
  it("el rango sale de sus ejemplos (P10-P90 de bloques con holgura, su trozo más largo)", () => {
    expect(rangoDeSusNados([LUNES_26, MIERCOLES_26, JUEVES_26])).toEqual({ bloques: [4, 8], trozoMaximo: 200 });
    expect(rangoDeSusNados([MIERCOLES_26])).toBe(RANGO_POR_DEFECTO);
  });
  it("un nado suyo vale tal cual si es de la zona del hueco y se mide entero", () => {
    expect(mismaFuncionEnSuNotacion(MIERCOLES_26, { zona: "Z1" })).toBe(true);
    expect(mismaFuncionEnSuNotacion(LUNES_26, { zona: "Z1" })).toBe(true); // desde el 26-oct se mide entero
  });
});

describe("la densidad de su principal es innegociable en una zona de trabajo", () => {
  const ORIGINAL_Z3 = `Nado 2.500 m: 10x100 Z3 r20"`;
  it("su descanso exacto y su volumen en zona ±5 %: «11x100/15\"» no; «5x200/20\"» sí", () => {
    expect(densidadQueNoSeConserva(`11x100/20" Z3`, ORIGINAL_Z3, "Z3")).toMatch(/1100 m en Z3/);
    expect(densidadQueNoSeConserva(`10x100/15" Z3`, ORIGINAL_Z3, "Z3")).toMatch(/descansa 15" en Z3 y el suyo es 20"/);
    expect(densidadQueNoSeConserva(`5x200/20" Z3`, ORIGINAL_Z3, "Z3")).toBeNull();
    expect(densidadQueNoSeConserva(`8x100/15" Z1`, `8x100/10" Z1`, "Z1")).toBeNull();
  });
  it("comprobarEnSuNotacion lo tumba, como el reparto que no cuadra", () => {
    const ctx = { funcion: { zona: "Z3", metros: 2500 }, original: ORIGINAL_Z3, rango: RANGO_POR_DEFECTO };
    const base = `6x100/10" AL Z1\n8x50/15" 25REM-25Z1\n8x25/10" PROG 1-4\n10x100/20" Z3\n2x100/15" Z1\n100 Z1`;
    expect(comprobarEnSuNotacion(base, ctx)).toEqual([]);
    expect(comprobarEnSuNotacion(base.replace(`10x100/20" Z3`, `10x100/15" Z3`), ctx).join(" ")).toMatch(/descansa 15"/);
    expect(comprobarEnSuNotacion(base.replace(`25REM-25Z1`, `1- 25 REM-25Z1 1- 25Z1`), ctx).join(" ")).toMatch(/el reparto no cuadra/);
  });
});

describe("nadoPorNivel — todos sus bloques en proporción, sus ciclos enteros", () => {
  const PESOS = new Map([[3, 0.74], [6, 0.92], [7, 1], [8, 1.07]]);
  const LUNES_TP = `4x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 6x200/20"Z1 variado 200Z1`;
  it("en su TP de una línea escala más de un bloque, y los niveles no salen iguales", () => {
    const n = nadoPorNivel(LUNES_TP, { nivel: 7, pesos: PESOS, zona: "Z1", tolerancia: 0.02 });
    const n3 = n.find((x) => x.nivel === 3)!.texto!;
    expect(medirEnSuNotacion(n3).metros).toBeGreaterThan(2800 * 0.72);
    expect(medirEnSuNotacion(n3).metros).toBeLessThan(2800 * 0.76);
    // Cambia más de un bloque (no solo el primero) y sus rotaciones siguen pares, su PROG 1-4 en múltiplos de 4.
    const cambian = n3.split(/(?=\b\d+x\d)/).filter((b, i) => b !== LUNES_TP.split(/(?=\b\d+x\d)/)[i]);
    expect(cambian.length).toBeGreaterThan(1);
    expect(n3).toMatch(/(^|\s)(2|4|6)x100\/10" AL pa 1-/);
    expect(n3).toMatch(/(4|8)x50\/10" prog 1-4/);
    const textos = n.filter((x) => x.texto).map((x) => x.texto);
    expect(new Set(textos).size).toBe(textos.length);
  });
  it("una rotación de 10 solo va de 10 en 10: el nivel que no cabe sin romperla no la recibe", () => {
    const solo = `10x75/10" 2- Z1 2- RESP 2- TCA 2- PN 2- PROG`;
    const n = nadoPorNivel(solo, { nivel: 7, pesos: PESOS, zona: "Z1", tolerancia: 0.02 });
    expect(n.find((x) => x.nivel === 3)!.texto).toBeNull();
    expect(n.find((x) => x.nivel === 8)!.texto).toBeNull();
  });
});

describe("26-oct en vivo: un hueco que es SOLO la serie, con material", () => {
  it("las formas llevan su material y su descanso, y sus metros en zona", () => {
    const original = `5x400/20" Z2 BR PA`;
    expect(materialDeSuNado(original)).toBe("BR PA");
    const formas = formasConSuDensidad({ funcion: { zona: "Z2", metros: 2000 }, nivel: 5, objetivo: "desarrollo_activar", original, evitar: [original], sesionEntera: false, semilla: 1, suyos: [], material: "BR PA" });
    expect(formas.length).toBeGreaterThan(1);
    for (const f of formas) {
      expect(f.texto).toMatch(/^\d+x\d+\/20" Z2 BR PA$/);
      expect(densidadQueNoSeConserva(f.texto, original, "Z2")).toBeNull();
    }
  });
  it("con bloques gruesos, el nivel que no cabe a ±2 % recibe el más cercano a ±5 %, no el de referencia", () => {
    const t = `4x250/20" Z2 BR RESP C3\n3x200/20" Z2 BR PA\n2x200/20" Z2 BR RESP C3-C5`;
    const n = nadoPorNivel(t, { nivel: 5, pesos: new Map([[3, 0.8], [5, 1]]), zona: "Z2", tolerancia: 0.02 });
    const n3 = n.find((x) => x.nivel === 3)!.texto!;
    expect(n3).not.toBe(t);
    expect(Math.abs(medirEnSuNotacion(n3).metros - 1600) / 1600).toBeLessThanOrEqual(0.05);
  });
});

describe("las formas de Z3: su calentamiento, su densidad", () => {
  const ORIGINAL_Z3 = `Nado 2.500 m: 10x100 Z3 r20"`;
  const SUYOS = [`6x100/10" AL Z1 8x50/10" 25PMD-25Z1 4x50/10" PROG 1-4 10x100/20" Z3 200Z1`];
  const args = { funcion: { zona: "Z3", metros: 2500 }, nivel: 7, objetivo: "desarrollo_activar", original: ORIGINAL_Z3, evitar: [ORIGINAL_Z3], sesionEntera: true, semilla: 1 };
  it("el marco sale de un nado suyo de esa zona, en varias líneas, a los metros que faltan", () => {
    expect(calentamientoDeSuRepertorio(SUYOS, { zona: "Z3", metros: 1500, trozoMaximo: 400, semilla: 0 })).toEqual({
      antes: [`7x100/10" AL Z1`, `8x50/10" 25PMD-25Z1`, `4x50/10" PROG 1-4`],
      despues: [`200Z1`],
    });
  });
  it("con sus «------», el primer tramo es el calentamiento (no lo que va detrás de la serie)", () => {
    const z4 = `8x75/10" 3- Z1 1- PROG Z2 8x50/10" 1- PN tabla 1- Z1 8x25/10" PROG 1-4 ---------- 800 Z4 100 Z1 2x400/20" BR PAZ4 100 Z1 4x200/15" 100 Z1 ----------`;
    expect(calentamientoDeSuRepertorio([z4], { zona: "Z3", metros: 1500, trozoMaximo: 400, semilla: 0 })).toEqual({
      antes: [`8x75/10" 3- Z1 1- PROG Z2`, `12x50/10" 1- PN tabla 1- Z1`, `12x25/10" PROG 1-4`],
      despues: [],
    });
  });
  it("si su nado no trae vuelta, la forma acaba con la de por defecto, suave (juicio v3)", () => {
    const z4 = `8x75/10" 3- Z1 1- PROG Z2 8x50/10" 1- PN tabla 1- Z1 8x25/10" PROG 1-4 ---------- 800 Z4 100 Z1 2x400/20" BR PAZ4 100 Z1 4x200/15" 100 Z1 ----------`;
    const formas = formasConSuDensidad({ ...args, suyos: [], vecinos: [z4] });
    expect(formas.length).toBeGreaterThan(0);
    for (const f of formas) {
      expect(f.texto.startsWith(`8x75/10" 3- Z1 1- PROG Z2`)).toBe(true);
      expect(f.texto.split("\n").at(-1)).toBe("200 Z1");
      expect(medirEnSuNotacion(f.texto, "Z3").metros).toBe(2500);
    }
  });
  it("después de la serie de trabajo, ni un PROG: la vuelta es suave", () => {
    expect(progresivoEnLaVuelta(`4x100/15" AL Z1\n5x200/20" Z3\n8x25/10" PROG 1-4`, "Z3")).toBe(`8x25/10" PROG 1-4`);
    expect(progresivoEnLaVuelta(`8x25/10" PROG 1-4\n5x200/20" Z3\n200 Z1`, "Z3")).toBeNull();
    expect(progresivoEnLaVuelta(`8x25/10" PROG 1-4\n400 Z1`, "Z1")).toBeNull();
    const ctx = { funcion: { zona: "Z3", metros: 2500 }, original: ORIGINAL_Z3, rango: RANGO_POR_DEFECTO };
    const conProgresivo = `6x100/10" AL Z1\n8x50/15" 25REM-25Z1\n10x100/20" Z3\n2x100/15" Z1\n4x25/10" PROG 1-4`;
    expect(comprobarEnSuNotacion(conProgresivo, ctx).join(" ")).toMatch(/la vuelta tras la serie/);
  });
  it("sin nados suyos, el de su notación: varias líneas, ningún trozo de 1100; siempre con su descanso y sus metros en zona", () => {
    for (const suyos of [[], SUYOS]) {
      const formas = formasConSuDensidad({ ...args, suyos });
      expect(formas.length).toBeGreaterThan(0);
      for (const f of formas) {
        const m = medirEnSuNotacion(f.texto, "Z3");
        expect(m.metros).toBe(2500);
        expect(m.trozoMaximo).toBeLessThanOrEqual(400);
        expect(f.texto.split("\n").length).toBeGreaterThanOrEqual(4);
        expect(densidadQueNoSeConserva(f.texto, ORIGINAL_Z3, "Z3")).toBeNull();
      }
    }
  });
});

describe("26-oct: nada de relleno, y la serie de un hueco que es solo la serie", () => {
  it("más de un bloque de nado a secas en medio es relleno; el primero y el último no cuentan", () => {
    expect(rellenoDelNado(`400 Z1\n8x50/10" 25PMD-25Z1\n2x400/20" Z1\n8x25/10" PROG 1-4\n200 Z1`)).toBeNull();
    expect(rellenoDelNado(`400 Z1\n2x400/20" Z1\n8x50/10" 25PMD-25Z1\n3x200/20" Z1\n200 Z1`)).toMatch(/relleno: 2 bloques/);
  });
  it("en un hueco de solo la serie, un trozo sin zona escrita es de su zona («25 REM-25 CR» en Z2)", () => {
    const original = `5x400/20" Z2 BR PA`;
    expect(densidadQueNoSeConserva(`8x50/20" BR PA 25 REM-25 CR\n8x200/20" BR PA Z2`, original, "Z2", 2000)).toBeNull();
    expect(densidadQueNoSeConserva(`8x50/20" BR PA 25 REM-25 CR\n8x200/20" BR PA Z2`, original, "Z2", null)).toMatch(/1600 m en Z2/);
  });
});

describe("juicio del 26-oct: en el calentamiento de un Z3, zona y su gramática", () => {
  const Z3_SP = `5x50/10" AL Z1\n350 TUBO PULL\n4x50/15" PA 25 REM-25 Z1\n200/20" RESP C3-C5\n6x50/10" 1Z1-1PROG\n5x200/20" Z3\n200 Z1`;
  it("lo que no dice zona antes de la serie lleva Z1 (los progresivos y la vuelta, como están)", () => {
    const t = conZonaEnElCalentamiento(Z3_SP, "Z3");
    expect(t.split("\n")).toEqual([`5x50/10" AL Z1`, `350 TUBO PULL Z1`, `4x50/15" PA 25 REM-25 Z1`, `200/20" RESP C3-C5 Z1`, `6x50/10" 1Z1-1PROG`, `5x200/20" Z3`, `200 Z1`]);
    expect(conZonaEnElCalentamiento(Z3_SP, "Z1")).toBe(Z3_SP);
  });
  it("un suelto de 350 no es de su gramática; 200, 300 o una serie sí", () => {
    expect(sueltosFueraDeSuGramatica(Z3_SP)).toEqual(["350 TUBO PULL"]);
    expect(sueltosFueraDeSuGramatica(Z3_SP.replace("350 TUBO PULL", `7x50/10" TUBO PULL Z1`))).toEqual([]);
    expect(sueltosFueraDeSuGramatica(`300 Z1\n200/20" RESP C3`)).toEqual([]);
  });
});
