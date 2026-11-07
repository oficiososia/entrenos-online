import { describe, expect, it } from "vitest";

import { PASO_DE_VOLUMEN } from "@/lib/periodization/siguiente-peldano";
import { ZONA_DE_CALIDAD_DESDE } from "@/lib/periodization/progresar-texto";

import {
  metrosCreibles,
  PARAMETROS_DE_FORMA,
  copiaUnBloque,
  formaRepetida,
  formaSostieneElOrigen,
  formasNuevas,
  funcionDeLaSerie,
  medirForma,
  moldeDelTexto,
  seriesDelTexto,
  type FormaDelRepertorio,
} from "./forma-nueva";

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

/*
 * El juez ciego de la ronda 3 (4-nov-2026), con los textos reales del banco
 * (scripts/eval/_bucle/progresion/casos.json): otra forma que bajaba el nado
 * (caso 7: 3.200 m → 1.700 m; caso 4: 3.600 → 2.902), que bajaba su principal
 * («22x100 Z4 a 12x100 Z4») o que traía el calentamiento del lunes.
 */
describe("formaSostieneElOrigen — otra forma no baja la sesión ni su calidad (4-nov-2026)", () => {
  it("caso 7, viernes: 3.200 m → 1.700 m no sostiene su nado", () => {
    const origen = `6x100/10" 3Z1-1EST 6x100/10" AL 1- RESP C3/C5 1- PN 4 POS. 2x100/20" PROG 2x800 LOCOMOTOR Z1-Z2 200Z1`;
    const corta = `8x75/10" AL. 3Z1-1EST 8x100/10" 1- RESP C3/C5 1- PN 4 POS. 8x25/10" PROG 1-4 200Z1`;
    expect(formaSostieneElOrigen(origen, corta, "natacion")).toBe(false);
    expect(formaSostieneElOrigen(origen, `${origen.replace("200Z1", "400Z1")}`, "natacion")).toBe(true);
  });

  it("caso 6, martes: su principal 22x100 Z4 no pasa a 12x100 Z4 aunque los metros se rellenen en Z1", () => {
    const origen = `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 22x100/15"Z4 ------ 3x200/20" AL 200Z1`;
    const menosZ4 = `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 12x100/15"Z4 1000Z1 ------ 3x200/20" AL 200Z1`;
    expect(formaSostieneElOrigen(origen, menosZ4, "natacion")).toBe(false);
    // Lo mismo en Z4 con otra forma, sí; y cambiar Z4 por Z6 no lo compensa (su Z4 y por encima, sí; su Z6, no había).
    expect(formaSostieneElOrigen(origen, `10x100/20" 2-Z1 2-AL 50 ESP/50Z1 ------ 11x200/30"Z4 ------ 3x200/20" AL 200Z1`, "natacion")).toBe(true);
  });

  it("en carrera, el tiempo en su zona de calidad y por encima; «lo mismo» es su «igual» (−5 %: descansos más cortos)", () => {
    // 2.280 s frente a 2.400 (−5 %), con los mismos 12’ en Z4.
    expect(formaSostieneElOrigen("10'Z1 4x3' Z4/2' 10'Z1", "10'Z1 2x(3x2' Z4/1') 10'Z1", "carrera")).toBe(true);
    expect(formaSostieneElOrigen("10'Z1 4x3' Z4/2' 10'Z1", "15'Z1 2x4' Z4/2' 15'Z1", "carrera")).toBe(false);
  });
});

describe("copiaUnBloque — otra forma no trae un bloque de otra sesión de su semana (4-nov-2026)", () => {
  // Caso 7: la forma del viernes traía las tres primeras series del nado del lunes (su calentamiento).
  const LUNES = `6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 4x400/20" BR PA 200Z1`;
  const FORMA = `6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 3X (1BRPA-1PA-1N) 300/30" Z2 200/30 Z2 100/10" Z2 100Z1`;

  it("sus series, aunque lleguen en UNA línea: cada `Nx` abre una, la cabecera `2x` va con la suya, y un `200Z1` suelto no es una serie", () => {
    expect(seriesDelTexto(LUNES)).toHaveLength(4);
    expect(seriesDelTexto(`2x 4x100/15"Z4 4x50/30"Z6 100 Z1 ------ 200Z1`)).toEqual(['2x4x100/15"z4', '4x50/30"z6100z1']);
  });

  it("dos series seguidas iguales a las de otra sesión son un bloque copiado; una suelta (un `200Z1`), no", () => {
    expect(copiaUnBloque(FORMA, [LUNES])).toBe(true);
    expect(copiaUnBloque(`8x50/10" prog 1-4 4x200/20" BR PA 200Z1`, [LUNES])).toBe(false);
    // Ni la última serie con su `200Z1` de soltar.
    expect(copiaUnBloque(`4x200/10" 3Z1-1EST pa\n4x400/20" BR PA 200Z1`, [LUNES])).toBe(false);
  });
});

