import { describe, expect, it } from "vitest";

import {
  COLUMNAS_POR_DEFECTO,
  casillasFueraDelVocabulario,
  construirMatrizCelda,
  estructuraDePeldano,
  granoDePieza,
  ubicarSemilla,
  vocabularioDeCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Entrenos REALES del entrenador (natación · Z4)                             */
/* -------------------------------------------------------------------------- */

/** `workouts` 3575 — serie simple de 7x200 escrita en dos tramos. */
const SERIE_SIMPLE = '3x200Z4 r=15" R=100Z1 4x200Z4 r=15"';
/** `workouts` 3578 — su entreno de DOS TAMAÑOS: 900 de 100 + 900 de 50. */
const DOS_TAMANOS = '9x100Z4 r=15" R=100Z1 18x50Z4 r=8"';
/** `workouts` 3567 — su PIRÁMIDE. */
const PIRAMIDE = '2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25"';

function peldano(id: number, texto: string): PeldanoDeCelda {
  return { id, texto, structure: null };
}

const CELDA_Z4: PeldanoDeCelda[] = [
  peldano(3575, SERIE_SIMPLE),
  peldano(3578, DOS_TAMANOS),
  peldano(3567, PIRAMIDE),
];

const POOL = 25;

describe("estructuraDePeldano", () => {
  it("prefiere la estructura GUARDADA aunque el texto no parsee", () => {
    // El caso real del bloque 106: `structure` correcta en base, texto con un
    // paréntesis descuadrado. `verificarColumna` reparsea el texto y lo declara
    // `no_parsea`; aquí no, porque manda lo guardado.
    const buena = parseWorkoutDescription("6x100Z4 r=15\"", "natacion").structure;
    expect(isValidStructure(buena)).toBe(true);

    const conTextoRoto: PeldanoDeCelda = {
      id: 1,
      texto: '3x(100Z6 C/2\'15 + 4x25 C/45") R=200Z1',
      structure: buena,
    };
    expect(estructuraDePeldano(conTextoRoto, "natacion")).toBe(buena);
  });

  it("cae al texto cuando no hay estructura guardada válida", () => {
    const st = estructuraDePeldano(peldano(1, SERIE_SIMPLE), "natacion");
    expect(st).not.toBeNull();
    expect(isValidStructure(st)).toBe(true);
  });

  it("devuelve null cuando no hay ni estructura ni texto", () => {
    expect(estructuraDePeldano({ id: 1, texto: "  ", structure: null }, "natacion")).toBeNull();
  });
});

describe("vocabularioDeCelda", () => {
  it("mide las piezas que ÉL escribe en la celda, no unas por defecto", () => {
    const v = vocabularioDeCelda(CELDA_Z4, "natacion", "Z4");
    expect(v.piezas).toEqual([50, 100, 200, 300, 400]);
    expect(v.peldanosLeidos).toBe(3);
    expect(v.peldanosTotales).toBe(3);
  });

  it("no inventa vocabulario cuando la celda no es de distancia", () => {
    const v = vocabularioDeCelda([peldano(1, "4x8'Z4 r=2'")], "ciclismo", "Z4");
    expect(v.piezas).toEqual([]);
    expect(v.peldanosLeidos).toBe(0);
  });
});

describe("la piscina es un SUELO del grano (2026-08-15)", () => {
  /**
   * El razonamiento que había aquí era elegante y falso: "el MCD de sus piezas ya
   * cumple la piscina siempre, porque sus piezas son nadables". Deja de serlo en
   * cuanto UNA pieza de la celda no es múltiplo de 25 — un entreno mal parseado,
   * una importación sucia. Con 150 y 566 el MCD es 2 m, y la matriz salía con
   * `8x164`, `4x330`, `3x440`: nueve casillas innadables de doce, y encima
   * marcadas como VARIACIÓN de la forma en vez de como imposibles.
   */
  const voc = (piezas: number[]) => ({ piezas, peldanosLeidos: 1, peldanosTotales: 1 })

  it("una sola pieza sucia ya NO arrastra el grano a 2 metros", () => {
    expect(granoDePieza(voc([150, 566]))?.valor).toBe(2) // sin suelo: el fallo
    expect(granoDePieza(voc([150, 566]), 25)?.valor).toBe(150) // con suelo
  })

  it("todo grano devuelto es NADABLE", () => {
    for (const piezas of [[150, 566], [566, 333], [100, 200], [50, 100, 200], [75, 125]]) {
      const g = granoDePieza(voc(piezas), 25)
      expect(g).not.toBeNull()
      expect(g!.valor % 25).toBe(0)
    }
  })

  it("NO sobrecorrige: con vocabulario limpio el grano no cambia", () => {
    expect(granoDePieza(voc([100, 200]), 25)?.valor).toBe(100)
    expect(granoDePieza(voc([50, 100, 200]), 25)?.valor).toBe(50)
    // Y sigue siendo más estricto que la piscina: 100 no autoriza un 7x175.
    expect(granoDePieza(voc([100, 200]), 25)!.valor).toBeGreaterThan(25)
  })

  it("si NINGUNA pieza es nadable cae al suelo físico y lo DICE", () => {
    const g = granoDePieza(voc([566, 333]), 25)
    expect(g?.valor).toBe(25)
    expect(g?.procedencia).toContain("NINGUNA")
    expect(g?.procedencia).toContain("datos sucios")
  })

  it("declara qué piezas ha descartado, en vez de esconderlo", () => {
    const g = granoDePieza(voc([150, 566]), 25)
    expect(g?.procedencia).toContain("DESCARTADAS")
    expect(g?.procedencia).toContain("566")
  })

  it("sin piscina (bici y carrera) se comporta como antes", () => {
    expect(granoDePieza(voc([150, 566]))?.valor).toBe(2)
  })
})

describe("granoDePieza", () => {
  it("es el MCD de sus piezas — NO la longitud de piscina", () => {
    // Con piezas de 100 y 200, un grano de 25 (la piscina) autorizaría un
    // `7x175` que él no escribe jamás. El vocabulario es más estricto.
    const g = granoDePieza({ piezas: [100, 200], peldanosLeidos: 2, peldanosTotales: 2 });
    expect(g?.valor).toBe(100);
    expect(g?.valor).not.toBe(POOL);
    expect(g?.procedencia).toContain("máximo común divisor");
  });

  it("con piezas de 25, 50 y 100 el grano es 25", () => {
    expect(
      granoDePieza({ piezas: [25, 50, 100], peldanosLeidos: 3, peldanosTotales: 3 })?.valor,
    ).toBe(25);
  });

  it("sin vocabulario devuelve null — no hay valor por defecto que aplicar", () => {
    expect(granoDePieza({ piezas: [], peldanosLeidos: 0, peldanosTotales: 0 })).toBeNull();
  });
});

describe("construirMatrizCelda — la celda de natación·Z4 con sus tres entrenos", () => {
  const matriz = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 5,
      semilla: CELDA_Z4[0]!,
      peldanos: CELDA_Z4,
    });

  it("mide la columna base del entreno del que se parte", () => {
    expect(matriz.medible).toBe(true);
    if (!matriz.medible) return;
    expect(matriz.semilla.volumen).toBe(1400);
    expect(matriz.semilla.unidad).toBe("m");
    // 7x200 → 1/7
    expect(matriz.semilla.continuidad).toBeCloseTo(1 / 7, 6);
  });

  it("TODOS los parámetros salen medidos de sus entrenos, con procedencia", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const p = matriz.parametros;
    expect(p.minPiece.valor).toBe(50); // la pieza más corta que él escribe
    expect(p.maxPiece.valor).toBe(400); // el tramo más largo que él escribe
    expect(p.quantum.valor).toBe(50); // MCD de 50,100,200,300,400
    expect(p.maxReps.valor).toBe(29);
    expect(p.escalon.valor).toBeCloseTo(0.1, 6);
    // Ninguna procedencia puede estar vacía: un número sin procedencia es un
    // número inventado con buena letra.
    for (const v of Object.values(p)) {
      expect(v.procedencia.length).toBeGreaterThan(10);
    }
  });

  it("el escalón sale del NIVEL y viaja en cada columna", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.pasos).toHaveLength(COLUMNAS_POR_DEFECTO + 1);
    for (const paso of matriz.pasos) {
      expect(paso.levelN).toBe(5);
      expect(paso.ratio).toBeCloseTo(0.1, 6);
    }
    // 1400 → 1600 → 1750, NO 1800. Cambió el 2026-08-15 al unificar la
    // tolerancia: cuando volumeSteps elegía con divisibilidad exacta, 1750
    // (68 formas... pocas exactas) estaba ciego a sus formas y perdía contra
    // 1800; con la MISMA banda de ±3% con la que se pinta la rejilla, 1750
    // compite — y gana porque 1600→1750 es +9,4%, más fiel al +10% nominal
    // que el +12,5% de 1800. El escalón real de cada columna lo confirma:
    for (const paso of matriz.pasos.slice(1)) {
      expect(paso.real).toBeGreaterThanOrEqual(paso.ratio * 0.5 - 1e-9);
      expect(paso.real).toBeLessThanOrEqual(paso.ratio * 1.5 + 1e-9);
    }
    expect(matriz.esqueleto.volumes).toEqual([1400, 1600, 1750]);
  });

  it("declara los HUECOS en vez de rellenarlos", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const huecos = matriz.esqueleto.rows.flatMap((r) => r.cells.filter((c) => c === null));
    expect(huecos.length).toBeGreaterThan(0);
    expect(matriz.avisos.some((a) => a.startsWith("hueco:"))).toBe(true);
  });

  it("cada casilla lleva su DESVIACIÓN de volumen, y la banda de ±3% se usa", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const casillas = matriz.esqueleto.rows.flatMap((r) => r.cells).filter((c) => c !== null);
    expect(casillas.length).toBeGreaterThan(0);
    for (const c of casillas) {
      expect(c!.volumeDeviation).toBeLessThanOrEqual(0.03 + 1e-9);
      expect(c!.reps * c!.piece).toBe(c!.volume);
    }
    // Con divisibilidad EXACTA esta casilla no existiría: `5x350` son 1750 y la
    // columna pide 1800. Está gracias a la banda, y por eso hay que verla.
    const conDesvio = casillas.filter((c) => c!.volumeDeviation > 0);
    expect(conDesvio.length).toBeGreaterThan(0);
  });

  it("SU entreno cabe en la matriz construida para él", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.semillaEnLaMatriz).toEqual({ fila: 2, col: 1 });
    const casilla =
      matriz.esqueleto.rows[1]!.cells[0]!;
    expect(`${casilla.reps}x${casilla.piece}`).toBe("7x200");
  });
});

