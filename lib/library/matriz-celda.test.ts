import { describe, expect, it } from "vitest";

import {
  COLUMNAS_POR_DEFECTO,
  anclasDeContinuidad,
  casillasFueraDelVocabulario,
  celdaEnPuerto,
  construirMatrizCelda,
  estructuraDePeldano,
  granoDePieza,
  medirPeldanos,
  ubicarPeldanos,
  ubicarSemilla,
  unidadDeCelda,
  vocabularioDeCelda,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
import { continuousCapFor } from "@/lib/ai/rung-generator";
import { AVISO_TECHO_NIVEL, sameContinuity } from "@/lib/workouts/cell-matrix";
import { measureHardness } from "@/lib/workouts/hardness";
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

  it("lee la pieza en la UNIDAD que se le pasa, no siempre en metros", () => {
    // El agujero del ciclismo: pidiéndole metros a una celda de tiempo no lee
    // nada —correcto, no hay metros— y ANTES no había forma de pedirle otra cosa.
    const enMetros = vocabularioDeCelda([peldano(1, "4x8'Z4 r=2'")], "ciclismo", "Z4", "m");
    expect(enMetros.piezas).toEqual([]);
    expect(enMetros.peldanosLeidos).toBe(0);

    const enSegundos = vocabularioDeCelda([peldano(1, "4x8'Z4 r=2'")], "ciclismo", "Z4", "s");
    expect(enSegundos.piezas).toEqual([480]);
    expect(enSegundos.peldanosLeidos).toBe(1);
  });

  it("`unidadDeCelda` da la unidad SIN base de datos: la usa la server action", () => {
    // La server action tiene que elegir entre `zone_volume_meters` y
    // `zone_volume_seconds` del bloque vecino, y el block 5 tiene las DOS
    // pobladas (13.000 m y 3.000 s): equivocarse no da error, da un techo de
    // 3.360 sobre un eje en metros. La regla es una y vive aquí.
    expect(unidadDeCelda(peldano(1, "4x8'Z4 r=2'"), "ciclismo", "Z4")).toBe("s");
    expect(unidadDeCelda(peldano(2, SERIE_SIMPLE), "natacion", "Z4")).toBe("m");
    expect(unidadDeCelda(peldano(3, "esto no es notación"), "carrera", "Z3")).toBeNull();
  });

  it("sus `1'` y `2'` de bici dan un vocabulario de 60 y 120 segundos", () => {
    const v = vocabularioDeCelda(
      [peldano(1261, "16x1' PZ4 en llano. R':1'PZ1"), peldano(1349, "15x2' PZ4 en llano. R':2'PZ1")],
      "ciclismo",
      "Z4",
      "s",
    );
    expect(v.piezas).toEqual([60, 120]);
    expect(v.peldanosLeidos).toBe(2);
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
    expect(p.quantum.valor).toBe(50); // MCD de 50,100,200,300,400
    expect(p.maxReps.valor).toBe(29);
    expect(p.escalon.valor).toBeCloseTo(0.1, 6);
    // EL TECHO DE PIEZA ES EL DOCTRINAL, no su máximo (cambio 2026-08-16). Aquí
    // él escribe hasta 400 m, y `umbral-natacion-z4.md` §4 permite hasta 800: la
    // matriz podía ofrecer el doble de recorrido y se quedaba en lo ya escrito.
    expect(p.maxPiece.valor).toBe(800);
    expect(Math.max(...matriz.vocabulario)).toBe(400);
    expect(p.maxPiece.procedencia).toContain("umbral-natacion-z4.md");
    // Ninguna procedencia puede estar vacía: un número sin procedencia es un
    // número inventado con buena letra.
    for (const v of Object.values(p)) {
      expect(v.procedencia.length).toBeGreaterThan(10);
    }
  });

  it("el escalón cita LAS DOS fuentes en conflicto y no elige por él", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const proc = matriz.parametros.escalon.procedencia;
    expect(proc).toContain("Frandsen"); // la literatura, por SESIÓN
    expect(proc).toContain("LADDER_DOCTRINE.volumeStepRatio"); // su práctica
    expect(proc).toContain("+10%");
    expect(proc).toContain("+20%");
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
    // Desde el anclaje del eje de volumen (2026-08-16) la tercera columna la
    // fija SU dosis, no el escalón: las columnas se colocan donde él entrena.
    expect(matriz.esqueleto.volumes).toEqual([1400, 1600, 1800]);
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
    // La FILA se deriva del motor, no se cablea: al anclar el eje en sus
    // peldaños la rejilla gana filas por debajo y el 7x200 se corre hacia abajo.
    // Lo que se comprueba es lo que importa — que la casilla señalada ES la
    // suya, no en qué número de fila cayó.
    expect(matriz.semillaEnLaMatriz).not.toBeNull();
    const { fila, col } = matriz.semillaEnLaMatriz!;
    const casilla = matriz.esqueleto.rows[fila - 1]!.cells[col - 1]!;
    expect(`${casilla.reps}x${casilla.piece}`).toBe("7x200");
    expect(col).toBe(1);
  });

  it("el eje de filas contiene TODOS sus peldaños medibles", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.medibles).toBe(CELDA_Z4.length);
    expect(matriz.contencion.conFila).toBe(CELDA_Z4.length);
    expect(matriz.contencion.sinFila).toEqual([]);
  });

  it("su PIRÁMIDE se localiza en la COLUMNA 3, no en la base (natación)", () => {
    // `2x200 + 2x300 + 2x400` son 1.800 m y la columna base son 1.400: este
    // peldaño suyo no puede vivir en la base, y con la localización vieja —que
    // solo miraba `cells[0]`— era invisible en su propia rejilla. Cae en la
    // columna de 1.750 m, a un 2,8% de sus 1.800 (dentro del ±3%).
    if (!matriz.medible) throw new Error("debería ser medible");
    const piramide = matriz.peldanosUbicados.find((u) => u.id === 3567)!;
    expect(piramide.volumen).toBe(1800);
    expect(piramide.casilla).not.toBeNull();
    expect(piramide.casilla!.col).toBe(3);
    const c = matriz.esqueleto.rows[piramide.casilla!.fila - 1]!.cells[2]!;
    expect(`${c.reps}x${c.piece}`).toBe("6x300");

    // Su serie simple sigue en la base, y su entreno de dos tamaños no cabe en
    // ninguna: tres peldaños, tres respuestas distintas. Si la localización se
    // volviera permisiva, esto caería.
    expect(matriz.peldanosUbicados.find((u) => u.id === 3575)!.casilla).toEqual({ fila: 3, col: 1 });
    const dosTamanos = matriz.peldanosUbicados.find((u) => u.id === 3578)!;
    expect(dosTamanos.casilla).toBeNull();
    expect(dosTamanos.codigo).toBe("volumen_fuera");
    expect(matriz.contencion.conCasilla).toBe(2);
  });

  it("`medirPeldanos` mide el VOLUMEN, que es lo que `anclasDeContinuidad` tira", () => {
    // Sin el volumen no hay forma de saber en qué COLUMNA vive un peldaño, que
    // es justo lo que hacía imposible marcar sus escaleras de dosis creciente.
    const medidos = medirPeldanos(CELDA_Z4, "natacion", "Z4");
    expect(medidos.map((m) => m.volumen)).toEqual([1400, 1800, 1800]);
    expect(medidos.map((m) => m.id)).toEqual(anclasDeContinuidad(CELDA_Z4, "natacion", "Z4").map((a) => a.id));
  });

  it("ofrece filas MÁS continuas que su máximo, marcadas como pieza nueva", () => {
    // La otra mitad del arreglo del techo: con el tope doctrinal en 800 m la
    // rejilla propone tramos por encima de los 400 que él escribe. No se
    // recortan — se marcan, que es información de novedad y no un reproche.
    if (!matriz.medible) throw new Error("debería ser medible");
    const suMaximo = Math.max(...matriz.vocabulario);
    const porEncima = matriz.esqueleto.rows.flatMap((r, i) =>
      r.cells.map((c, j) => (c && c.piece > suMaximo ? { c, fila: i + 1, col: j + 1 } : null)),
    ).filter((x) => x !== null);
    expect(porEncima.length).toBeGreaterThan(0);
    const marcadas = new Set(matriz.casillasFueraDeVocabulario.map((c) => `${c.fila}:${c.col}`));
    for (const p of porEncima) {
      expect(p!.c.piece).toBeLessThanOrEqual(800);
      expect(marcadas.has(`${p!.fila}:${p!.col}`)).toBe(true);
    }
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
  it("una celda de TIEMPO ya no se declara ilegible (era el agujero de la bici)", () => {
    // Este test decía lo contrario hasta el 2026-08-16: `4x8'Z4 r=2'` salía «no
    // medible» porque `vocabularioDeCelda` solo sabía leer metros. No faltaban
    // datos —`measureHardness` mide ese mismo entreno— faltaba construcción.
    const p = [peldano(1, "4x8'Z4 r=2'")];
    const m = construirMatrizCelda({ disciplina: "ciclismo", zona: "Z4", nivel: 5, semilla: p[0]!, peldanos: p });
    expect(m.medible).toBe(true);
    if (!m.medible) return;
    expect(m.semilla.unidad).toBe("s");
    expect(m.semilla.volumen).toBe(1920); // 4 × 8'
    expect(m.vocabulario).toEqual([480]);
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

/* -------------------------------------------------------------------------- */
/* DEFECTO 1 — el eje de FILAS estaba truncado por abajo                       */
/* -------------------------------------------------------------------------- */

/**
 * Su celda REAL de carrera·Z3·desarrollo_activar·N5 (`workout_blocks` 5), los
 * diez peldaños tal como están en la base. Todos son 13.000 m en zona: lo que
 * progresa es la FORMA, que es exactamente para lo que sirve el eje de filas.
 *
 * Medido el 2026-08-16 con la rejilla por defecto: **6 de 10 tenían fila** y la
 * semilla (`26x500`, continuidad 0,038) no era una de ellas — la matriz de esta
 * celda no contenía el entreno del que nacía.
 */
const CELDA_CARRERA_Z3: PeldanoDeCelda[] = [
  peldano(3440, `26x500Z3 r=15"Z1`),
  peldano(3441, `18x700Z3 r=20"Z1 +400Z3`),
  peldano(3442, `13x1000Z3 r=30"Z1`),
  peldano(3443, `10x1300Z3 r=35"Z1`),
  peldano(3444, `8x1500Z3 r=35"Z1 +1000Z3`),
  peldano(3445, `6x2000Z3 r=40"Z1 +1000Z3`),
  peldano(3446, `4x3000Z3 r=50"Z1 +1000Z3`),
  peldano(3447, `7000+6000Z3 r=1'30"Z1`),
  peldano(3448, `8000+5000Z3 r=1'Z1`),
  peldano(1840, `13000Z3`),
];

describe("carrera·Z3·N5 (block 5) — los DIEZ peldaños tienen fila", () => {
  const matriz = construirMatrizCelda({
    disciplina: "carrera",
    zona: "Z3",
    nivel: 5,
    semilla: CELDA_CARRERA_Z3[0]!, // el 26x500, el que se quedaba fuera
    peldanos: CELDA_CARRERA_Z3,
  });

  it("la celda se mide entera: 13.000 m en zona en los diez", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.semilla.volumen).toBe(13000);
    expect(matriz.semilla.unidad).toBe("m");
    expect(matriz.semilla.continuidad).toBeCloseTo(1 / 26, 4);
    expect(matriz.peldanosLeidos).toBe(10);
  });

  it("CADA peldaño suyo encuentra fila — 10 de 10, era 6", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.medibles).toBe(10);
    expect(matriz.contencion.conFila).toBe(10);
    expect(matriz.contencion.sinFila).toEqual([]);
    // Y cada uno se puede UBICAR en la columna base, que es donde está su volumen.
    for (const p of CELDA_CARRERA_Z3) {
      const st = estructuraDePeldano(p, "carrera")!;
      const m = measureHardness(st, { targetZone: "Z3" });
      expect(ubicarSemilla(matriz.esqueleto, m.shapeContinuity)).not.toBeNull();
    }
  });

  it("`semillaEnLaMatriz` deja de ser null para el 26x500", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.semillaEnLaMatriz).not.toBeNull();
    const { fila, col } = matriz.semillaEnLaMatriz!;
    const casilla = matriz.esqueleto.rows[fila - 1]!.cells[col - 1]!;
    expect(`${casilla.reps}x${casilla.piece}`).toBe("26x500");
    expect(matriz.avisos.some((a) => a.includes("no lo contiene"))).toBe(false);
  });

  it("las filas NO son la rejilla por defecto: son las suyas", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const filas = matriz.esqueleto.rows.map((r) => r.targetContinuity);
    // Su 0,038 y su 0,053 no existen en `DEFAULT_CONTINUITY_TARGETS` (que
    // empieza en 1/12 = 0,083): son anclas suyas.
    expect(filas.some((f) => sameContinuity(f, 1 / 26))).toBe(true);
    expect(filas.some((f) => sameContinuity(f, 1 / 19))).toBe(true);
    expect(matriz.parametros.filas.procedencia).toContain("ANCLADAS");
  });

  it("las formas NUEVAS del relleno siguen ahí y solo van MARCADAS", () => {
    // La variedad es el objetivo del catálogo: anclar no debe sesgar la rejilla
    // hacia sus formas. Se comprueba que sigue habiendo casillas que él no
    // escribe, que están marcadas, y que NO se han quitado.
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.casillasFueraDeVocabulario.length).toBeGreaterThan(0);
    for (const c of matriz.casillasFueraDeVocabulario) {
      const casilla = matriz.esqueleto.rows[c.fila - 1]!.cells[c.col - 1];
      expect(casilla).not.toBeNull();
      expect(matriz.vocabulario).not.toContain(casilla!.piece);
    }
  });

  it("carrera·Z3 no tiene tope doctrinal, y eso se DICE en vez de fingirlo", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(continuousCapFor("carrera", "Z3", "m")).toBeNull();
    expect(matriz.parametros.maxPiece.valor).toBe(13000); // su 13000 continuo
    expect(matriz.parametros.maxPiece.procedencia).toContain("NO MEDIDO");
  });
});

