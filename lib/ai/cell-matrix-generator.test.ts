import { describe, it, expect } from "vitest";

import {
  verifyCell,
  verifyCompositionText,
  verifyCompositionMatrix,
  casillasRepetidas,
  pisoDescansoDeCelda,
  pisoDesmentidoPorElEntrenador,
} from "@/lib/ai/cell-matrix-generator";
import { zoneRestFloorSeconds } from "@/lib/ai/swim/session-validity";
import { validShapes } from "@/lib/workouts/cell-matrix";
import { shapeContinuity } from "@/lib/workouts/hardness";

/**
 * LO QUE SE COMPRUEBA AQUÍ es que la coordenada de FILA se EJECUTA — no que
 * exista, ni que se calcule, ni que se le cuente al modelo en el prompt.
 *
 * El módulo no tenía ni un test, y su propio docblock decía que este fichero
 * volvía a pasar por el verificador el informe que declaraba «0 con fallo
 * innegociable». No existía. Ahora sí, y con la fórmula nueva
 * (`shapeContinuity` = 1/piezas efectivas), que es la única con la que un
 * `3x100 · 12x25` y un `6x100` de 600 m dejan de ser la misma casilla.
 *
 * Cada regla se prueba en las DOS direcciones: que salta cuando debe y que NO
 * salta cuando no debe. Una condición que no puede ser falsa no es un
 * guardarraíl, es decoración — y es el fallo que este repositorio ha repetido
 * más de diez veces esta semana.
 */

/**
 * Ya no lleva `restFloorSeconds`: el piso se DERIVA de la zona
 * (`pisoDescansoDeCelda` → `zoneRestFloorSeconds`). Llevarlo aquí era la
 * tercera copia del parámetro, y la que puso 10" en zonas donde el canon dice 5.
 */
const PARAMS = {
  discipline_code: "natacion" as const,
  zone_code: "Z6",
};

/** Las dos casillas del diagnóstico: 600 m, mismo trozo máximo, otra fila. */
const FRACCIONADO = `3x100Z6 r=20" · R=100Z1 · 12x25Z6 r=15"`;
const CONTINUO = `6x100Z6 r=20"`;