describe("construirMatrizCelda — la comprobación que nadie hacía", () => {
  it("dice cuándo la rejilla NO contiene el entreno del que nació", () => {
    // `9x100 + 18x50` son 27 trozos → continuidad 0,042, muy por debajo de la
    // fila más fraccionada de la rejilla (1/12 ≈ 0,083). Medido a mano el
    // 2026-08-14: la matriz generada para este entreno no lo contenía. Ahora se
    // dice en vez de pasar desapercibido.
    const m = construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z4",
        nivel: 5,
        semilla: CELDA_Z4[1]!,
        peldanos: CELDA_Z4,
      });
    expect(m.medible).toBe(true);
    if (!m.medible) return;
    expect(m.semilla.continuidad).toBeLessThan(0.05);
    expect(m.semillaEnLaMatriz).toBeNull();
    expect(m.avisos.some((a) => a.includes("no lo contiene"))).toBe(true);
  });

  it("y cuándo SÍ lo contiene — la condición puede ser falsa", () => {
    const m = construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z4",
        nivel: 5,
        semilla: CELDA_Z4[2]!,
        peldanos: CELDA_Z4,
      });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.semillaEnLaMatriz).not.toBeNull();
    expect(m.avisos.some((a) => a.includes("no lo contiene"))).toBe(false);
  });
});

