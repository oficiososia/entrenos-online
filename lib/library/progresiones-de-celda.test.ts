import { describe, expect, it } from "vitest";

import {
  alternarEslabon,
  leerProgresion,
  marcasDeReloj,
  moverEslabon,
  nombrePorDefecto,
  ordenDe,
  relojVisible,
  saltoDeReloj,
  saltoDeVolumen,
  type EslabonEnConstruccion,
  type PasoDeProgresion,
} from "@/lib/library/progresiones-de-celda";

/**
 * LA VARA ES SU PROPIO EJEMPLO. Los tres peldaños que él escribe en
 * `docs/biblioteca/VOCABULARIO.md` para explicar los dos ejes están en la base
 * (bloques 115 · N1, 119 · N5 y 124 · N10, los tres `variation_index = 1`), y
 * son el caso que esta lectura tiene que acertar entero: del 1 al 2 sube poco y
 * aprieta; del 2 al 3 dobla y devuelve.
 */
const SUYOS: PasoDeProgresion[] = [
  {
    workoutId: 1,
    nivel: 1,
    texto: `3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`,
    volumen: 750,
    huerfano: false,
  },
  {
    workoutId: 2,
    nivel: 5,
    texto: `3x(150Z6 r=100Z1 + 6x25 Z6 C/30")R=200Z1`,
    volumen: 900,
    huerfano: false,
  },
  {
    workoutId: 3,
    nivel: 10,
    texto: `3x(200Z6 r=100Z1 + 8x50 Z6 C/1')R=200Z1`,
    volumen: 1800,
    huerfano: false,
  },
];

describe("marcasDeReloj — se lee SU texto, no una columna derivada", () => {
  it("saca la salida y las dos recuperaciones de su peldaño 1", () => {
    const marcas = marcasDeReloj(SUYOS[0]!.texto);
    expect(marcas.map((m) => m.crudo)).toEqual([`r=100Z1`, `C/45"`, `R=200Z1`]);
    expect(marcas.map((m) => m.clase)).toEqual(["recuperacion", "salida", "recuperacion"]);
  });

  it("`r=100Z1` son METROS: no se convierte a segundos, se deja en null", () => {
    const marcas = marcasDeReloj(`3x(100Z6 r=100Z1)`);
    expect(marcas).toHaveLength(1);
    expect(marcas[0]!.segundos).toBeNull();
  });

  it("lee sus tres formas de escribir tiempo", () => {
    expect(marcasDeReloj(`C/45"`)[0]!.segundos).toBe(45);
    expect(marcasDeReloj(`C/1'`)[0]!.segundos).toBe(60);
    expect(marcasDeReloj(`C/1'30"`)[0]!.segundos).toBe(90);
    expect(marcasDeReloj(`C/1'30`)[0]!.segundos).toBe(90);
  });

  it("las comillas tipográficas se leen igual que las rectas", () => {
    expect(marcasDeReloj(`C/45”`)[0]!.segundos).toBe(45);
    expect(marcasDeReloj(`C/1’`)[0]!.segundos).toBe(60);
  });

  it("un entreno sin reloj escrito no inventa ninguno", () => {
    expect(marcasDeReloj(`10x2'Z4`)).toEqual([]);
    expect(relojVisible(`10x2'Z4`)).toBeNull();
  });

  it("el chip enseña la SALIDA cuando la hay, no las recuperaciones", () => {
    expect(relojVisible(SUYOS[0]!.texto)).toBe(`C/45"`);
    expect(relojVisible(`22x400Z3 r=15"Z1`)).toBe(`r=15"`);
  });
});

