/**
 * EL TÍTULO DE UN BLOQUE — con los casos REALES de su biblioteca.
 *
 * Los nombres, las notaciones y las coordenadas de aquí abajo están tomados de
 * los 502 bloques y los 3.416 peldaños que hay en la base (medido con
 * `scripts/eval/_reduccion-inventario.ts` (archivo 2026-10-11-scripts-versionados)). Los números que aparecen en los
 * nombres de las pruebas salen de esa misma medición.
 */

import { describe, it, expect } from "vitest";

import {
  esNombreAutogenerado,
  esNotacionCruda,
  nombreParaMostrar,
  rasgoDeLaEscalera,
  rasgoDeLaSeriePrincipal,
  tituloDeCoordenada,
} from "./nombre-de-celda";

/* -------------------------------------------------------------------------- */
/* Estructuras reales                                                          */
/* -------------------------------------------------------------------------- */

/** Bloque 3, peldaño 1 — `22x400Z3 r=15"Z1 +200Z3`. Dos medidas: 400 y 200. */
const CARRERA_400_MAS_200 = {
  version: 1,
  steps: [
    {
      reps: 22,
      type: "repeat",
      children: [
        { type: "interval", target: { zone: "Z3" }, distance_m: 400 },
        { type: "rest", target: { zone: "Z1" }, duration_s: 15 },
      ],
    },
    { type: "interval", target: { zone: "Z3" }, distance_m: 200 },
  ],
};

/** Bloque 3, peldaño 10 — `9000Z3`, de una tacada. */
const CARRERA_CONTINUO = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z3" }, distance_m: 9000 }],
};

/** Bloque 3, peldaño 2 — `18x500Z3 r=15"Z1`. Una sola medida, repetida. */
const CARRERA_500 = {
  version: 1,
  steps: [
    {
      reps: 18,
      type: "repeat",
      children: [
        { type: "interval", target: { zone: "Z3" }, distance_m: 500 },
        { type: "rest", target: { zone: "Z1" }, duration_s: 15 },
      ],
    },
  ],
};

/** Bloque 32, carrera Z4 — `11x5'Z4 r=2'Z1`, medido en tiempo. */
const CARRERA_SERIES_DE_5_MIN = {
  version: 1,
  steps: [
    {
      reps: 11,
      type: "repeat",
      children: [
        { type: "interval", target: { zone: "Z4" }, duration_s: 300 },
        { type: "rest", target: { zone: "Z1" }, duration_s: 120 },
      ],
    },
  ],
};

/** La rampa de bici/carrera del catálogo: `10' Z1 · 3' Z2 · 2' Z3`. */
const RAMPA = {
  version: 1,
  steps: [
    { type: "ramp", ramp_from: { zone: "Z1" }, ramp_to: { zone: "Z3" }, duration_s: 900 },
  ],
};

/* -------------------------------------------------------------------------- */

describe("Un nombre que es la coordenada otra vez NO es un nombre", () => {
  it("descarta `Z4 · desarrollo_habilidad · N3` — la coordenada disfrazada", () => {
    expect(esNombreAutogenerado("Z4 · desarrollo_habilidad · N3", "Z4", "desarrollo_habilidad")).toBe(true);
    expect(
      nombreParaMostrar("Z3 · desarrollo_activar · N3", "Z3", "desarrollo_activar"),
    ).toEqual({ texto: null, esReal: false });
  });

  it("un nombre suyo de verdad manda, y pierde el sufijo de nivel del backfill", () => {
    expect(nombreParaMostrar("Carrera recuperación N7", "Z1", "desarrollo_activar")).toEqual({
      texto: "Carrera recuperación",
      esReal: true,
    });
  });
});

describe("La notación cruda metida en la columna del nombre (26 bloques)", () => {
  it.each(["+-300metros", "9' +-1000metros", "2'30", `30"`, "+-200metros"])(
    "«%s» no es un título: es la cifra que la escalera ya pinta",
    (crudo) => {
      expect(esNotacionCruda(crudo)).toBe(true);
      expect(nombreParaMostrar(crudo, "Z7", "desarrollo_generico").esReal).toBe(false);
    },
  );

  it.each([
    "Carrera recuperación",
    "Ciclismo rodaje aeróbico",
    "Natación largo continuo",
    "Rodaje Z1 con progresivos",
    "Tempo Z3 en bloques largos",
  ])("«%s» SÍ es un título suyo y se respeta", (bueno) => {
    expect(esNotacionCruda(bueno)).toBe(false);
    expect(nombreParaMostrar(bueno, "Z2", "desarrollo_generico").texto).toBe(bueno);
  });
});