describe("la coordenada de FILA se ejecuta en el camino de composiciones", () => {
  it("las dos casillas del caso real tienen coordenadas distintas", () => {
    // 3x100 + 12x25 → 9,6 trozos efectivos; 6x100 → 6. La medida vieja daba
    // 100/600 = 0,1667 para las dos.
    expect(shapeContinuity([100, 100, 100, ...new Array(12).fill(25)])).toBeCloseTo(0.1042, 4);
    expect(shapeContinuity(new Array(6).fill(100))).toBeCloseTo(0.1667, 4);
  });

  it("RECHAZA el texto continuo en la fila fraccionada", () => {
    const r = verifyCompositionText(
      CONTINUO,
      {
        row: 2,
        col: 1,
        volume: 600,
        parts: [
          { reps: 3, piece: 100 },
          { reps: 12, piece: 25 },
        ],
        targetContinuity: 0.1042,
      },
      PARAMS,
    );
    expect(r.violaciones.some((v) => v.includes("fuera de su fila"))).toBe(true);
  });

  it("...y ACEPTA el mismo texto en SU fila: la condición puede ser falsa", () => {
    const r = verifyCompositionText(
      CONTINUO,
      { row: 6, col: 1, volume: 600, parts: [{ reps: 6, piece: 100 }], targetContinuity: 0.1667 },
      PARAMS,
    );
    expect(r.violaciones).toEqual([]);
  });

  it("el texto fraccionado cuadra en su fila y NO en la continua", () => {
    const suyo = {
      row: 2,
      col: 1,
      volume: 600,
      parts: [
        { reps: 3, piece: 100 },
        { reps: 12, piece: 25 },
      ],
      targetContinuity: 0.1042,
    };
    expect(verifyCompositionText(FRACCIONADO, suyo, PARAMS).violaciones).toEqual([]);
    expect(
      verifyCompositionText(FRACCIONADO, { ...suyo, row: 6, targetContinuity: 0.1667 }, PARAMS)
        .violaciones.some((v) => v.includes("fuera de su fila")),
    ).toBe(true);
  });

  it("la MISMA casilla en dos filas distintas ya no sale limpia de las dos", () => {
    // Es el fallo literal de `scripts/eval/_matriz-composicion.md`: el mismo
    // texto colocado en dos filas y las dos declaradas «sin fallo».
    const celdas = [
      {
        row: 2,
        col: 1,
        volume: 600,
        parts: [
          { reps: 3, piece: 100 },
          { reps: 12, piece: 25 },
        ],
        targetContinuity: 0.1042,
        text: CONTINUO,
      },
      {
        row: 6,
        col: 1,
        volume: 600,
        parts: [{ reps: 6, piece: 100 }],
        targetContinuity: 0.1667,
        text: CONTINUO,
      },
    ];
    const out = verifyCompositionMatrix(celdas, PARAMS);
    // La de la fila 2 se sale de su fila; además ambas son la misma casilla.
    expect(out[0]!.violaciones.some((v) => v.includes("fuera de su fila"))).toBe(true);
    expect(out.every((c) => c.violaciones.some((v) => v.includes("casilla repetida")))).toBe(true);
    expect(casillasRepetidas(celdas, "natacion", "Z6")).toHaveLength(1);
  });

  it("cambiar la FORMA dentro de la misma fila es desviación, no violación", () => {
    // Doctrina suya: la variedad se informa y NO se rechaza. `4x100 + 4x50` y
    // `2x200 + ...` no: hace falta un texto de la misma fila con otra forma.
    // `2x100 + 8x50` → Σp²r = 20.000 + 20.000 = 40.000 / 360.000 = 0,111,
    // dentro del ±15% de 0,1042.
    const r = verifyCompositionText(
      `2x100Z6 r=20" · R=100Z1 · 8x50Z6 r=15"`,
      {
        row: 2,
        col: 1,
        volume: 600,
        parts: [
          { reps: 3, piece: 100 },
          { reps: 12, piece: 25 },
        ],
        targetContinuity: 0.1042,
      },
      PARAMS,
    );
    expect(r.violaciones).toEqual([]);
    expect(r.desviaciones.length).toBeGreaterThan(0);
  });

  it("el volumen (la COLUMNA) se sigue exigiendo exacto", () => {
    const r = verifyCompositionText(
      `5x100Z6 r=20"`,
      { row: 6, col: 1, volume: 600, parts: [{ reps: 6, piece: 100 }], targetContinuity: 0.1667 },
      PARAMS,
    );
    expect(r.violaciones.some((v) => v.includes("volumen 500"))).toBe(true);
  });

  it("el piso de descanso se sigue exigiendo, con el valor DEL CANON y no con el del llamante", () => {
    const req = {
      row: 6,
      col: 1,
      volume: 600,
      parts: [{ reps: 6, piece: 100 }],
      targetContinuity: 0.1667,
    };
    // Z6 = 5" (`ZONE_REST_FLOOR_S` no tiene fila propia → piso genérico del
    // reloj de piscina). Antes este mismo caso se juzgaba contra un 10"
    // escrito a mano aquí y en los dos arneses.
    expect(zoneRestFloorSeconds("Z6")).toBe(5);
    expect(
      verifyCompositionText(`6x100Z6 r=3"`, req, PARAMS).violaciones.some((v) =>
        v.includes("por debajo del piso"),
      ),
    ).toBe(true);
    // Justo EN el piso: la condición puede ser falsa.
    expect(
      verifyCompositionText(`6x100Z6 r=5"`, req, PARAMS).violaciones.some((v) =>
        v.includes("por debajo del piso"),
      ),
    ).toBe(false);
    expect(
      verifyCompositionText(`6x100Z6 r=20"`, req, PARAMS).violaciones.some((v) =>
        v.includes("por debajo del piso"),
      ),
    ).toBe(false);
  });
});