describe("construirMatrizCelda — el piso de descanso corre en la RUTA VIVA (2026-08-15)", () => {
  /**
   * Hasta hoy el piso solo existía en el generador, al que únicamente llegaban
   * los arneses de eval: la app enseñaba la matriz sin mirarlo ni una vez. Y
   * donde corría era ciego a la SALIDA: `10x100Z3 c/55"` pasaba con cero
   * avisos y descanso real NEGATIVO (caso del escéptico). Estos tests fijan que
   * la función que llama la server action lo ejecuta de verdad — en las dos
   * notaciones, y sin aprobar por defecto cuando no puede saber.
   */
  const SALIDA_IMPOSIBLE = [peldano(900, `10x100Z3 c/55"`)];

  it("con ritmo, una salida que deja descanso negativo sale AVISADA", () => {
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z3",
      nivel: 5,
      semilla: SALIDA_IMPOSIBLE[0]!,
      peldanos: SALIDA_IMPOSIBLE,
      ritmoZona: { valor: 90, procedencia: "test: 90 s/100 m" },
    });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.avisos.some((a) => a.includes("incumple el piso"))).toBe(true);
  });

  it("SIN ritmo no aprueba: dice que las salidas quedaron sin comprobar", () => {
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z3",
      nivel: 5,
      semilla: SALIDA_IMPOSIBLE[0]!,
      peldanos: SALIDA_IMPOSIBLE,
    });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.avisos.some((a) => a.includes("sin comprobar"))).toBe(true);
    expect(m.avisos.some((a) => a.includes("incumple el piso"))).toBe(false);
  });

  it("un recupero SUYO bajo el piso es información sobre el parámetro, no un error", () => {
    // Z3 tiene piso 10"; un r=8" suyo queda por debajo. Es SU entreno: el aviso
    // señala al parámetro, nunca lo corrige (lección del `18x50Z4 r=8"`).
    const suyo = [peldano(901, `6x100Z3 r=8"`)];
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z3",
      nivel: 5,
      semilla: suyo[0]!,
      peldanos: suyo,
    });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.avisos.some((a) => a.includes("Información sobre el parámetro"))).toBe(true);
  });

  it("la condición puede ser falsa: una salida holgada no dispara nada", () => {
    const holgado = [peldano(902, `10x100Z3 c/2'30"`)];
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z3",
      nivel: 5,
      semilla: holgado[0]!,
      peldanos: holgado,
      ritmoZona: { valor: 90, procedencia: "test: 90 s/100 m" },
    });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.avisos.some((a) => a.includes("incumple el piso"))).toBe(false);
    expect(m.avisos.some((a) => a.includes("sin comprobar"))).toBe(false);
  });
});