describe("ronda 3b: otra forma no se fía de una lectura a medias, y no cambia el estímulo (4-nov-2026)", () => {
  const A_MEDIAS = `4x200/10" 3Z1-1EST\n1600 LOCOMOTOR Z1-Z2\n200Z1`;

  it("metros creíbles: leído a medias y lejos de TP, mandan los de TP; sin TP, no se sabe; leído entero, manda el texto", () => {
    expect(metrosCreibles(A_MEDIAS, 2600)).toBe(2600);
    expect(metrosCreibles(A_MEDIAS, null)).toBeNull();
    expect(metrosCreibles(`8x100/10" 3Z1-1EST\n2x800 LOCOMOTOR Z1-Z2\n200Z1`, 2700)).toBe(2600);
    // Caso 4 del banco: TP decía 4.600 m y el texto suma 2.900 (el juez ciego: «declara 4600, suma 2900»).
    expect(metrosCreibles(`4x100/10" 1 Z1 1 Z2 6x300/20" BR PA Z2 12x50 TOPE /40" 100 Z1`, 4600)).toBe(2902);
  });

  it("el ORIGEN leído a medias se mide con sus metros de TP; una forma NUEVA leída a medias no entra nunca (sus metros de TP son de otro texto)", () => {
    const entera = `8x100/10" 3Z1-1EST\n2x800 LOCOMOTOR Z1-Z2\n200Z1`;
    expect(formaSostieneElOrigen(A_MEDIAS, entera, "natacion", { origenM: 2600 })).toBe(true);
    // Caso 12 (ronda 3b): la forma del miércoles se leía a medias y declaraba los 3.100 m de TP de su origen.
    expect(formaSostieneElOrigen(entera, A_MEDIAS, "natacion", { origenM: 2600 })).toBe(false);
    // Y no más de su techo (2.600 frente a los 2.000 de TP del origen: +30 %).
    expect(formaSostieneElOrigen(A_MEDIAS, entera, "natacion", { origenM: 2000, tope: 1.17 })).toBe(false);
  });

  it("caso 10: `10x1'Z5` → `2x6'Z5` es otro estímulo (la pieza de su zona más alta, ×6); ×2 sí vale", () => {
    const o = `16'Z1 4x40" PROG 10x1'Z5/1'Z1 10'Z1`;
    // Las dos miden lo mismo y llevan más Z5; solo cambia el largo de su pieza.
    expect(formaSostieneElOrigen(o, `16'Z1 4x40" PROG 2x6'Z5/3'Z1 10'Z1`, "carrera")).toBe(false);
    expect(formaSostieneElOrigen(o, `16'Z1 4x40" PROG 6x2'Z5/1'Z1 10'Z1`, "carrera")).toBe(true);
  });

  it("un solo «igual» y una sola «calidad»: los de toda la progresión", () => {
    expect(PARAMETROS_DE_FORMA.bajadaMaxima).toBe(PASO_DE_VOLUMEN.igual);
    expect(PARAMETROS_DE_FORMA.zonaDeTrabajoDesde).toBe(ZONA_DE_CALIDAD_DESDE);
  });
});

describe("duelo r3 vs r3b: una forma nueva que el lector lee a medias no entra (caso 12, 4-nov-2026)", () => {
  it("el miércoles: la forma declaraba 3.100 m (TP de otro texto) y su texto suma ~2.100", () => {
    const origen = `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`;
    const forma = `2x 6x75/10" 2Z1-1PROGZ2 4x100/10" TCA 8x50/10"AL. 25OND SUB - 25ESP 200 RESP C3/C5 200Z1`;
    expect(metrosCreibles(forma, null)).toBeNull();
    expect(formaSostieneElOrigen(origen, forma, "natacion", { origenM: 3000 })).toBe(false);
  });
});
