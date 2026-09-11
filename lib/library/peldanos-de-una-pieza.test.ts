import { describe, it, expect } from "vitest";

import {
  BIKE_RUN_WARMUP_SCALING,
  SWIM_WARMUP_SCALING,
} from "./warmup-cooldown-resolver";
import {
  encajeEnLaBanda,
  etiquetaDeTramo,
  tramosDeUnaPieza,
  type PeldanoDeFamilia,
  type SerieDeLaPieza,
} from "./peldanos-de-una-pieza";

/* ========================================================================== */
/* Piezas de verdad — su notación, byte a byte                                */
/* ========================================================================== */

/**
 * Uno de sus calentamientos de natación de varias series (1.750 m). La notación
 * es la suya y no se normaliza: las comillas, las barras y los `X` van tal cual.
 */
const CALENTAMIENTO_NADO: SerieDeLaPieza[] = [
  { text: '4x150/15" TUBO 50Z1-25 mínimas brazadas', amount: 600, swimRole: "warmup" },
  { text: '3X 3x100/10" TECNICA "recobro"', amount: 900, swimRole: "warmup" },
  { text: '6x25/20" AL 10 patadas ondulatorio subacuatico', amount: 150, swimRole: "warmup" },
  { text: '4x25/15" PROG 1-4', amount: 100, swimRole: "preset" },
];

/** La rampa compartida de bici/carrera: UNA serie de 900 s, en 340 bloques. */
const RAMPA_BICI_CARRERA: SerieDeLaPieza[] = [
  { text: "10' Z1 · 3' Z2 · 2' Z3", amount: 900, swimRole: null },
];

const nado = {
  measure: "meters" as const,
  config: SWIM_WARMUP_SCALING,
  discipline: "natacion" as const,
};
const carrera = {
  measure: "seconds" as const,
  config: BIKE_RUN_WARMUP_SCALING,
  discipline: "carrera" as const,
};

/** Los diez peldaños de una familia, con el principal creciendo. */
function diezPeldanos(mains: readonly number[], zona: string | null): PeldanoDeFamilia[] {
  return mains.map((mainAmount, i) => ({
    n: i + 1,
    blockId: 600 + i,
    mainAmount,
    zona,
  }));
}

/* ========================================================================== */

describe("tramosDeUnaPieza — casos borde", () => {
  it("sin peldaños no hay tramos: la pieza no se sirve en ninguna parte", () => {
    // Es la respuesta de 84 de las 112 piezas de hoy: no cuelgan de ningún
    // bloque. Devolver `[]` es decir eso, no esconderlo.
    const tramos = tramosDeUnaPieza({
      series: CALENTAMIENTO_NADO,
      peldanos: [],
      ...nado,
    });
    expect(tramos).toEqual([]);
  });

  it("un solo peldaño da un tramo de uno, no un rango", () => {
    const tramos = tramosDeUnaPieza({
      series: CALENTAMIENTO_NADO,
      peldanos: [{ n: 1, blockId: 604, mainAmount: 3000, zona: "Z4" }],
      ...nado,
    });
    expect(tramos).toHaveLength(1);
    expect(tramos[0]!.desdeN).toBe(1);
    expect(tramos[0]!.hastaN).toBe(1);
    expect(etiquetaDeTramo(tramos[0]!)).toBe("N1");
  });

  it("una pieza sin series se sirve vacía, sin reventar", () => {
    const tramos = tramosDeUnaPieza({
      series: [],
      peldanos: diezPeldanos([1000, 2000, 3000], "Z4"),
      ...nado,
    });
    expect(tramos).toHaveLength(1);
    expect(tramos[0]!.series).toEqual([]);
    expect(tramos[0]!.servido).toBe(0);
  });
});