/* ========================================================================== */
/* EL PISO DE DESCANSO: una sola fuente, y un aviso que sabe a quién señalar   */
/* ========================================================================== */

describe("el piso de descanso se lee de UNA fuente", () => {
  it("`pisoDescansoDeCelda` ES `zoneRestFloorSeconds`, no una copia suya", () => {
    for (const z of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      expect(pisoDescansoDeCelda("natacion", z)).toBe(zoneRestFloorSeconds(z));
    }
  });

  it("Z3 = 10\" (investigado) y Z4 = 5\" (genérico) — el 10 en Z4 era del script, no del canon", () => {
    expect(pisoDescansoDeCelda("natacion", "Z3")).toBe(10);
    expect(pisoDescansoDeCelda("natacion", "Z4")).toBe(5);
  });

  it("bici y carrera no tienen piso medido: `null`, y la comprobación se salta en vez de inventarlo", () => {
    expect(pisoDescansoDeCelda("ciclismo", "Z4")).toBeNull();
    expect(pisoDescansoDeCelda("carrera", "Z3")).toBeNull();
  });
});

describe("cuando el que incumple el piso es EL ENTRENADOR", () => {
  /** Su entreno real (workout 3578), el que motivó todo esto. 1800 m en Z4. */
  const SUYO_Z4 = `9x100Z4 r=15" · R=100Z1 · 18x50Z4 r=8"`;
  /** Coordenada de fila de esa composición: (100²·9 + 50²·18) / 1800². */
  const FILA_SUYA = shapeContinuity([
    ...new Array(9).fill(100),
    ...new Array(18).fill(50),
  ]);

  it("EL CASO MEDIDO: su `18x50Z4 r=8\"` ya no incumple nada", () => {
    // Con el `restFloorSeconds: 10` de los arneses, r=8" en Z4 era violación y
    // el modelo lo reescribía como r=10". El canon de Z4 es 5": no hay nada que
    // corregirle. El parámetro no se ha tocado — se ha dejado de copiar mal.
    expect(pisoDesmentidoPorElEntrenador([SUYO_Z4], "natacion", "Z4")).toBeNull();
    const r = verifyCompositionText(
      SUYO_Z4,
      {
        row: 1,
        col: 1,
        volume: 1800,
        parts: [
          { reps: 9, piece: 100 },
          { reps: 18, piece: 50 },
        ],
        targetContinuity: FILA_SUYA,
      },
      { ...PARAMS, zone_code: "Z4", semilla: SUYO_Z4 },
    );
    expect(r.violaciones).toEqual([]);
    expect(r.avisos).toEqual([]);
  });

  /* En Z3 el piso SÍ es 10", así que ahí el mecanismo se puede ver funcionar en
     las dos direcciones. La referencia es un texto de prueba, no uno suyo. */
  const REF_Z3 = `6x100Z3 r=8"`;
  const REQ_Z3 = {
    row: 1,
    col: 1,
    volume: 600,
    parts: [{ reps: 6, piece: 100 }],
    targetContinuity: 1 / 6,
  };
  const PARAMS_Z3 = { discipline_code: "natacion" as const, zone_code: "Z3" };

  it("lo detecta: su referencia baja del piso de Z3", () => {
    const d = pisoDesmentidoPorElEntrenador([REF_Z3], "natacion", "Z3");
    expect(d).not.toBeNull();
    expect(d!.piso).toBe(10);
    expect(d!.menor).toBe(8);
    expect(d!.ejemplo).toBe(`6x100 r=8"`);
  });

  it("con su referencia delante, incumplir el piso hasta donde él llega es AVISO, no violación", () => {
    const r = verifyCompositionText(REF_Z3, REQ_Z3, { ...PARAMS_Z3, semilla: REF_Z3 });
    expect(r.violaciones).toEqual([]);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toContain("DESMIENTE");
    expect(r.avisos[0]).toContain("calibra él");
  });

  it("...y SIN su referencia el mismo texto sigue siendo violación: el aviso no es barra libre", () => {
    const r = verifyCompositionText(REF_Z3, REQ_Z3, PARAMS_Z3);
    expect(r.avisos).toEqual([]);
    expect(r.violaciones.some((v) => v.includes("por debajo del piso"))).toBe(true);
  });

  it("...y por debajo de lo que él mismo escribe vuelve a ser violación", () => {
    const r = verifyCompositionText(`6x100Z3 r=3"`, REQ_Z3, { ...PARAMS_Z3, semilla: REF_Z3 });
    expect(r.avisos).toEqual([]);
    expect(r.violaciones.some((v) => v.includes(`por debajo incluso del 8"`))).toBe(true);
  });

  it("y cumpliendo el piso no hay ni aviso ni violación", () => {
    const r = verifyCompositionText(`6x100Z3 r=15"`, REQ_Z3, { ...PARAMS_Z3, semilla: REF_Z3 });
    expect(r.violaciones).toEqual([]);
    expect(r.avisos).toEqual([]);
  });
});