/* -------------------------------------------------------------------------- */
/* DEFECTO 2 — el CICLISMO entero era ilegible                                 */
/* -------------------------------------------------------------------------- */

/** Su celda REAL de ciclismo·Z4·mantenimiento·N10 (`workout_blocks` 22). */
const CELDA_BICI_Z4: PeldanoDeCelda[] = [
  peldano(1261, "16x1' PZ4 en llano. R':1'PZ1"),
  peldano(1269, "17x1' PZ4 en llano. R':1'PZ1"),
  peldano(1279, "18x1' PZ4 en llano. R':1'PZ1"),
  peldano(1289, "19x1' PZ4 en llano. R':1'PZ1"),
  peldano(1299, "20x1' PZ4 en llano. R':1'PZ1"),
  peldano(1309, "11x2' PZ4 en llano. R':2'PZ1"),
  peldano(1319, "12x2' PZ4 en llano. R':2'PZ1"),
  peldano(1329, "13x2' PZ4 en llano. R':2'PZ1"),
  peldano(1339, "14x2' PZ4 en llano. R':2'PZ1"),
  peldano(1349, "15x2' PZ4 en llano. R':2'PZ1"),
];

describe("ciclismo·Z4 (block 22) — la celda de TIEMPO ya es legible", () => {
  const matriz = construirMatrizCelda({
    disciplina: "ciclismo",
    zona: "Z4",
    nivel: 10,
    semilla: CELDA_BICI_Z4[0]!, // el 16x1'
    peldanos: CELDA_BICI_Z4,
    columnas: 4,
  });

  it("es MEDIBLE — salía «ninguno de sus 10 peldaños deja leer»", () => {
    expect(matriz.medible).toBe(true);
    if (!matriz.medible) return;
    expect(matriz.peldanosLeidos).toBe(10);
    expect(matriz.semilla.unidad).toBe("s");
    expect(matriz.semilla.volumen).toBe(960); // 16 × 1'
  });

  it("el grano sale del MCD de sus piezas: 60 s, sin cuadrícula de piscina", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.vocabulario).toEqual([60, 120]);
    expect(matriz.parametros.quantum.valor).toBe(60);
    expect(matriz.parametros.quantum.procedencia).toContain("máximo común divisor");
    expect(matriz.parametros.quantum.procedencia).toContain("cuadrícula física");
    expect(matriz.parametros.minPiece.valor).toBe(60);
  });

  it("las columnas van en SEGUNDOS y su 16x1' está dentro", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.esqueleto.volumes[0]).toBe(960);
    for (const v of matriz.esqueleto.volumes) expect(v % 60).toBe(0);
    expect(matriz.semillaEnLaMatriz).not.toBeNull();
    const { fila, col } = matriz.semillaEnLaMatriz!;
    const casilla = matriz.esqueleto.rows[fila - 1]!.cells[col - 1]!;
    expect(`${casilla.reps}x${casilla.piece}`).toBe("16x60");
  });

  it("el techo de pieza es el DOCTRINAL de bici·Z4 en llano (2 minutos)", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(continuousCapFor("ciclismo", "Z4", "s")?.cap).toBe(120);
    expect(matriz.parametros.maxPiece.valor).toBe(120);
    for (const row of matriz.esqueleto.rows) {
      for (const c of row.cells) if (c) expect(c.piece).toBeLessThanOrEqual(120);
    }
  });

  it("NADA del piso de descanso de natación se activa en bici", () => {
    // `salidasBajoPiso` es de natación (`pisoDescansoDeCelda` devuelve null para
    // el resto). Si alguna vez se activara aquí, avisaría de un piso que nadie
    // ha medido para el ciclismo — inventarlo es lo que la nota de
    // `ZONE_REST_FLOOR_S` prohíbe expresamente.
    if (!matriz.medible) throw new Error("debería ser medible");
    for (const a of matriz.avisos) {
      expect(a).not.toContain("piso");
      expect(a).not.toContain("salida");
      expect(a).not.toContain("sin comprobar");
    }
  });

  it("el contexto de PUERTO cambia el tope, y sale de sus propias palabras", () => {
    // Bici Z4 tiene dos topes («60' en puerto / 2' en llano — el contexto
    // manda»). El parser pierde el modificador de `6x8' PZ4, subiendo puerto`
    // (va tras una coma), así que el contexto se lee también del texto suyo.
    expect(celdaEnPuerto(CELDA_BICI_Z4, "ciclismo")).toBe(false);
    const enPuerto = [peldano(1262, "6x8' PZ4, subiendo puerto")];
    expect(celdaEnPuerto(enPuerto, "ciclismo")).toBe(true);
    expect(continuousCapFor("ciclismo", "Z4", "s", true)?.cap).toBe(3600);

    const m = construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: enPuerto[0]!,
      peldanos: enPuerto,
    });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.parametros.maxPiece.valor).toBe(3600);
    expect(m.parametros.maxPiece.procedencia).toContain("PUERTO");
    // Y NO se le acusa de pasarse de un tope que en puerto no le aplica.
    expect(m.avisos.some((a) => a.includes("pasa del tope doctrinal"))).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* EL TECHO DEL EJE DE VOLUMEN: el nivel fija el máximo                        */