describe("construirMatrizCelda — lo que NO se puede medir se declara", () => {
  it("celda de tiempo: no medible, con el motivo, y sin inventar piezas", () => {
    const p = [peldano(1, "4x8'Z4 r=2'")];
    const m = construirMatrizCelda({ disciplina: "ciclismo", zona: "Z4", nivel: 5, semilla: p[0]!, peldanos: p });
    expect(m.medible).toBe(false);
    if (m.medible) return;
    expect(m.motivo).toContain("vocabulario de piezas");
    expect(m.motivo).toContain("NO se inventan");
  });

  it("peldaño sin estructura ni texto parseable: no medible", () => {
    const p = [{ id: 9, texto: "esto no es notación de nada", structure: null }];
    const m = construirMatrizCelda({ disciplina: "natacion", zona: "Z4", nivel: 5, semilla: p[0]!, peldanos: p });
    expect(m.medible).toBe(false);
  });

  it("nivel fuera de N1..N10: no medible, y no lanza", () => {
    const m = construirMatrizCelda({ disciplina: "natacion", zona: "Z4", nivel: 0, semilla: CELDA_Z4[0]!, peldanos: CELDA_Z4 });
    expect(m.medible).toBe(false);
    if (m.medible) return;
    expect(m.motivo).toContain("N1..N10");
  });

  it("avisa cuando el vocabulario sale de un solo peldaño", () => {
    const solo = [CELDA_Z4[0]!];
    const m = construirMatrizCelda({ disciplina: "natacion", zona: "Z4", nivel: 5, semilla: solo[0]!, peldanos: solo });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.peldanosLeidos).toBe(1);
    expect(m.avisos.some((a) => a.includes("Un solo peldaño legible"))).toBe(true);
  });
});