describe("el camino SIMPLE también ejecuta el piso (antes no lo miraba nunca)", () => {
  const forma = validShapes(600, 25, 50, 29, 200).find((c) => c.reps === 6)!;

  it("`verifyCell` caza un recupero por debajo del piso de Z3", () => {
    const r = verifyCell(`6x100Z3 r=8"`, forma, "natacion", "Z3", 1 / 6);
    expect(r.violaciones.some((v) => v.includes("por debajo del piso"))).toBe(true);
  });

  it("...y no salta cuando el recupero lo cumple", () => {
    const r = verifyCell(`6x100Z3 r=15"`, forma, "natacion", "Z3", 1 / 6);
    expect(r.violaciones).toEqual([]);
    expect(r.avisos).toEqual([]);
  });

  it("con una referencia SUYA por debajo del piso, el hallazgo se muda a `avisos`", () => {
    const r = verifyCell(`6x100Z3 r=8"`, forma, "natacion", "Z3", 1 / 6, [`6x100Z3 r=8"`]);
    expect(r.violaciones).toEqual([]);
    expect(r.avisos).toHaveLength(1);
  });
});

describe("la coordenada de FILA se ejecuta también en el camino simple", () => {
  /** La forma `6x100` tal y como la construye la aritmética del esqueleto. */
  const forma = validShapes(600, 25, 50, 29, 200).find((c) => c.reps === 6)!;

  it("el esqueleto etiqueta `6x100` con la coordenada 1/6, igual que siempre", () => {
    expect(forma.continuity).toBeCloseTo(1 / 6, 9);
  });

  it("acepta el texto que corresponde a la forma y a la fila", () => {
    const r = verifyCell(CONTINUO, forma, "natacion", "Z6", 1 / 6);
    expect(r.violaciones).toEqual([]);
    expect(r.continuidadMedida).toBeCloseTo(1 / 6, 4);
  });

  it("RECHAZA un texto fraccionado con el mismo volumen y el mismo trozo máximo", () => {
    // Con la medida vieja este texto pasaba: su trozo más largo también es 100
    // sobre 600 m, o sea 0,1667 clavado. La forma cambió y no se veía.
    const r = verifyCell(FRACCIONADO, forma, "natacion", "Z6", 1 / 6);
    expect(r.violaciones.some((v) => v.includes("cambió la forma"))).toBe(true);
    expect(r.continuidadMedida).toBeCloseTo(0.1042, 4);
  });

  it("caza la forma que la aritmética metió en una fila que no era la suya", () => {
    // `10x100` (0,100) colocado en la fila 0,083: la propia violación dice que
    // la culpa es del esqueleto, no del modelo.
    const diez = validShapes(1000, 25, 50, 29, 200).find((c) => c.reps === 10)!;
    const r = verifyCell(`10x100Z6 r=20"`, diez, "natacion", "Z6", 1 / 12);
    expect(r.violaciones.some((v) => v.includes("ya venía fuera de la fila"))).toBe(true);
  });
});