/* -------------------------------------------------------------------------- */

describe("construirMatrizCelda — el techo del nivel para las columnas", () => {
  /** Medido: la misma celda en N6 es `workout_blocks` 6 con 15.000 m en zona. */
  const TECHO_N6 = {
    valor: 15000,
    procedencia: "volumen en zona de ESTA MISMA celda en N6 (workout_blocks 6, `zone_volume_meters` = 15000 m)",
  };

  const conTecho = construirMatrizCelda({
    disciplina: "carrera",
    zona: "Z3",
    nivel: 5,
    semilla: CELDA_CARRERA_Z3[0]!,
    peldanos: CELDA_CARRERA_Z3,
    columnas: 4,
    techoVolumen: TECHO_N6,
  });

  it("ninguna columna pasa de los 15.000 del N6", () => {
    if (!conTecho.medible) throw new Error("debería ser medible");
    for (const v of conTecho.esqueleto.volumes) expect(v).toBeLessThanOrEqual(15000);
    expect(conTecho.parametros.techoVolumen.valor).toBe(15000);
    expect(conTecho.parametros.techoVolumen.procedencia).toContain("N6");
  });

  it("y sin techo llegarían más lejos: el parámetro está HACIENDO algo", () => {
    const sinTecho = construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z3",
      nivel: 5,
      semilla: CELDA_CARRERA_Z3[0]!,
      peldanos: CELDA_CARRERA_Z3,
      columnas: 4,
    });
    if (!sinTecho.medible || !conTecho.medible) throw new Error("deberían ser medibles");
    expect(sinTecho.esqueleto.volumes.at(-1)!).toBeGreaterThan(15000);
    expect(conTecho.esqueleto.volumes.length).toBeLessThan(sinTecho.esqueleto.volumes.length);
  });

  it("el aviso dice el techo, su procedencia y que lo que toca es SUBIR DE NIVEL", () => {
    if (!conTecho.medible) throw new Error("debería ser medible");
    const aviso = conTecho.avisos.find((a) => a.startsWith(AVISO_TECHO_NIVEL));
    expect(aviso).toBeDefined();
    expect(aviso).toContain("15000");
    expect(aviso).toContain("workout_blocks 6");
    expect(aviso).toContain("SUBIR DE NIVEL");
  });

  it("una celda corta NO lo toca — la condición puede ser falsa", () => {
    const corta = construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z3",
      nivel: 5,
      semilla: CELDA_CARRERA_Z3[0]!,
      peldanos: CELDA_CARRERA_Z3,
      columnas: 1,
      techoVolumen: TECHO_N6,
    });
    if (!corta.medible) throw new Error("debería ser medible");
    expect(corta.avisos.some((a) => a.startsWith(AVISO_TECHO_NIVEL))).toBe(false);
    expect(corta.esqueleto.volumes).toHaveLength(2);
  });

  it("sin vecino de nivel se DECLARA, con el motivo, y no se inventa techo", () => {
    const sinVecino = construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: CELDA_BICI_Z4[0]!,
      peldanos: CELDA_BICI_Z4,
      columnas: 3,
      techoVolumen: { valor: null, procedencia: "N10 es el nivel más alto del catálogo" },
    });
    if (!sinVecino.medible) throw new Error("debería ser medible");
    expect(sinVecino.parametros.techoVolumen.valor).toBeNull();
    expect(sinVecino.avisos.some((a) => a.includes("no tiene techo MEDIDO"))).toBe(true);
    expect(sinVecino.avisos.some((a) => a.includes("N10 es el nivel más alto"))).toBe(true);
    // Sube igual, y AHORA el ancho lo dictan sus dosis: cada volumen distinto
    // que él escribe en la celda es una columna («puede haber más columnas, no
    // hay mínimo ni máximo» — su decisión del 2026-08-17). `columnas: 3` ya no
    // es un tope: es cuántas GENERADAS se añaden si queda sitio.
    expect(sinVecino.esqueleto.volumes.length).toBeGreaterThanOrEqual(4);
    expect(sinVecino.pasos.filter((p) => p.esAncla).length).toBeGreaterThan(0);
  });

  it("«nadie lo ha buscado» NO es lo mismo que «no lo tiene»", () => {
    const sinPreguntar = construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z3",
      nivel: 5,
      semilla: CELDA_CARRERA_Z3[0]!,
      peldanos: CELDA_CARRERA_Z3,
    });
    if (!sinPreguntar.medible) throw new Error("debería ser medible");
    expect(sinPreguntar.avisos.some((a) => a.includes("nadie lo ha buscado"))).toBe(true);
    expect(sinPreguntar.avisos.some((a) => a.includes("no tiene techo MEDIDO"))).toBe(false);
    expect(sinPreguntar.parametros.techoVolumen.procedencia).toContain("nadie ha buscado");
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

    // Se informa… (en segunda persona: quien lee la rejilla es el entrenador)
    expect(m.avisos.some((a) => a.includes("no escribes en esta celda"))).toBe(true);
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

