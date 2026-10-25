import { describe, expect, it } from "vitest";

import { formaRepetida, formasNuevas, funcionDeLaSerie, medirForma, moldeDelTexto, type FormaDelRepertorio } from "./forma-nueva";

/**
 * Otra forma para una serie que repite: lo innegociable (disciplina, función,
 * zona principal, volumen en zona igual o algo mayor) frente a lo que varía
 * (la forma). Las formas salen de SU repertorio.
 */

const forma = (clave: string, texto: string, disciplina = "carrera", extra: Partial<FormaDelRepertorio> = {}): FormaDelRepertorio =>
  medirForma({ clave, origen: "corpus", disciplina, texto, duracionS: 3600, distanciaM: null, workoutId: null, ...extra })!;

describe("funcionDeLaSerie", () => {
  it("la zona de trabajo con más volumen (a igualdad, la más alta) y lo que lleva en ella y por encima", () => {
    expect(funcionDeLaSerie(`Carrera\n16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`, "carrera")).toEqual({ zona: "Z6", volumen: 270, unidad: "s" });
    expect(funcionDeLaSerie("20'Z1 3x4'Z4/2' 10'Z1", "carrera")).toMatchObject({ zona: "Z4", volumen: 720 });
  });

  it("un rodaje no es una serie", () => {
    expect(funcionDeLaSerie("Carrera\n40'Z1", "carrera")).toBeNull();
    expect(funcionDeLaSerie("Ciclismo · RODILLO\n4x22' faciles.", "ciclismo")).toBeNull();
    expect(funcionDeLaSerie("3975m continuo Z1", "natacion")).toBeNull();
  });

  it("un nado por series: su zona de más metros, sus metros planificados y sus palancas", () => {
    const f = funcionDeLaSerie("Natación\n12x50/10\" Z1 2x300/10 Z1 pa", "natacion", undefined, 2800);
    expect(f).toMatchObject({ zona: "Z1", volumen: 2800, unidad: "m" });
  });
});

describe("formaRepetida", () => {
  it("dos semanas con el mismo molde (los números no cuentan): sí; si cambió la forma, no", () => {
    expect(formaRepetida(["16'Z1 8x1'Z5/1'Z1 10'Z1", "16'Z1 10x1'Z5/1'Z1 10'Z1"])).toBe(true);
    expect(formaRepetida(["16'Z1 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1", "16'Z1 3x1'Z5/1'Z1/1'Z6/1'Z1/30\"Z7/1'Z1 10'Z1"])).toBe(false);
    expect(formaRepetida(["16'Z1 8x1'Z5/1'Z1 10'Z1"])).toBe(false);
    expect(moldeDelTexto("Carrera\n16'Z1 8x1'Z5/1'Z1 10'Z1")).toBe(moldeDelTexto("16'Z1 10x1'Z5/1'Z1 10'Z1"));
  });
});

describe("formasNuevas", () => {
  const actual = { texto: "16'Z1 10x1'Z5/1'Z1 10'Z1", disciplina: "carrera" }; // Z5: 600 s
  const repertorio = [
    forma("igual", "16'Z1 12x1'Z5/1'Z1 10'Z1"), // el mismo molde: no es otra forma
    forma("bien", "20'Z1 2x(5x1'Z5/1'Z1) R=3'Z1 10'Z1"), // Z5: 600 s, en dos bloques
    forma("algo-mas", "15'Z1 6x1'Z5/1'Z1/1'Z5/2'Z1 10'Z1"), // Z5: 720 s, +20 %: fuera
    forma("mucho-mas", "15'Z1 3x(5x1'Z5/1'Z1) 10'Z1"), // 900 s: +50 %, fuera
    forma("un-poco-mas", "15'Z1 5x1'Z5/1'Z1/1'Z5/1'Z1/1'Z1 10'Z1 1'Z5"), // 660 s: +10 %
    forma("otra-zona", "20'Z1 3x5'Z4/2'Z1 10'Z1"), // Z4: otra función
    forma("bici", "20'Z1 5x2'Z5/1'Z1 10'Z1", "ciclismo"),
  ];

  it("misma disciplina y zona principal, otra forma, volumen en zona igual o algo mayor", () => {
    expect(formasNuevas({ actual, repertorio }).map((x) => x.clave).sort()).toEqual(["bien", "un-poco-mas"]);
  });

  it("lo usado en las semanas de antes va detrás", () => {
    const usadas = [moldeDelTexto("20'Z1 2x(5x1'Z5/1'Z1) R=3'Z1 10'Z1")];
    expect(formasNuevas({ actual, repertorio, usadas }).map((x) => x.clave)).toEqual(["un-poco-mas", "bien"]);
  });

  it("un rodaje no tiene formas nuevas", () => {
    expect(formasNuevas({ actual: { texto: "40'Z1", disciplina: "carrera" }, repertorio })).toEqual([]);
  });

  it("en el nado, nada por encima de lo que escribió y con palancas si la suya las usa", () => {
    const nado = { texto: "12x50/10\" Z1 2x300/10 Z1 pa", disciplina: "natacion", distanciaM: 1000 };
    const rep = [
      forma("con-palas", "10x100 Z1 pa", "natacion", { distanciaM: 1000 }),
      forma("liso", "10x100 Z1", "natacion", { distanciaM: 1000 }),
      forma("con-z3", "5x100 Z1 pa 5x100 Z3 pa", "natacion", { distanciaM: 1000 }),
    ];
    expect(formasNuevas({ actual: nado, repertorio: rep }).map((x) => x.clave)).toEqual(["con-palas"]);
  });
});