describe("casillasFueraDelVocabulario — se marca, NO se rechaza", () => {
  it("caza el `11x75` en una celda donde él escribe 25, 50 y 100", () => {
    // El caso real de los bloques 105/106 (natación·Z6·desarrollo_activar):
    // `3x(5x50Z6 C/1'30) R=100Z1`. Su vocabulario es 25/50/100, y la rejilla
    // —que solo conoce mínimo, máximo y grano— saca piezas de 75.
    const m = construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z6",
        nivel: 1,
        semilla: peldano(105, "3x(5x50Z6 C/1'30) R=100Z1"),
        peldanos: [
          peldano(105, "3x(5x50Z6 C/1'30) R=100Z1"),
          peldano(106, '3x100Z6 C/2\'15 + 12x25Z6 C/45"'),
        ],
      });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.vocabulario).toEqual([25, 50, 100]);

    const piezasFuera = m.casillasFueraDeVocabulario.map(
      (c) => m.esqueleto.rows[c.fila - 1]!.cells[c.col - 1]!.piece,
    );
    expect(piezasFuera.length).toBeGreaterThan(0);
    expect(piezasFuera.every((p) => !m.vocabulario.includes(p))).toBe(true);

    // Se informa…
    expect(m.avisos.some((a) => a.includes("no escribe en esta celda"))).toBe(true);
    // …y NO se rechaza: las casillas siguen ahí, con su forma.
    for (const c of m.casillasFueraDeVocabulario) {
      expect(m.esqueleto.rows[c.fila - 1]!.cells[c.col - 1]).not.toBeNull();
    }
  });

  it("no acusa a nadie cuando no hay vocabulario medido", () => {
    const esqueleto = {
      volumes: [1000],
      rows: [
        {
          targetContinuity: 0.25,
          cells: [{ reps: 4, piece: 250, volume: 1000, continuity: 0.25, volumeDeviation: 0 }],
        },
      ],
      avisos: [],
    };
    expect(casillasFueraDelVocabulario(esqueleto, [])).toEqual([]);
  });

  it("vacío cuando todas las piezas son suyas — la condición puede ser falsa", () => {
    const esqueleto = {
      volumes: [1000],
      rows: [
        {
          targetContinuity: 0.25,
          cells: [{ reps: 4, piece: 250, volume: 1000, continuity: 0.25, volumeDeviation: 0 }],
        },
      ],
      avisos: [],
    };
    expect(casillasFueraDelVocabulario(esqueleto, [250])).toEqual([]);
  });
});

describe("ubicarSemilla", () => {
  it("null cuando la fila que le toca está vacía en la columna base", () => {
    const esqueleto = {
      volumes: [1000],
      rows: [{ targetContinuity: 0.25, cells: [null] }],
      avisos: [],
    };
    expect(ubicarSemilla(esqueleto, 0.25)).toBeNull();
  });

  it("1-indexado, como se lee en pantalla", () => {
    const casilla = { reps: 4, piece: 250, volume: 1000, continuity: 0.25, volumeDeviation: 0 };
    const esqueleto = {
      volumes: [1000],
      rows: [
        { targetContinuity: 0.125, cells: [casilla] },
        { targetContinuity: 0.25, cells: [casilla] },
      ],
      avisos: [],
    };
    expect(ubicarSemilla(esqueleto, 0.25)).toEqual({ fila: 2, col: 1 });
  });
});