/* -------------------------------------------------------------------------- */
/* DEFECTO 3 — la rejilla solo sabía localizar UN entreno suyo, y en la col. 1  */
/* -------------------------------------------------------------------------- */

/**
 * Su celda REAL de ciclismo·Z4·desarrollo_activar·N10 (`workout_blocks` 21), los
 * diez peldaños con sus `workouts.id` y sus `variation_index` de la base.
 *
 * Es EL caso de su corrección del 2026-08-16: «la escalera ya está dentro de la
 * rejilla». Sus diez peldaños son cinco formas (6x / 4x / 3x / 2x / continuo) a
 * dos dosis (2.880 s y 3.600 s) — literalmente un recorrido por la rejilla. Y es
 * el caso que la localización vieja no podía ni empezar a marcar: la mitad de
 * sus peldaños viven en la columna 3, no en la base.
 */
const CELDA_BICI_PUERTO: PeldanoDeCelda[] = [
  { id: 1262, texto: "6x8’ PZ4, subiendo puerto", structure: null, indice: 1 },
  { id: 1270, texto: "4x12’ PZ4, subiendo puerto", structure: null, indice: 2 },
  { id: 1280, texto: "3x17’ PZ4, subiendo puerto", structure: null, indice: 3 },
  { id: 1290, texto: "2x25’ PZ4, subiendo puerto", structure: null, indice: 4 },
  { id: 1300, texto: "50’ PZ4, subiendo puerto", structure: null, indice: 5 },
  { id: 1310, texto: "6x10’ PZ4, subiendo puerto", structure: null, indice: 6 },
  { id: 1320, texto: "4x15’ PZ4, subiendo puerto", structure: null, indice: 7 },
  { id: 1330, texto: "3x20’ PZ4, subiendo puerto", structure: null, indice: 8 },
  { id: 1340, texto: "2x30’ PZ4, subiendo puerto", structure: null, indice: 9 },
  { id: 1350, texto: "60’ PZ4, subiendo puerto", structure: null, indice: 10 },
];