describe("saltoDeVolumen — sus dos maneras de decirlo", () => {
  it("750 → 900 es +150 m", () => {
    expect(saltoDeVolumen(750, 900, "m")).toEqual({ clase: "sube", texto: "+150 m" });
  });

  it("900 → 1.800 es ×2, no +900", () => {
    expect(saltoDeVolumen(900, 1800, "m")).toEqual({ clase: "sube", texto: "×2" });
  });

  it("un múltiplo sucio NO se redondea a ×2", () => {
    expect(saltoDeVolumen(900, 1700, "m").texto).toBe("+800 m");
  });

  it("bajar se dice bajando, con el menos tipográfico", () => {
    expect(saltoDeVolumen(900, 750, "m")).toEqual({ clase: "baja", texto: "−150 m" });
  });

  it("plano es plano: en una progresión de fila eso ES la información", () => {
    expect(saltoDeVolumen(900, 900, "m")).toEqual({ clase: "igual", texto: "igual" });
  });

  it("sin medida no se estima: se dice que no se sabe", () => {
    expect(saltoDeVolumen(null, 900, "m").clase).toBe("sin_medida");
    expect(saltoDeVolumen(900, null, "m").clase).toBe("sin_medida");
  });

  it("en tiempo se escribe en SU notación, no en segundos pelados", () => {
    expect(saltoDeVolumen(1800, 2700, "s").texto).toBe("+15'");
  });
});

describe("saltoDeReloj — aprieta, devuelve, y lo que NO se puede decir", () => {
  it("su maniobra entera: aprieta y luego devuelve", () => {
    expect(saltoDeReloj(SUYOS[0]!.texto, SUYOS[1]!.texto).clase).toBe("aprieta");
    expect(saltoDeReloj(SUYOS[1]!.texto, SUYOS[2]!.texto).clase).toBe("devuelve");
  });

  it("la misma salida y el mismo resto es igual", () => {
    expect(saltoDeReloj(`6x25Z6 C/30"`, `6x25Z6 C/30"`).clase).toBe("igual");
  });

  it("sin marcas en TIEMPO no se inventa un sentido: cambia", () => {
    // `r=100Z1` → `r=150Z1` son metros. Cambió, pero decir «aprieta» exigiría
    // un ritmo de zona que aquí no se tiene.
    expect(saltoDeReloj(`3x(100Z6 r=100Z1)`, `3x(150Z6 r=150Z1)`).clase).toBe("cambia");
  });

  it("con VARIAS salidas no se arbitra cuál manda", () => {
    const a = `4x50Z6 C/45" + 4x25Z6 C/30"`;
    const b = `4x50Z6 C/40" + 4x25Z6 C/35"`;
    expect(saltoDeReloj(a, b).clase).toBe("cambia");
  });

  it("cae a la recuperación en tiempo cuando no hay salida", () => {
    expect(saltoDeReloj(`8x400Z3 r=30"`, `8x400Z3 r=15"`).clase).toBe("aprieta");
    expect(saltoDeReloj(`8x400Z3 r=30"`, `8x400Z3 r=1'`).clase).toBe("devuelve");
  });

  it("dos entrenos sin reloj no tienen carril que enseñar", () => {
    expect(saltoDeReloj(`10x2'Z4`, `12x2'Z4`).clase).toBe("sin_reloj");
  });
});