describe("tramosDeUnaPieza — agrupa lo que se sirve IGUAL", () => {
  /**
   * EL CASO MAYORITARIO, y es un dato medido, no una suposición: en natación
   * las 86 combinaciones pieza×familia con los diez peldaños completos dan UN
   * SOLO tamaño. El porqué está en la cabecera del módulo — la banda absoluta
   * (1.300 · 1.600 · 2.100) ignora el tamaño del principal, así que el nivel no
   * mueve nada por este camino.
   */
  it("natación: los diez peldaños dan UN solo tramo aunque el principal crezca", () => {
    const tramos = tramosDeUnaPieza({
      series: CALENTAMIENTO_NADO,
      peldanos: diezPeldanos(
        [1200, 1600, 2000, 2400, 2800, 3200, 3600, 4000, 4400, 4800],
        "Z4",
      ),
      ...nado,
    });

    expect(tramos).toHaveLength(1);
    expect(tramos[0]!.desdeN).toBe(1);
    expect(tramos[0]!.hastaN).toBe(10);
    expect(etiquetaDeTramo(tramos[0]!)).toBe("N1–N10");
    // 1.750 m cae dentro de la banda: se sirve la pieza entera en los diez.
    expect(tramos[0]!.servido).toBe(1750);
    expect(tramos[0]!.original).toBe(1750);
    expect(tramos[0]!.mecanica).toBe("ninguna");
    expect(tramos[0]!.descartadas).toEqual([]);
    expect(tramos[0]!.peldanos.map((p) => p.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  /**
   * EL SALTO REAL, reproducido: `carrera/Z4/desarrollo_progresion` sirve
   * 600 600 600 600 600 600 900 900 900 900 sobre la rampa compartida. Sale de
   * que fuera del agua no hay banda absoluta y el techo lo pone el principal
   * (`mainAmount × 0,4`): hasta 2.250 s de principal la rampa de 900 s se pasa
   * y se le baja la dosis; a partir de ahí cabe entera.
   */
  it("carrera: un solo salto parte los diez peldaños en DOS tramos", () => {
    const tramos = tramosDeUnaPieza({
      series: RAMPA_BICI_CARRERA,
      peldanos: diezPeldanos(
        [1500, 1680, 1860, 2040, 2100, 2160, 2400, 2700, 3000, 3300],
        "Z4",
      ),
      ...carrera,
    });

    expect(tramos).toHaveLength(2);

    expect(etiquetaDeTramo(tramos[0]!)).toBe("N1–N6");
    expect(tramos[0]!.servido).toBe(600);
    expect(tramos[0]!.mecanica).toBe("bajar_dosis");
    // La mecánica (b) cambia los NÚMEROS dentro de su notación y no la reimprime.
    expect(tramos[0]!.series[0]!.text).toBe("7' Z1 · 2' Z2 · 1' Z3");

    expect(etiquetaDeTramo(tramos[1]!)).toBe("N7–N10");
    expect(tramos[1]!.servido).toBe(900);
    expect(tramos[1]!.mecanica).toBe("ninguna");
    expect(tramos[1]!.series[0]!.text).toBe("10' Z1 · 3' Z2 · 2' Z3");
    expect(tramos[1]!.peldanos.map((p) => p.blockId)).toEqual([606, 607, 608, 609]);
  });

  it("los peldaños se ordenan antes de agrupar, vengan como vengan", () => {
    const desordenados = diezPeldanos(
      [1500, 1680, 1860, 2040, 2100, 2160, 2400, 2700, 3000, 3300],
      "Z4",
    ).reverse();

    const tramos = tramosDeUnaPieza({
      series: RAMPA_BICI_CARRERA,
      peldanos: desordenados,
      ...carrera,
    });

    expect(tramos.map((t) => [t.desdeN, t.hastaN])).toEqual([
      [1, 6],
      [7, 10],
    ]);
  });

  it("dos tramos NO consecutivos no se juntan aunque sirvan lo mismo", () => {
    // N1 y N3 sirven 900 (principal grande) y N2 sirve 600 (principal chico).
    // Que el primero y el tercero coincidan no los convierte en un tramo: el
    // del medio no se sirve así, y decir «N1–N3» sería mentir sobre el N2.
    const tramos = tramosDeUnaPieza({
      series: RAMPA_BICI_CARRERA,
      peldanos: [
        { n: 1, blockId: 1, mainAmount: 3000, zona: "Z4" },
        { n: 2, blockId: 2, mainAmount: 1800, zona: "Z4" },
        { n: 3, blockId: 3, mainAmount: 3000, zona: "Z4" },
      ],
      ...carrera,
    });

    expect(tramos.map((t) => [t.desdeN, t.hastaN, t.servido])).toEqual([
      [1, 1, 900],
      [2, 2, 600],
      [3, 3, 900],
    ]);
  });
});

describe("tramosDeUnaPieza — lo que se agrupa es el CONTENIDO, no el total", () => {
  /**
   * DOS PELDAÑOS QUE SIRVEN 900 s CADA UNO, Y NO SIRVEN LO MISMO.
   *
   * No es un caso inventado: salió de barrer los tamaños de principal contra
   * las zonas sobre esta misma pieza. Con el principal en 2.250 s,
   *   · con la zona en Z1 se cae la ACTIVACIÓN (su doctrina: Z1 no lleva), y
   *     quedan las dos primeras series → 900 s;
   *   · con la zona en Z2 la activación se queda y lo que se cae por TAMAÑO es
   *     la serie del medio → también 900 s.
   * El total es el mismo y lo que recibe el atleta no. Agrupar por el total los
   * habría fundido en una sola fila que sería falsa para uno de los dos.
   */
  it("mismo total servido por caminos distintos ⇒ dos tramos, no uno", () => {
    const pieza: SerieDeLaPieza[] = [
      { text: "10' Z1", amount: 600, swimRole: null },
      { text: "5' Z2", amount: 300, swimRole: null },
      { text: "5' Z3", amount: 300, swimRole: "preset" },
    ];

    const tramos = tramosDeUnaPieza({
      series: pieza,
      peldanos: [
        { n: 1, blockId: 1, mainAmount: 2250, zona: "Z1" },
        { n: 2, blockId: 2, mainAmount: 2250, zona: "Z2" },
      ],
      ...carrera,
    });

    expect(tramos).toHaveLength(2);
    expect(tramos[0]!.servido).toBe(900);
    expect(tramos[1]!.servido).toBe(900);

    // El N1 sirve la preparación y el rodaje, y tira la activación por ZONA.
    expect(tramos[0]!.series.map((s) => s.index)).toEqual([0, 1]);
    expect(tramos[0]!.descartadas).toEqual([{ index: 2, motivo: "zona_sin_activacion" }]);

    // El N2 conserva la activación y tira la del medio por TAMAÑO.
    expect(tramos[1]!.series.map((s) => s.index)).toEqual([0, 2]);
    expect(tramos[1]!.descartadas).toEqual([{ index: 1, motivo: "tamano" }]);
  });

  it("el papel de cada serie viaja con lo servido, para poder pintarlo", () => {
    const tramos = tramosDeUnaPieza({
      series: CALENTAMIENTO_NADO,
      peldanos: [{ n: 4, blockId: 44, mainAmount: 3000, zona: "Z4" }],
      ...nado,
    });
    expect(tramos[0]!.series.map((s) => s.swimRole)).toEqual([
      "warmup",
      "warmup",
      "warmup",
      "preset",
    ]);
  });

  it("una serie sin medida cuenta como cero y no rompe la cuenta", () => {
    const tramos = tramosDeUnaPieza({
      series: [
        { text: "10' Z1 progresivo", amount: null, swimRole: null },
        { text: "5' Z2", amount: 300, swimRole: null },
      ],
      peldanos: [{ n: 1, blockId: 1, mainAmount: 3000, zona: "Z4" }],
      ...carrera,
    });
    expect(tramos[0]!.original).toBe(300);
    expect(tramos[0]!.servido).toBe(300);
  });
});

describe("etiquetaDeTramo — su palabra, y sin inventarse peldaños", () => {
  it("un peldaño suelto", () => {
    const [tramo] = tramosDeUnaPieza({
      series: RAMPA_BICI_CARRERA,
      peldanos: [{ n: 7, blockId: 7, mainAmount: 3000, zona: "Z4" }],
      ...carrera,
    });
    expect(etiquetaDeTramo(tramo!)).toBe("N7");
  });

  it("peldaños contiguos dan un rango", () => {
    const [tramo] = tramosDeUnaPieza({
      series: RAMPA_BICI_CARRERA,
      peldanos: [
        { n: 3, blockId: 3, mainAmount: 3000, zona: "Z4" },
        { n: 4, blockId: 4, mainAmount: 3300, zona: "Z4" },
        { n: 5, blockId: 5, mainAmount: 3600, zona: "Z4" },
      ],
      ...carrera,
    });
    expect(etiquetaDeTramo(tramo!)).toBe("N3–N5");
  });

  it("con HUECOS se listan los peldaños: un rango se inventaría los que faltan", () => {
    // Una familia a la que le faltan peldaños existe en el catálogo. Decir
    // «N2–N7» cuando solo hay el 2, el 5 y el 7 sería anunciar cuatro peldaños
    // que nadie ha escrito.
    const [tramo] = tramosDeUnaPieza({
      series: RAMPA_BICI_CARRERA,
      peldanos: [
        { n: 2, blockId: 2, mainAmount: 3000, zona: "Z4" },
        { n: 5, blockId: 5, mainAmount: 3300, zona: "Z4" },
        { n: 7, blockId: 7, mainAmount: 3600, zona: "Z4" },
      ],
      ...carrera,
    });
    expect(etiquetaDeTramo(tramo!)).toBe("N2, N5, N7");
  });
});

describe("encajeEnLaBanda — lo que se le puede decir a una pieza huérfana", () => {
  /** La banda que él fijó el 2026-08-16 para natación. */
  const BANDA_NADO = { min: 1300, objetivo: 1600, max: 2100 };

  it("la de 2.110 m se pasa del techo por 10 metros", () => {
    // Es una suya, y es el caso que abrió esta vista: sin peldaños que
    // recorrer, «se pasa por 10 m» es lo único accionable que se puede decir.
    expect(encajeEnLaBanda(2110, BANDA_NADO)).toEqual({ estado: "se_pasa", por: 10 });
  });

  it("una de 900 m se queda corta por 400", () => {
    expect(encajeEnLaBanda(900, BANDA_NADO)).toEqual({
      estado: "se_queda_corta",
      por: 400,
    });
  });

  it("los bordes de la banda CABEN: la banda es cerrada", () => {
    expect(encajeEnLaBanda(1300, BANDA_NADO)).toEqual({ estado: "cabe", por: 0 });
    expect(encajeEnLaBanda(2100, BANDA_NADO)).toEqual({ estado: "cabe", por: 0 });
  });

  it("sin total o sin banda no se opina", () => {
    expect(encajeEnLaBanda(null, BANDA_NADO)).toBeNull();
    expect(encajeEnLaBanda(0, BANDA_NADO)).toBeNull();
    expect(encajeEnLaBanda(1600, null)).toBeNull();
  });
});