describe("ciclismo·Z4·N10 (block 21) — TODOS sus peldaños en la rejilla", () => {
  const matriz = construirMatrizCelda({
    disciplina: "ciclismo",
    zona: "Z4",
    nivel: 10,
    semilla: CELDA_BICI_PUERTO[0]!, // el 6x8', que es su primer peldaño
    peldanos: CELDA_BICI_PUERTO,
  });

  /** La casilla que ocupa un peldaño, escrita como se lee. `null` si no cabe. */
  function formaEn(id: number): string | null {
    if (!matriz.medible) throw new Error("debería ser medible");
    const u = matriz.peldanosUbicados.find((x) => x.id === id)!;
    if (u.casilla === null) return null;
    const c = matriz.esqueleto.rows[u.casilla.fila - 1]!.cells[u.casilla.col - 1]!;
    return `${c.reps}x${c.piece}`;
  }
  function ubicado(id: number) {
    if (!matriz.medible) throw new Error("debería ser medible");
    return matriz.peldanosUbicados.find((x) => x.id === id)!;
  }

  it("se mide entera: 10 peldaños, en SEGUNDOS y con contexto de puerto", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.peldanosUbicados).toHaveLength(10);
    expect(matriz.semilla.unidad).toBe("s");
    expect(matriz.semilla.volumen).toBe(2880); // 6 × 8'
    expect(celdaEnPuerto(CELDA_BICI_PUERTO, "ciclismo")).toBe(true);
  });

  it("LOCALIZA peldaños suyos en la COLUMNA 3 — lo que antes era imposible", () => {
    // Sus cinco peldaños de 3.600 s (`6x10'` … `60'`) no viven en la columna
    // base y no pueden: la base es 2.880 s. Con `ubicarSemilla`, que solo mira
    // `cells[0]`, ninguno de los cinco se podía marcar jamás.
    if (!matriz.medible) throw new Error("debería ser medible");
    for (const id of [1310, 1320, 1330, 1340, 1350]) {
      const u = ubicado(id);
      expect(u.casilla).not.toBeNull();
      expect(u.casilla!.col).toBeGreaterThan(1);
      expect(u.volumen).toBe(3600);
      // Y la casilla señalada tiene de verdad su dosis (±3%).
      const c = matriz.esqueleto.rows[u.casilla!.fila - 1]!.cells[u.casilla!.col - 1]!;
      expect(Math.abs(c.volume - u.volumen) / Math.max(c.volume, u.volumen)).toBeLessThanOrEqual(0.03);
    }
    // La columna a la que van es SUYA: 3.600 s exactos, no una aproximación
    // generada por el escalón. Antes el eje daba 3.540 y ellos entraban por el
    // margen del ±3%; ahora la columna ES su dosis.
    expect(matriz.esqueleto.volumes[ubicado(1350).casilla!.col - 1]).toBe(3600);
  });

  it("y la localización vieja (solo columna base) NO los alcanzaba", () => {
    // La condición puede ser falsa: si `ubicarPeldanos` no aportara nada, este
    // test pasaría en verde igualmente. Se comprueba que aporta.
    if (!matriz.medible) throw new Error("debería ser medible");
    const enBase = matriz.peldanosUbicados.filter((u) => u.casilla?.col === 1);
    const fuera = matriz.peldanosUbicados.filter((u) => u.casilla !== null && u.casilla.col !== 1);
    expect(enBase.length).toBe(2);
    // Con el eje anclado en sus dosis son OCHO fuera de la base: los tres de
    // ~50' (que antes no cabían en ninguna) más los cinco de 60'.
    expect(fuera.length).toBe(8);
  });

  it("DOS peldaños suyos disputan la misma casilla, y se declara", () => {
    // `6x8'` y `4x12'` son 2.880 s los dos, y como su notación no anota el
    // descanso entre repeticiones el aplanado los funde en un único tramo
    // continuo: los dos miden continuidad 1,000. Para la rejilla son el MISMO
    // entreno. No se arbitra —los dos son suyos— pero se dice.
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(ubicado(1262).continuidad).toBeCloseTo(1, 6);
    expect(ubicado(1270).continuidad).toBeCloseTo(1, 6);
    expect(ubicado(1262).casilla).toEqual(ubicado(1270).casilla);
    expect(ubicado(1262).disputaCon).toEqual([1270]);
    expect(ubicado(1270).disputaCon).toEqual([1262]);
    // Los cinco de 3.600 s disputan entre ellos: cinco formas, una casilla.
    expect(ubicado(1350).disputaCon.sort()).toEqual([1310, 1320, 1330, 1340]);

    const aviso = matriz.avisos.find((a) => a.includes("MISMA casilla"));
    expect(aviso).toBeDefined();
    expect(aviso).toContain("6x8");
    expect(aviso).toContain("descanso escrito");
  });

  it("ahora CABEN los diez: el eje se coloca donde él entrena", () => {
    // Antes del anclaje del eje de volumen (2026-08-16), `3x17'` (51'),
    // `2x25'` (50') y `50'` caían en los HUECOS entre columnas: a un 3,8-4,0%
    // de la más próxima cuando la rejilla admite un 3,0%. Su corrección fue
    // literal: «me tienes que explicar por qué no caben y HACER QUE QUEPAN».
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.sinCasilla).toEqual([]);
    expect(matriz.contencion.conCasilla).toBe(10);
    // Y dos de las tres columnas son SUYAS, no propuestas por el escalón.
    const anclas = matriz.pasos.filter((p) => p.esAncla);
    expect(anclas.length).toBe(2);
    expect(anclas.map((p) => p.volume)).toEqual([3000, 3600]);
  });

  it("una dosis suya que nadie esperaba SE HACE SU COLUMNA", () => {
    // Antes, un peldaño de 2 h contra un eje de 48'-60' se quedaba fuera y la
    // pantalla lo explicaba en un párrafo. Desde que el eje se ancla en sus
    // dosis SIN tope de ancho, no hay nada que explicar: entra y trae su propia
    // columna. Es la diferencia entre justificar un hueco y no tenerlo.
    const conIntruso = construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: CELDA_BICI_PUERTO[0]!,
      peldanos: [...CELDA_BICI_PUERTO, { id: 9999, texto: "1x120’ PZ4", structure: null, indice: 11 }],
    });
    if (!conIntruso.medible) throw new Error("debería ser medible");
    const intruso = conIntruso.peldanosUbicados.find((u) => u.id === 9999)!;
    expect(intruso.casilla).not.toBeNull();
    // Y su columna es SUYA, no una aproximación del escalón.
    const columna = conIntruso.pasos[intruso.casilla!.col - 1]!;
    expect(columna.esAncla).toBe(true);
    expect(columna.volume).toBe(7200);
  });

  it("`conCasilla` es la cifra estricta, y NO coincide con las viejas", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.medibles).toBe(10);
    expect(matriz.contencion.conCasilla).toBe(10);
    // Las dos viejas dicen 10 de 10 y se leen como contención perfecta: `conFila`
    // porque los diez colapsan en una sola fila, y `conCasillaEnBase` porque no
    // mira el volumen. Esta divergencia está fijada a propósito — si alguna vez
    // coinciden, es que una de las tres ha dejado de medir lo suyo.
    expect(matriz.contencion.conFila).toBe(10);
    expect(matriz.contencion.conCasillaEnBase).toBe(10);
  });

  it("cada peldaño conserva su índice de escalera, para poder enlazarlo", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.peldanosUbicados.map((u) => u.indice)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // Sin `indice` no se inventa uno a partir de la posición.
    const sinIndice = construirMatrizCelda({
      disciplina: "ciclismo",
      zona: "Z4",
      nivel: 10,
      semilla: { ...CELDA_BICI_PUERTO[0]!, indice: undefined },
      peldanos: CELDA_BICI_PUERTO.map((p) => ({ ...p, indice: undefined })),
    });
    if (!sinIndice.medible) throw new Error("debería ser medible");
    expect(sinIndice.peldanosUbicados.every((u) => u.indice === null)).toBe(true);
  });

  it("las casillas suyas y las generadas SIGUEN conviviendo — no se sesga nada", () => {
    // Anclar y localizar no puede quitar formas nuevas de la rejilla: la
    // variedad es el objetivo declarado del catálogo.
    if (!matriz.medible) throw new Error("debería ser medible");
    const conCasilla = new Set(
      matriz.peldanosUbicados.filter((u) => u.casilla).map((u) => `${u.casilla!.fila}:${u.casilla!.col}`),
    );
    const todas = matriz.esqueleto.rows.flatMap((r, i) =>
      r.cells.map((c, j) => (c ? `${i + 1}:${j + 1}` : null)),
    ).filter((x) => x !== null);
    const generadas = todas.filter((k) => !conCasilla.has(k!));
    expect(generadas.length).toBeGreaterThan(0);
  });
});