describe("leerProgresion — los DOS carriles a la vez", () => {
  it("su ejemplo del VOCABULARIO sale entero", () => {
    const l = leerProgresion(SUYOS, "m");
    expect(l.relojes).toEqual([`C/45"`, `C/30"`, `C/1'`]);
    expect(l.volumen.map((v) => v.texto)).toEqual(["+150 m", "×2"]);
    expect(l.reloj.map((r) => r.clase)).toEqual(["aprieta", "devuelve"]);
    expect(l.niveles).toEqual([1, 5, 10]);
    expect(l.cruzaNiveles).toBe(true);
  });

  it("una progresión de FILA se lee con la misma forma: volumen quieto", () => {
    const fila: PasoDeProgresion[] = [
      { workoutId: 1, nivel: 10, texto: `16x50Z6 C/1'`, volumen: 800, huerfano: false },
      { workoutId: 2, nivel: 10, texto: `16x50Z6 C/50"`, volumen: 800, huerfano: false },
      { workoutId: 3, nivel: 10, texto: `16x50Z6 C/45"`, volumen: 800, huerfano: false },
    ];
    const l = leerProgresion(fila, "m");
    expect(l.volumen.every((v) => v.clase === "igual")).toBe(true);
    expect(l.reloj.every((r) => r.clase === "aprieta")).toBe(true);
    expect(l.cruzaNiveles).toBe(false);
  });

  it("un paso huérfano no rompe la lectura ni se inventa su volumen", () => {
    const conHueco: PasoDeProgresion[] = [
      SUYOS[0]!,
      { workoutId: null, nivel: 5, texto: SUYOS[1]!.texto, volumen: null, huerfano: true },
      SUYOS[2]!,
    ];
    const l = leerProgresion(conHueco, "m");
    expect(l.volumen.map((v) => v.clase)).toEqual(["sin_medida", "sin_medida"]);
    // El reloj SÍ se puede leer: la notación del día que lo encadenó se guardó.
    expect(l.reloj.map((r) => r.clase)).toEqual(["aprieta", "devuelve"]);
  });

  it("un solo paso no tiene transiciones", () => {
    const l = leerProgresion([SUYOS[0]!], "m");
    expect(l.volumen).toEqual([]);
    expect(l.reloj).toEqual([]);
    expect(l.cruzaNiveles).toBe(false);
  });
});

describe("la cadena mientras la pincha", () => {
  const e = (id: number, nivel: number): EslabonEnConstruccion => ({
    workoutId: id,
    nivel,
    texto: `x${id}`,
    volumen: 100 * id,
  });

  it("pinchar añade al final, en el orden del clic", () => {
    let c: EslabonEnConstruccion[] = [];
    c = alternarEslabon(c, e(7, 1));
    c = alternarEslabon(c, e(3, 5));
    expect(c.map((x) => x.workoutId)).toEqual([7, 3]);
  });

  it("volver a pinchar la misma casilla la QUITA y renumera", () => {
    let c = [e(7, 1), e(3, 5), e(9, 10)];
    c = alternarEslabon(c, e(3, 5));
    expect(c.map((x) => x.workoutId)).toEqual([7, 9]);
    expect(ordenDe(c, 9)).toBe(2);
    expect(ordenDe(c, 3)).toBeNull();
  });

  it("arrastrar un chip reordena sin empezar de nuevo", () => {
    const c = [e(1, 1), e(2, 2), e(3, 3)];
    expect(moverEslabon(c, 2, 0).map((x) => x.workoutId)).toEqual([3, 1, 2]);
    expect(moverEslabon(c, 0, 2).map((x) => x.workoutId)).toEqual([2, 3, 1]);
    expect(moverEslabon(c, 1, 1).map((x) => x.workoutId)).toEqual([1, 2, 3]);
  });

  it("un índice imposible no descoloca la cadena", () => {
    const c = [e(1, 1), e(2, 2)];
    expect(moverEslabon(c, 9, 0).map((x) => x.workoutId)).toEqual([1, 2]);
    expect(moverEslabon(c, 0, 99).map((x) => x.workoutId)).toEqual([2, 1]);
  });
});

describe("nombrePorDefecto — dice dónde empieza y acaba, no juzga", () => {
  it("cruzando niveles, los extremos", () => {
    expect(nombrePorDefecto(SUYOS)).toBe("N1 → N10");
  });

  it("dentro de un nivel, el nivel y cuántos peldaños", () => {
    const dentro = SUYOS.map((p) => ({ ...p, nivel: 10 }));
    expect(nombrePorDefecto(dentro)).toBe("N10 · 3 peldaños");
  });

  it("sin niveles resueltos no inventa uno", () => {
    expect(nombrePorDefecto([{ ...SUYOS[0]!, nivel: null }])).toBe("1 peldaños");
  });
});