describe("El rasgo de la serie principal, en su vocabulario", () => {
  it("`18x500` es series de 500 — el descanso no da forma a la serie", () => {
    expect(rasgoDeLaSeriePrincipal(CARRERA_500)).toBe("series de 500");
  });

  it("`11x5'` se dice en su notación de tiempo, no en segundos", () => {
    expect(rasgoDeLaSeriePrincipal(CARRERA_SERIES_DE_5_MIN)).toBe("series de 5'");
  });

  it("un esfuerzo único de 9.000 m es continuo, no «series de 9000»", () => {
    expect(rasgoDeLaSeriePrincipal(CARRERA_CONTINUO)).toBe("continuo");
  });

  it("dos medidas distintas son una escalera, y se dicen las dos", () => {
    expect(rasgoDeLaSeriePrincipal(CARRERA_400_MAS_200)).toBe("escalera 400-200");
  });

  it("una rampa pura tiene su propia forma", () => {
    expect(rasgoDeLaSeriePrincipal(RAMPA)).toBe("rampa");
  });

  it("no inventa forma donde no hay estructura que leer", () => {
    expect(rasgoDeLaSeriePrincipal(null)).toBeNull();
    expect(rasgoDeLaSeriePrincipal({ hola: 1 })).toBeNull();
    expect(rasgoDeLaSeriePrincipal({ version: 1, steps: [] })).toBeNull();
  });

  it("metros y tiempo mezclados no componen una escalera legible: se calla", () => {
    const mezclado = {
      version: 1,
      steps: [
        { type: "interval", target: { zone: "Z6" }, distance_m: 200 },
        { type: "interval", target: { zone: "Z1" }, duration_s: 300 },
      ],
    };
    expect(rasgoDeLaSeriePrincipal(mezclado)).toBeNull();
  });
});

describe("Un rasgo vale para el bloque solo si vale para TODA la escalera", () => {
  it("el bloque 3 no es «continuo»: su peldaño 1 son series y el 10 es de una tacada", () => {
    // Es el caso que obligó a esta regla. `workout_blocks.structure` del bloque
    // 3 guarda la forma continua, así que mirar solo ahí titulaba diez peldaños
    // por lo que hace uno.
    expect(rasgoDeLaSeriePrincipal(CARRERA_CONTINUO)).toBe("continuo");
    expect(
      rasgoDeLaEscalera([CARRERA_400_MAS_200, CARRERA_500, CARRERA_CONTINUO]),
    ).toBeNull();
  });

  it("cuando los peldaños coinciden, el rasgo sí es un hecho del bloque", () => {
    expect(rasgoDeLaEscalera([CARRERA_500, CARRERA_500, CARRERA_500])).toBe("series de 500");
  });

  it("una escalera sin peldaños no da rasgo", () => {
    expect(rasgoDeLaEscalera([])).toBeNull();
    expect(rasgoDeLaEscalera([null, null])).toBeNull();
  });
});

describe("El título compuesto: una frase, no la coordenada otra vez", () => {
  it("dice lo que el bloque ES, con el objetivo en castellano", () => {
    expect(
      tituloDeCoordenada({
        disciplinaNombre: "Carrera",
        zona: "Z4",
        objetivoNombre: "Activar y recuperar",
        rasgo: "series de 3'",
      }),
    ).toBe("Carrera series de 3' en Z4 para activar y recuperar");
  });

  it("NUNCA el código con guion bajo: el nombre en castellano es el que entra", () => {
    const titulo = tituloDeCoordenada({
      disciplinaNombre: "Natación",
      zona: "Z5",
      objetivoNombre: "Habilidad de mantener",
      rasgo: null,
    });
    expect(titulo).toBe("Natación en Z5 para habilidad de mantener");
    expect(titulo).not.toContain("_");
  });

  it("«Desarrollo» genérico no se dice: «para genérico» es peor que callarse", () => {
    expect(
      tituloDeCoordenada({
        disciplinaNombre: "Ciclismo",
        zona: "Z2",
        objetivoNombre: "Genérico",
        rasgo: "continuo",
      }),
    ).toBe("Ciclismo continuo en Z2");
  });

  it("cada trozo que falta se cae solo y la frase sigue siendo cierta", () => {
    expect(
      tituloDeCoordenada({
        disciplinaNombre: "Carrera",
        zona: null,
        objetivoNombre: null,
        rasgo: null,
      }),
    ).toBe("Carrera");
    expect(
      tituloDeCoordenada({
        disciplinaNombre: null,
        zona: "Z6",
        objetivoNombre: null,
        rasgo: "series de 50",
      }),
    ).toBe("Series de 50 en Z6");
  });

  it("sin nada que decir devuelve null: el llamante decide, no se inventa", () => {
    expect(
      tituloDeCoordenada({
        disciplinaNombre: null,
        zona: null,
        objetivoNombre: null,
        rasgo: null,
      }),
    ).toBeNull();
  });

  it("nunca sale el número interno del bloque", () => {
    const titulo = tituloDeCoordenada({
      disciplinaNombre: "Carrera",
      zona: "Z3",
      objetivoNombre: "Activar y recuperar",
      rasgo: null,
    });
    expect(titulo).toBe("Carrera en Z3 para activar y recuperar");
    expect(titulo).not.toMatch(/#\d/);
    expect(titulo).not.toMatch(/Bloque/);
  });
});