/* -------------------------------------------------------------------------- */
/* NATACIÓN — los otros dos motivos, con su celda real de Z6                   */
/* -------------------------------------------------------------------------- */

/**
 * Su celda REAL de natación·Z6·N2 (`workout_blocks` 106), los diez peldaños de
 * la base con sus ids y sus índices. Es su escalera de composiciones: nueve de
 * los diez son 600 m y el primero 750, así que la rejilla que nace del primero
 * no alcanza a los otros nueve — y eso hay que poder verlo.
 */
const CELDA_NADO_Z6: PeldanoDeCelda[] = [
  { id: 51, texto: "3x(5x50Z6 C/1’30) R=100Z1", structure: null, indice: 1 },
  { id: 56, texto: "3x100Z6 C/2’15  + 12x25Z6 C/45\"", structure: null, indice: 2 },
  { id: 61, texto: "3x100Z6 C/2’15 r=100Z1 + 6x50Z6 C/1’30", structure: null, indice: 3 },
  { id: 66, texto: "2x100Z6 C/2’15 + 4x50Z6 C/1’30 + 8x25 Z6 C/45\")200Z1", structure: null, indice: 4 },
  { id: 71, texto: "2x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))100Z1", structure: null, indice: 5 },
  { id: 76, texto: "3x(100Z6 C/2’15 + 4x25Z6 C/45\")R=100Z1", structure: null, indice: 6 },
  { id: 81, texto: "3x(100Z6 C/2’15 + 2x50 Z6 C/1’30)R=200Z1", structure: null, indice: 7 },
  { id: 86, texto: "3x(100Z6 C/2’15 + 4x25 C/45\") R=200Z1", structure: null, indice: 8 },
  { id: 91, texto: "2x(2x100Z6 C/2’15 r=100Z1 + 2x50Z6 C/1’30)R=100Z1", structure: null, indice: 9 },
  { id: 96, texto: "3x(2x100Z6 C/2’15)R=100Z1", structure: null, indice: 10 },
];

describe("natación·Z6·N2 (block 106) — cuando la rejilla no alcanza su escalera", () => {
  const matriz = construirMatrizCelda({
    disciplina: "natacion",
    zona: "Z6",
    nivel: 2,
    semilla: CELDA_NADO_Z6[0]!, // su primer peldaño, que es lo que abre la pantalla
    peldanos: CELDA_NADO_Z6,
  });
  function ubicado(id: number) {
    if (!matriz.medible) throw new Error("debería ser medible");
    return matriz.peldanosUbicados.find((x) => x.id === id)!;
  }

  it("el peldaño del que nace la rejilla SÍ tiene casilla", () => {
    // La condición puede ser falsa: en esta misma celda nueve de diez no la
    // tienen. Si el primero tampoco la tuviera, no habría rejilla que mirar.
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(ubicado(51).casilla).toEqual({ fila: 1, col: 1 });
    expect(ubicado(51).codigo).toBeNull();
    expect(ubicado(51).motivo).toBeNull();
  });

  it("y NUEVE de sus diez se quedan fuera — con el motivo de cada uno", () => {
    // Su primer peldaño son 750 m y los otros nueve, 600 o 400: la rejilla que
    // nace del primero no llega a ellos. Es información sobre la SEMILLA y sobre
    // el eje de volumen, no sobre sus entrenos, y por eso tiene que verse.
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.medibles).toBe(10);
    expect(matriz.contencion.conCasilla).toBe(1);
    expect(matriz.contencion.sinCasilla).toHaveLength(9);
    // Ninguno se queda con un `null` mudo.
    for (const u of matriz.peldanosUbicados) {
      if (u.casilla !== null) continue;
      expect(u.codigo).not.toBeNull();
      expect(u.motivo!.length).toBeGreaterThan(40);
      expect(u.motivo).toContain(`workout ${u.id}`);
    }
  });

  it("SIN FILA: su `3x(2x100)` no tiene ninguna fila con esa forma", () => {
    // Continuidad 0,167 contra filas de 0,067 / 0,083 / 0,104: la más cercana
    // está a un 37%, muy fuera del ±15% del eje. El eje se ancló en sus
    // peldaños, pero esa fila se cayó por quedarse vacía en las tres columnas.
    if (!matriz.medible) throw new Error("debería ser medible");
    const u = ubicado(96);
    expect(u.codigo).toBe("sin_fila");
    expect(u.continuidad).toBeCloseTo(1 / 6, 3);
    expect(u.motivo).toContain("no tiene ninguna fila");
    // El motivo ENUMERA las filas que sí hay: sin eso no se sabe qué falta.
    expect(u.motivo).toContain("0,067");
    expect(matriz.contencion.sinFila).toContain(96);
  });

  it("VOLUMEN FUERA: su forma está, su dosis no", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const u = ubicado(56);
    expect(u.codigo).toBe("volumen_fuera");
    expect(u.volumen).toBe(600);
    expect(u.motivo).toContain("750"); // la casilla más próxima con su forma
    expect(u.motivo).toContain("20,0%");
    expect(u.motivo).toContain("otra columna");
  });

  it("`sin_fila` y `volumen_fuera` NO se confunden: son cosas distintas", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const codigos = new Set(matriz.peldanosUbicados.map((u) => u.codigo));
    expect(codigos).toContain("sin_fila");
    expect(codigos).toContain("volumen_fuera");
    expect(codigos).toContain(null); // y alguno SÍ cabe
  });
});

/* -------------------------------------------------------------------------- */

describe("ubicarPeldanos — la geometría, sin catálogo", () => {
  const casilla = (reps: number, piece: number, volume?: number) => ({
    reps,
    piece,
    volume: volume ?? reps * piece,
    continuity: 1 / reps,
    volumeDeviation: 0,
  });

  it("OTRA FORMA: hay fila suya y lo que hay ahí NO es su entreno", () => {
    /**
     * Números REALES, medidos en vivo el 2026-08-17 sobre las estructuras
     * GUARDADAS del bloque 106 (natación·Z6·N2): la rejilla que nace de su
     * `3x(5x50)` sale con columnas de 750/850/925 m y una fila ≈0,125 cuya única
     * casilla es un `9x100`. Su `2x(2x(100 + 50))` (workout 71) mide 600 m y
     * continuidad 0,139: la fila le vale (a un 11%, dentro del ±15%) pero el
     * `9x100` no (0,111, a un 20%).
     *
     * Se prueba aquí y no reconstruyendo la celda entera porque el reparseo de
     * esos textos NO da la misma medida que la estructura guardada —el propio
     * `estructuraDePeldano` documenta por qué manda la guardada— y un fixture de
     * diez estructuras JSON pesaría más que lo que prueba. Los tres números
     * salen del catálogo, ninguno está elegido.
     */
    const esqueleto = {
      volumes: [750, 850, 925],
      rows: [
        {
          targetContinuity: 0.125,
          cells: [null, null, { reps: 9, piece: 100, volume: 900, continuity: 1 / 9, volumeDeviation: 0.027 }],
        },
      ],
      avisos: [],
    };
    const [u] = ubicarPeldanos(esqueleto, [
      { id: 71, texto: "2x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))100Z1", volumen: 600, continuidad: 0.1389 },
    ]);
    expect(u!.casilla).toBeNull();
    expect(u!.codigo).toBe("otra_forma");
    expect(u!.motivo).toContain("9x100");
    expect(u!.motivo).toContain("NO es tu forma");
    // La condición puede ser falsa: con la MISMA fila y una casilla que sí es su
    // forma y su dosis, se localiza.
    const conSuForma = {
      ...esqueleto,
      rows: [
        {
          targetContinuity: 0.125,
          cells: [null, null, { reps: 7, piece: 86, volume: 602, continuity: 1 / 7, volumeDeviation: 0.01 }],
        },
      ],
    };
    expect(
      ubicarPeldanos(conSuForma, [
        { id: 71, texto: "2x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))100Z1", volumen: 600, continuidad: 0.1389 },
      ])[0]!.casilla,
    ).toEqual({ fila: 1, col: 3 });
  });

  it("FILA VACÍA: hay fila para su forma y ninguna columna la llena", () => {
    // Este caso no lo puede producir `construirMatrizCelda` —
    // `buildCellMatrixSkeleton` tira las filas que se quedan sin ninguna
    // casilla— pero `ubicarPeldanos` acepta cualquier esqueleto, y una rama que
    // no se puede probar es una rama que nadie sabe si funciona.
    const esqueleto = { volumes: [1400, 1600], rows: [{ targetContinuity: 0.25, cells: [null, null] }], avisos: [] };
    const [u] = ubicarPeldanos(esqueleto, [
      { id: 1, texto: "4x350Z4", volumen: 1400, continuidad: 0.25 },
    ]);
    expect(u!.codigo).toBe("fila_vacia");
    expect(u!.motivo).toContain("está vacía");
  });

  it("la TOLERANCIA de volumen es la de la tubería, y muerde de verdad", () => {
    // Su `60'` (3.600 s) contra una columna de 3.540: un 1,7%, dentro. Su
    // `50'` (3.000 s) contra 2.880: un 4,0%, fuera. La frontera está donde dice
    // `VOLUME_TOLERANCE` y no en un número nuevo.
    const esqueleto = {
      volumes: [2880, 3540],
      rows: [{ targetContinuity: 1, cells: [casilla(1, 2880), casilla(1, 3540)] }],
      avisos: [],
    };
    const [dentro, fuera] = ubicarPeldanos(
      esqueleto,
      [
        { id: 1350, texto: "60’ PZ4", volumen: 3600, continuidad: 1 },
        { id: 1300, texto: "50’ PZ4", volumen: 3000, continuidad: 1 },
      ],
      "s",
    );
    expect(dentro!.casilla).toEqual({ fila: 1, col: 2 });
    expect(fuera!.casilla).toBeNull();
    expect(fuera!.codigo).toBe("volumen_fuera");
  });

  it("sin disputa cuando cada uno va a su casilla — la condición puede ser falsa", () => {
    const esqueleto = {
      volumes: [2880, 3540],
      rows: [{ targetContinuity: 1, cells: [casilla(1, 2880), casilla(1, 3540)] }],
      avisos: [],
    };
    const ubicados = ubicarPeldanos(
      esqueleto,
      [
        { id: 1262, texto: "6x8’ PZ4", volumen: 2880, continuidad: 1 },
        { id: 1350, texto: "60’ PZ4", volumen: 3600, continuidad: 1 },
      ],
      "s",
    );
    expect(ubicados.every((u) => u.disputaCon.length === 0)).toBe(true);
    expect(ubicados[0]!.casilla).toEqual({ fila: 1, col: 1 });
    expect(ubicados[1]!.casilla).toEqual({ fila: 1, col: 2 });
  });

  it("elige la casilla MÁS cercana en volumen cuando hay varias válidas", () => {
    const esqueleto = {
      volumes: [1750, 1800],
      rows: [{ targetContinuity: 0.25, cells: [casilla(4, 437, 1750), casilla(4, 450, 1800)] }],
      avisos: [],
    };
    const [u] = ubicarPeldanos(esqueleto, [
      { id: 3567, texto: "su pirámide", volumen: 1800, continuidad: 0.25 },
    ]);
    expect(u!.casilla).toEqual({ fila: 1, col: 2 });
  });

  it("una rejilla sin filas no localiza nada, y lo dice sin reventar", () => {
    const [u] = ubicarPeldanos({ volumes: [1400], rows: [], avisos: [] }, [
      { id: 1, texto: "7x200Z4", volumen: 1400, continuidad: 1 / 7 },
    ]);
    expect(u!.casilla).toBeNull();
    expect(u!.codigo).toBe("sin_fila");
    expect(u!.motivo).toContain("sin filas");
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
