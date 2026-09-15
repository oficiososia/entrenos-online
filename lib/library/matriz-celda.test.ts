import { describe, expect, it } from "vitest";

import {
  COLUMNAS_POR_DEFECTO,
  anclasDeContinuidad,
  casillasFueraDelVocabulario,
  celdaEnPuerto,
  construirMatrizCelda,
  estructuraDePeldano,
  granoDePieza,
  bloquesDeEntreno,
  medirPeldanos,
  procedenciaDeCelda,
  recuperacionEntreBloques,
  ubicarPeldanos,
  ubicarSemilla,
  unidadDeCelda,
  vocabularioDeCelda,
  zonasAjenas,
  type PeldanoDeCelda,
} from "@/lib/library/matriz-celda";
// Del módulo puro directamente: `matriz-celda` reexporta el censo y la voz por
// compatibilidad, pero el titular ya nació en `procedencia-de-celda` y es de
// donde lo importa la pantalla que lo usa.
import { tituloDeLosPeldanos } from "@/lib/library/procedencia-de-celda";
import { casillaAEstructura } from "@/lib/library/casilla-a-estructura";
import { continuousCapFor } from "@/lib/ai/rung-generator";
import {
  AVISO_SUELO_FILAS,
  AVISO_TECHO_NIVEL,
  VOLUME_TOLERANCE,
  buildCellMatrixSkeleton,
  continuityTargetsFromAnchors,
  esCompuesta,
  notacionDeCasilla,
  notacionDeDescanso,
  sameContinuity,
  type CellMatrixSkeleton,
  type RasgosDeFila,
} from "@/lib/workouts/cell-matrix";
import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure } from "@/lib/workouts/structure";


/**
 * LOS RASGOS de una fila (o de un peldaño) escrita a mano en un test: sin
 * descanso, uniforme y de un solo bloque, que es exactamente lo que el eje
 * significaba antes de la revisión de doctrina del 2026-08-19. Escribirlos en
 * cada literal sería ruido en veinte sitios y taparía lo que cada test mira de
 * verdad.
 *
 * `bloques: 1` entró el 2026-08-27 con el cuarto rasgo. Va aquí y no como valor
 * por defecto del tipo a propósito: el campo es OBLIGATORIO en `RasgosDeFila`
 * para que cada sitio que construye unos rasgos tenga que decir cuántos bloques
 * son en vez de heredar un uno silencioso.
 */
const rasgosDeFila = (continuidad: number, extra: Partial<RasgosDeFila> = {}): RasgosDeFila => ({
  continuidad,
  descansoRelativo: 0,
  descansoCompleto: true,
  reparto: "uniforme",
  bloques: 1,
  ...extra,
});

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
  return { id, texto, source: "coach_imported", structure: null };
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
      source: "coach_imported",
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
    expect(estructuraDePeldano({ id: 1, texto: "  ", source: "coach_imported", structure: null }, "natacion")).toBeNull();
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
      // El volumen de una casilla es la suma de sus partes: una (`7x200`) o dos
      // (`4x50 + 4x25`). Antes se comprobaba `reps × piece` a secas, que dejó de
      // ser la definición al entrar las series de dos tamaños.
      const suma = c!.reps * c!.piece + (c!.segunda ? c!.segunda.reps * c!.segunda.piece : 0);
      expect(suma).toBe(c!.volume);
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

  it("su PIRÁMIDE se localiza en la COLUMNA 3 y en una casilla COMPUESTA", () => {
    // `2x200 + 2x300 + 2x400` son 1.800 m y la columna base son 1.400: este
    // peldaño suyo no puede vivir en la base, y con la localización vieja —que
    // solo miraba `cells[0]`— era invisible en su propia rejilla.
    //
    // ── QUÉ CAMBIÓ EL 2026-08-19 ─────────────────────────────────────
    // Aquí la casilla era `6x300`: una serie PLANA representando su pirámide,
    // porque su trozo efectivo (322 m) se parece al de seis de 300. Es el
    // defecto B que él señaló —«una forma compuesta no es un tamaño de trozo:
    // es otra forma»— y afectaba a 639 de sus peldaños con casilla. Ahora la
    // fila lleva el REPARTO como tercer rasgo y le toca una de dos tamaños.
    if (!matriz.medible) throw new Error("debería ser medible");
    const piramide = matriz.peldanosUbicados.find((u) => u.id === 3567)!;
    expect(piramide.volumen).toBe(1800);
    expect(piramide.casilla).not.toBeNull();
    expect(piramide.casilla!.col).toBe(3);
    const c = matriz.esqueleto.rows[piramide.casilla!.fila - 1]!.cells[2]!;
    expect(c.segunda).toBeDefined();
    expect(notacionDeCasilla(c, "Z4", "m")).toBe("3x400Z4 + 3x200Z4");
    // Y la fila que la contiene está declarada COMPUESTA, no uniforme.
    expect(matriz.esqueleto.rows[piramide.casilla!.fila - 1]!.rasgos.reparto).toBe("compuesta");

    // Su serie simple sigue en la base y en una casilla UNIFORME: los dos
    // repartos conviven y cada uno va donde le toca.
    expect(matriz.peldanosUbicados.find((u) => u.id === 3575)!.casilla).toEqual({ fila: 3, col: 1 });
    expect(matriz.esqueleto.rows[2]!.cells[0]!.segunda).toBeUndefined();
    // Su `9x100 + 18x50` también entra ahora —tenía `volumen_fuera` porque su
    // fila compuesta no existía—, así que los TRES están en la rejilla.
    expect(matriz.peldanosUbicados.find((u) => u.id === 3578)!.casilla).toEqual({ fila: 1, col: 3 });
    expect(matriz.contencion.conCasilla).toBe(3);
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
  it("su `9x100 + 18x50` ya SÍ está en la rejilla, y con su forma exacta", () => {
    // ── LA HISTORIA DE ESTE TEST, que es la del eje entero ────────────────
    // 2026-08-14: `9x100 + 18x50` son 27 trozos → continuidad 0,042, por debajo
    //   de la fila más fraccionada de la rejilla por defecto (1/12 ≈ 0,083). La
    //   matriz no lo contenía y este test compro baba que al menos SE DECÍA.
    // 2026-08-16: el eje se ancló en sus peldaños y la fila 0,042 apareció…
    //   pero se llenaba con la forma UNIFORME más cercana, no con la suya.
    // 2026-08-19: el REPARTO entra en la fila, la fila 0,042 es COMPUESTA y
    //   `mejorCompuesta` reconstruye su forma literal.
    // El aviso sigue existiendo —lo ejercita `ubicarSemilla` con una rejilla
    // escrita a mano más abajo—; lo que ya no hay es un entreno suyo fuera de
    // su propio mapa.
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
    expect(m.semillaEnLaMatriz).not.toBeNull();
    const { fila, col } = m.semillaEnLaMatriz!;
    const casilla = m.esqueleto.rows[fila - 1]!.cells[col - 1]!;
    expect(notacionDeCasilla(casilla, "Z4", "m")).toBe("9x100Z4 + 18x50Z4");
    expect(m.avisos.some((a) => a.includes("no lo contiene"))).toBe(false);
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
    const p = [{ id: 9, texto: "esto no es notación de nada", source: "coach_imported", structure: null }];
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
    // Y cada uno se puede UBICAR en la columna base, que es donde está su
    // volumen. Se le pasan los rasgos MEDIDOS —no unos escritos a mano— porque
    // desde el 2026-08-19 la fila es densidad: pasar `reparto: "uniforme"` a un
    // peldaño que mezcla dos tamaños sería preguntar por otro entreno.
    for (const m of medirPeldanos(CELDA_CARRERA_Z3, "carrera", "Z3")) {
      expect(ubicarSemilla(matriz.esqueleto, m.rasgos)).not.toBeNull();
    }
    // SEIS de sus diez mezclan dos tamaños (`18x700 +400`, `8x1500 +1000`…):
    // si el reparto no estuviera en el eje, este bucle pasaría con una rejilla
    // que los representa a todos con series planas.
    expect(
      medirPeldanos(CELDA_CARRERA_Z3, "carrera", "Z3").filter((m) => m.rasgos.reparto === "compuesta")
        .length,
    ).toBe(6);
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
      // LAS DOS piezas, no solo la primera. Con el reparto en el eje hay
      // casillas compuestas cuya pieza larga SÍ es suya y la corta no
      // (`1x8000 + 1x7700`): mirar solo `piece` daba por suya una casilla que
      // trae una distancia que él no escribe.
      const piezas = casilla!.segunda ? [casilla!.piece, casilla!.segunda.piece] : [casilla!.piece];
      expect(piezas.some((x) => !matriz.vocabulario.includes(x))).toBe(true);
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
          targetContinuity: 0.25, rasgos: rasgosDeFila(0.25),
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
          targetContinuity: 0.25, rasgos: rasgosDeFila(0.25),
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
  { id: 1262, texto: "6x8’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 1 },
  { id: 1270, texto: "4x12’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 2 },
  { id: 1280, texto: "3x17’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 3 },
  { id: 1290, texto: "2x25’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 4 },
  { id: 1300, texto: "50’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 5 },
  { id: 1310, texto: "6x10’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 6 },
  { id: 1320, texto: "4x15’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 7 },
  { id: 1330, texto: "3x20’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 8 },
  { id: 1340, texto: "2x30’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 9 },
  { id: 1350, texto: "60’ PZ4, subiendo puerto", source: "coach_imported", structure: null, indice: 10 },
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
      peldanos: [...CELDA_BICI_PUERTO, { id: 9999, texto: "1x120’ PZ4", source: "coach_imported", structure: null, indice: 11 }],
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
 * los diez son 600 m o 400 y el primero 750, y **el primero es la semilla** —
 * el peldaño del que la pantalla hace nacer la rejilla.
 *
 * Era la peor celda medida del catálogo: uno de diez entrenos suyos tenía
 * casilla. Los dos motivos, los dos arreglados el 2026-08-18:
 *   · el eje de volumen SOLO CRECÍA (`v > base + base*tolerance`), así que las
 *     dosis por debajo de la semilla no tenían columna — nueve entrenos;
 *   · las casillas solo sabían ser N repeticiones iguales, y esta escalera suya
 *     es entera de series mixtas.
 */
const CELDA_NADO_Z6: PeldanoDeCelda[] = [
  { id: 51, texto: "3x(5x50Z6 C/1’30) R=100Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 56, texto: "3x100Z6 C/2’15  + 12x25Z6 C/45\"", source: "coach_imported", structure: null, indice: 2 },
  { id: 61, texto: "3x100Z6 C/2’15 r=100Z1 + 6x50Z6 C/1’30", source: "coach_imported", structure: null, indice: 3 },
  { id: 66, texto: "2x100Z6 C/2’15 + 4x50Z6 C/1’30 + 8x25 Z6 C/45\")200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 71, texto: "2x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))100Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 76, texto: "3x(100Z6 C/2’15 + 4x25Z6 C/45\")R=100Z1", source: "coach_imported", structure: null, indice: 6 },
  { id: 81, texto: "3x(100Z6 C/2’15 + 2x50 Z6 C/1’30)R=200Z1", source: "coach_imported", structure: null, indice: 7 },
  { id: 86, texto: "3x(100Z6 C/2’15 + 4x25 C/45\") R=200Z1", source: "coach_imported", structure: null, indice: 8 },
  { id: 91, texto: "2x(2x100Z6 C/2’15 r=100Z1 + 2x50Z6 C/1’30)R=100Z1", source: "coach_imported", structure: null, indice: 9 },
  { id: 96, texto: "3x(2x100Z6 C/2’15)R=100Z1", source: "coach_imported", structure: null, indice: 10 },
];

describe("natación·Z6·N2 (block 106) — la peor celda del catálogo, ahora entera", () => {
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

  it("EL EJE DE VOLUMEN BAJA: hay columnas por debajo de la dosis de partida", () => {
    // Su semilla son 750 m y nueve de sus diez entrenos miden 600 o 400. Con el
    // eje creciendo solo hacia arriba ninguno tenía columna: no era doctrina,
    // era un `filter` de una línea.
    if (!matriz.medible) throw new Error("debería ser medible");
    const base = matriz.pasos.find((p) => p.esBase)!;
    expect(base.volume).toBe(750);
    expect(matriz.esqueleto.volumes.some((v) => v < base.volume)).toBe(true);
    // Y las columnas siguen ordenadas de menos a más, sin duplicar la base.
    expect(matriz.esqueleto.volumes).toEqual([...matriz.esqueleto.volumes].sort((a, b) => a - b));
    expect(matriz.pasos.filter((p) => p.esBase)).toHaveLength(1);
  });

  it("la columna MÁS A LA IZQUIERDA no finge un escalón", () => {
    // Contra nada no se mide un porcentaje: la pantalla no pinta ninguno ahí, y
    // ninguna columna sale con un incremento negativo.
    if (!matriz.medible) throw new Error("debería ser medible");
    const primera = matriz.pasos[0]!;
    expect(primera.esBase).toBeFalsy();
    expect(primera.nominal).toBe(0);
    expect(primera.real).toBe(0);
    for (const p of matriz.pasos) expect(p.real).toBeGreaterThanOrEqual(0);
  });

  it("SUS DIEZ ENTRENOS tienen casilla — antes tenía uno", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.medibles).toBe(10);
    expect(matriz.contencion.conCasilla).toBe(10);
    expect(matriz.contencion.sinCasilla).toEqual([]);
    expect(matriz.contencion.sinFila).toEqual([]);
    // Ninguno se queda con un `null` mudo si algún día vuelve a fallar.
    for (const u of matriz.peldanosUbicados) {
      if (u.casilla !== null) {
        expect(u.codigo).toBeNull();
        expect(u.motivo).toBeNull();
        continue;
      }
      expect(u.codigo).not.toBeNull();
      expect(u.motivo!.length).toBeGreaterThan(40);
      expect(u.motivo).toContain(`workout ${u.id}`);
    }
  });

  it("el peldaño del que nace la rejilla cae en la columna BASE, no en la primera", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const colBase = matriz.pasos.findIndex((p) => p.esBase);
    expect(colBase).toBeGreaterThan(0); // hay columnas a su izquierda
    expect(ubicado(51).casilla).toEqual({ fila: 1, col: colBase + 1 });
    expect(matriz.semillaEnLaMatriz).toEqual({ fila: 1, col: colBase + 1 });
  });

  it("su `3x(2x100)` de continuidad 1/6 tiene fila, y su dosis de 600 tiene columna", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const u = ubicado(96);
    expect(u.continuidad).toBeCloseTo(1 / 6, 3);
    expect(u.casilla).not.toBeNull();
    expect(matriz.esqueleto.volumes[u.casilla!.col - 1]).toBe(600);
  });

  it("y su escalera de series mixtas se apoya en casillas de dos tamaños", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const compuestas = matriz.esqueleto.rows.reduce(
      (n, r) => n + r.cells.filter((c) => c?.segunda !== undefined).length,
      0,
    );
    expect(compuestas).toBeGreaterThan(0);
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
          targetContinuity: 0.125, rasgos: rasgosDeFila(0.125),
          cells: [null, null, { reps: 9, piece: 100, volume: 900, continuity: 1 / 9, volumeDeviation: 0.027 }],
        },
      ],
      avisos: [],
    };
    const [u] = ubicarPeldanos(esqueleto, [
      { id: 71, texto: "2x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))100Z1", volumen: 600, continuidad: 0.1389, suyo: true, rasgos: rasgosDeFila(0.1389) },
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
          targetContinuity: 0.125, rasgos: rasgosDeFila(0.125),
          cells: [null, null, { reps: 7, piece: 86, volume: 602, continuity: 1 / 7, volumeDeviation: 0.01 }],
        },
      ],
    };
    expect(
      ubicarPeldanos(conSuForma, [
        { id: 71, texto: "2x(2x(1x100Z6 C/2’ + 1x50Z6 C/1’15))100Z1", volumen: 600, continuidad: 0.1389, suyo: true, rasgos: rasgosDeFila(0.1389) },
      ])[0]!.casilla,
    ).toEqual({ fila: 1, col: 3 });
  });

  it("FILA VACÍA: hay fila para su forma y ninguna columna la llena", () => {
    // Este caso no lo puede producir `construirMatrizCelda` —
    // `buildCellMatrixSkeleton` tira las filas que se quedan sin ninguna
    // casilla— pero `ubicarPeldanos` acepta cualquier esqueleto, y una rama que
    // no se puede probar es una rama que nadie sabe si funciona.
    const esqueleto = { volumes: [1400, 1600], rows: [{ targetContinuity: 0.25, rasgos: rasgosDeFila(0.25), cells: [null, null] }], avisos: [] };
    const [u] = ubicarPeldanos(esqueleto, [
      { id: 1, texto: "4x350Z4", volumen: 1400, continuidad: 0.25, suyo: true, rasgos: rasgosDeFila(0.25) },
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
      rows: [{ targetContinuity: 1, rasgos: rasgosDeFila(1), cells: [casilla(1, 2880), casilla(1, 3540)] }],
      avisos: [],
    };
    const [dentro, fuera] = ubicarPeldanos(
      esqueleto,
      [
        { id: 1350, texto: "60’ PZ4", volumen: 3600, continuidad: 1, suyo: true, rasgos: rasgosDeFila(1) },
        { id: 1300, texto: "50’ PZ4", volumen: 3000, continuidad: 1, suyo: true, rasgos: rasgosDeFila(1) },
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
      rows: [{ targetContinuity: 1, rasgos: rasgosDeFila(1), cells: [casilla(1, 2880), casilla(1, 3540)] }],
      avisos: [],
    };
    const ubicados = ubicarPeldanos(
      esqueleto,
      [
        { id: 1262, texto: "6x8’ PZ4", volumen: 2880, continuidad: 1, suyo: true, rasgos: rasgosDeFila(1) },
        { id: 1350, texto: "60’ PZ4", volumen: 3600, continuidad: 1, suyo: true, rasgos: rasgosDeFila(1) },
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
      rows: [{ targetContinuity: 0.25, rasgos: rasgosDeFila(0.25), cells: [casilla(4, 437, 1750), casilla(4, 450, 1800)] }],
      avisos: [],
    };
    const [u] = ubicarPeldanos(esqueleto, [
      { id: 3567, texto: "su pirámide", volumen: 1800, continuidad: 0.25, suyo: true, rasgos: rasgosDeFila(0.25) },
    ]);
    expect(u!.casilla).toEqual({ fila: 1, col: 2 });
  });

  it("una rejilla sin filas no localiza nada, y lo dice sin reventar", () => {
    const [u] = ubicarPeldanos({ volumes: [1400], rows: [], avisos: [] }, [
      { id: 1, texto: "7x200Z4", volumen: 1400, continuidad: 1 / 7, suyo: true, rasgos: rasgosDeFila(1 / 7) },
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
      rows: [{ targetContinuity: 0.25, rasgos: rasgosDeFila(0.25), cells: [null] }],
      avisos: [],
    };
    expect(ubicarSemilla(esqueleto, rasgosDeFila(0.25))).toBeNull();
  });

  it("1-indexado, como se lee en pantalla", () => {
    const casilla = { reps: 4, piece: 250, volume: 1000, continuity: 0.25, volumeDeviation: 0 };
    const esqueleto = {
      volumes: [1000],
      rows: [
        { targetContinuity: 0.125, rasgos: rasgosDeFila(0.125), cells: [casilla] },
        { targetContinuity: 0.25, rasgos: rasgosDeFila(0.25), cells: [casilla] },
      ],
      avisos: [],
    };
    expect(ubicarSemilla(esqueleto, rasgosDeFila(0.25))).toEqual({ fila: 2, col: 1 });
  });
});

/* ========================================================================== */
/* SU CELDA DE NATACIÓN·Z7·desarrollo_generico·N2, ENTERA (2026-08-18)        */
/* ========================================================================== */

/**
 * Los DIEZ peldaños reales de `workout_blocks` 196, copiados de la base tal cual
 * (`workouts` 55…100, `variation_index` 1..10). No son inventados: es la celda
 * que él abrió y de la que dijo «dice que NO CABE en la mayoría, esto no me
 * gusta nada» — 16 de 30 casillas en blanco.
 *
 * Van con `structure: null` a propósito: comprobado contra la base el
 * 2026-08-18, el reparseo del texto da EXACTAMENTE el mismo volumen y la misma
 * continuidad que la estructura guardada en los diez. Así el fixture se lee.
 */
const CELDA_Z7_N2: PeldanoDeCelda[] = [
  { id: 55, texto: "2x(3x50 c/2’ ) R’;3’ o 200Z1", source: "coach_imported", structure: null, indice: 1 },
  { id: 60, texto: "6x50 c/2’", source: "coach_imported", structure: null, indice: 2 },
  { id: 65, texto: '2x(3x75 Z7 r’:1’45") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 3 },
  { id: 70, texto: "2x(1x75 c/5’;2x50 c/2’)R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 4 },
  { id: 75, texto: "2x(1x75 c/5’;2x50 c/2’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 80, texto: '2x(1x75 c/5’;1x75 c/2’30; 2x25/5")R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 6 },
  { id: 85, texto: '2x(1x75 c/5’;4x25/5") R’:3’ o 200Z1', source: "coach_imported", structure: null, indice: 7 },
  { id: 90, texto: "3x(1x75 c/5’;1x50 c/2’) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 8 },
  { id: 95, texto: "2x(1x75 c/5’;2x50 c/2’ ) R’:3’ o 200Z1", source: "coach_imported", structure: null, indice: 9 },
  { id: 100, texto: "4x75 Z7 c/5’", source: "coach_imported", structure: null, indice: 10 },
];

describe("construirMatrizCelda — su celda de natación·Z7·N2, la que decía «no cabe»", () => {
  const matriz = construirMatrizCelda({
    disciplina: "natacion",
    zona: "Z7",
    nivel: 2,
    semilla: CELDA_Z7_N2[0]!,
    peldanos: CELDA_Z7_N2,
  });

  function ok() {
    if (!matriz.medible) throw new Error("debería ser medible");
    return matriz;
  }

  /** La MISMA rejilla sin el relleno compuesto: es lo que él tenía delante. */
  function comoEstabaAntes() {
    const m = ok();
    return buildCellMatrixSkeleton({
      volumes: m.esqueleto.volumes,
      quantum: m.parametros.quantum.valor,
      minPiece: m.parametros.minPiece.valor,
      maxPiece: m.parametros.maxPiece.valor,
      maxReps: m.parametros.maxReps.valor,
      continuityTargets: m.esqueleto.rows.map((r) => r.targetContinuity),
      volumeTolerance: VOLUME_TOLERANCE,
    });
  }

  const huecosDe = (rows: ReadonlyArray<{ cells: ReadonlyArray<unknown | null> }>) =>
    rows.reduce((n, r) => n + r.cells.filter((c) => c === null).length, 0);

  it("los parámetros salen de sus peldaños: piscina de 25 y sus tres distancias", () => {
    const m = ok();
    expect(m.vocabulario).toEqual([25, 50, 75]);
    expect(m.parametros.quantum.valor).toBe(25);
    expect(m.parametros.minPiece.valor).toBe(25);
    // El techo lo pone la doctrina de la zona, no su pieza más larga (75).
    expect(m.parametros.maxPiece.valor).toBe(100);
  });

  it("casi la MITAD de los «no cabe» desaparecen, y los que quedan siguen en blanco", () => {
    const m = ok();
    const antes = huecosDe(comoEstabaAntes().rows);
    const ahora = huecosDe(m.esqueleto.rows);
    // No es «casi todo lleno»: es que antes la mitad estaba vacía.
    expect(antes).toBeGreaterThan(m.esqueleto.rows.length * m.esqueleto.volumes.length * 0.4);
    // 25 → 13, un 48%. Este test decía «MÁS DE LA MITAD» y pedía `antes / 2`
    // porque hasta el 2026-08-27 eran 25 → 12. Lo que cambió es el cuarto eje:
    // ocho de los diez peldaños de esta celda son `2x(…)` o `3x(…)`, así que
    // ahora tienen sus propias filas —de dos bloques y de tres— y una fila nueva
    // llega con sus propios huecos. Se afloja el número, NO la regla: lo que se
    // gana a cambio está en el test de al lado, donde su `2x(1x75;4x25)` deja de
    // pintarse como una serie de una tirada.
    expect(ahora).toBeLessThan(antes * 0.6);
    // Y lo que no cabe SIGUE sin caber: no se rellena nada por rellenar.
    expect(ahora).toBeGreaterThan(0);
  });

  it("SUS DIEZ PELDAÑOS caben ahora en la rejilla (antes, seis)", () => {
    const m = ok();
    expect(m.contencion.medibles).toBe(10);
    expect(m.contencion.conCasilla).toBe(10);
    expect(m.contencion.sinCasilla).toEqual([]);
    expect(m.semillaEnLaMatriz).not.toBeNull();
  });

  it("las compuestas cuadran el volumen de su columna dentro de la banda", () => {
    const m = ok();
    let compuestas = 0;
    m.esqueleto.rows.forEach((row) => {
      row.cells.forEach((c, j) => {
        if (!c?.segunda) return;
        compuestas += 1;
        expect(c.reps * c.piece + c.segunda.reps * c.segunda.piece).toBe(c.volume);
        const columna = m.esqueleto.volumes[j]!;
        expect(Math.abs(c.volume - columna) / columna).toBeLessThanOrEqual(VOLUME_TOLERANCE + 1e-9);
        expect(c.reps + c.segunda.reps).toBeLessThan(30);
      });
    });
    expect(compuestas).toBeGreaterThan(0);
  });

  it("la casilla que él escribe y la rejilla no sabía: 7 trozos y 300 m", () => {
    const m = ok();
    // Su `2x(1x75; 4x25)` de 350 m marca esa fila; a la dosis de partida (300 m)
    // la rejilla no tenía NADA, y ahora tiene una serie de dos tamaños suya.
    // LA FILA SUYA, no la primera que caiga en la banda. Desde el 2026-08-19
    // hay varias filas dentro de ±15% que se distinguen por reparto o por
    // descanso, así que `find(sameContinuity)` ya no identifica una fila: la de
    // este peldaño es COMPUESTA (`2x(1x75; 4x25)`), y la uniforme de al lado
    // (≈0,125) trae otra cosa.
    const fila = m.esqueleto.rows.find(
      (r) => sameContinuity(r.targetContinuity, 0.1327) && r.rasgos.reparto === "compuesta",
    )!;
    expect(fila).toBeDefined();
    const casilla = fila.cells[0]!;
    expect(casilla).not.toBeNull();
    expect(casilla.segunda).toBeDefined();
    // Y DESDE EL 2026-08-27, EN DOS BLOQUES. Este test esperaba `4x50Z7 +
    // 4x25Z7` —los mismos 300 m de una tirada—, pero el peldaño que marca esta
    // fila es `2x(1x75 c/5’;4x25/5") R’:3’ o 200Z1`: DOS bloques con una
    // recuperación entre medias. La forma no ha cambiado (siguen siendo cuatro
    // de 50 y cuatro de 25); lo que ha cambiado es que ahora se escribe como él
    // la escribe, repartida en las dos vueltas que él hace. Ver
    // `RasgosDeFila.bloques`.
    expect(fila.rasgos.bloques).toBe(2);
    expect(notacionDeCasilla(casilla, "Z7", "m")).toBe("2x(2x50Z7 + 2x25Z7)");
  });

  it("ninguna compuesta usa DOS distancias que él no escribe aquí", () => {
    const m = ok();
    const suyas = new Set(m.vocabulario);
    for (const row of m.esqueleto.rows) {
      for (const c of row.cells) {
        if (!c?.segunda) continue;
        expect([c.piece, c.segunda.piece].filter((p) => !suyas.has(p)).length).toBeLessThan(2);
      }
    }
  });

  it("los huecos que quedan se dicen una vez, con su coordenada", () => {
    const m = ok();
    const huecos = m.avisos.filter((a) => a.startsWith("hueco:"));
    expect(huecos).toHaveLength(1);
    // Las casillas RETIRADAS por repetidas no son huecos de geometría —su forma
    // sí cabía— y por eso tienen su propio aviso. Contarlas aquí haría que esta
    // frase dijera «no cuadra con repeticiones iguales» de casillas que cuadran.
    const repetidas = m.huecos.filter((h) => h.motivo.clase === "repetida").length;
    const n = huecosDe(m.esqueleto.rows) - repetidas;
    expect(huecos[0]!).toContain(`${n} ${n === 1 ? "casilla sigue" : "casillas siguen"}`);
  });

  it("ya NO retira ninguna casilla por repetida: los bloques las distinguen", () => {
    const m = ok();
    // Hasta el 2026-08-27 esta celda retiraba casillas que se pintaban EXACTAMENTE
    // igual en la misma columna, y aquí se comprobaba el mecanismo. Ya no las
    // tiene: ocho de sus diez peldaños son `2x(…)` o `3x(…)`, y desde que la
    // casilla lleva su recuento de bloques un `2x(3x50Z7)` y un `6x50Z7` dejan de
    // escribirse igual. El mecanismo sigue vivo y se comprueba en la celda de
    // al lado (`natación·Z6·mantenimiento·N2`), donde los cinco peldaños van de
    // una tirada y las repeticiones sí vuelven a chocar.
    expect(m.huecos.filter((h) => h.motivo.clase === "repetida")).toEqual([]);
    expect(m.avisos.some((a) => /se retiran? por repetidas?/.test(a))).toBe(false);
  });
});

/**
 * Los CINCO peldaños reales de `workout_blocks` 136 (natación·Z6·mantenimiento·
 * N2, `workouts` 3669…3673). Todos van de una tirada —ni un `2x(…)`—, y por eso
 * son la celda donde el colapso de casillas repetidas se sigue viendo después
 * del cuarto eje: medido el 2026-08-27, retira siete.
 */
const CELDA_Z6_N2: PeldanoDeCelda[] = [
  { id: 3669, texto: `6x25Z6 C/45"`, source: "coach_imported", structure: null, indice: 1 },
  { id: 3670, texto: `3x50Z6 C/1’30`, source: "coach_imported", structure: null, indice: 2 },
  { id: 3671, texto: `2x75Z6 C/2’`, source: "coach_imported", structure: null, indice: 3 },
  { id: 3672, texto: `1x100Z6 C/2’15 + 2x25Z6 C/45"`, source: "coach_imported", structure: null, indice: 4 },
  { id: 3673, texto: `1x100Z6 C/2’15 + 1x50Z6 C/1’30`, source: "coach_imported", structure: null, indice: 5 },
];

describe("colapsarCasillasRepetidas — su celda de natación·Z6·mantenimiento·N2", () => {
  const matriz = construirMatrizCelda({
    disciplina: "natacion",
    zona: "Z6",
    nivel: 2,
    semilla: CELDA_Z6_N2[0]!,
    peldanos: CELDA_Z6_N2,
  });

  it("una casilla retirada por repetida lo dice, y dice dónde está la que se queda", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const repetidas = matriz.huecos.filter((h) => h.motivo.clase === "repetida");
    expect(repetidas.length).toBeGreaterThan(0);
    for (const h of repetidas) {
      // No es un tope suyo: la forma cabía. Y se dice qué había y dónde está.
      expect(h.esTope).toBe(false);
      expect(h.motivo.mismaQue).toBeDefined();
      expect(h.texto).toContain(`ya está en la fila ${h.motivo.mismaQue!.fila}`);
      const guardiana = matriz.esqueleto.rows[h.motivo.mismaQue!.fila - 1]!.cells[h.col - 1];
      expect(guardiana).not.toBeNull();
    }
    // Singular y plural: con UNA casilla retirada el aviso dice «se retira por
    // repetida». Fijar solo el plural hacía que este test pasara por el texto
    // y no por el mecanismo.
    expect(matriz.avisos.some((a) => /se retiran? por repetidas?/.test(a))).toBe(true);
  });

  it("una casilla con un entreno suyo dentro NO se retira nunca", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const suyas = new Set(
      matriz.peldanosUbicados
        .filter((u) => u.casilla !== null)
        .map((u) => `${u.casilla!.fila}:${u.casilla!.col}`),
    );
    for (const h of matriz.huecos.filter((x) => x.motivo.clase === "repetida")) {
      expect(suyas.has(`${h.fila}:${h.col}`)).toBe(false);
    }
  });
});

describe("casillasFueraDelVocabulario mira las DOS piezas", () => {
  const compuesta = {
    reps: 3,
    piece: 100,
    volume: 400,
    continuity: 0.25,
    volumeDeviation: 0,
    segunda: { reps: 2, piece: 50 },
  };
  const esqueleto = {
    volumes: [400],
    rows: [{ targetContinuity: 0.25, rasgos: rasgosDeFila(0.25), cells: [compuesta] }],
    avisos: [],
  };

  it("marca la casilla cuando la SEGUNDA pieza no es suya", () => {
    // Escribe 100 pero no 50: sin mirar la segunda parte, esta casilla pasaba
    // por limpia y le proponía media serie con una distancia que no usa.
    expect(casillasFueraDelVocabulario(esqueleto, [100])).toEqual([{ fila: 1, col: 1 }]);
  });

  it("no la marca cuando las dos son suyas", () => {
    expect(casillasFueraDelVocabulario(esqueleto, [50, 100])).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* LAS CELDAS QUE NO SE DEJAN MEDIR — el rescate, y lo que hay que DECIR       */
/* -------------------------------------------------------------------------- */

/**
 * Los dos motivos por los que una celda suya se quedaba sin rejilla, medidos
 * sobre el catálogo entero el 2026-08-18 (`scripts/eval/_celdas-mudas*.ts`):
 *
 *   1. ESTRUCTURA GUARDADA CADUCADA — sus `N’ puerto progresivos PZ3 a PZ6` de
 *      ciclismo·Z6·desarrollo_habilidad tienen guardada una rampa SIN duración,
 *      escrita por un parser más antiguo. El de hoy lee sus `8’` y sus `20’`
 *      sin despeinarse. Se arregla: la lectura cae al texto.
 *   2. LA ZONA ESCRITA NO ES LA DE LA CELDA — la familia `(95%RZ6)` de
 *      natación·Z5 (bloques 69 a 72): «a 95% del ritmo de Z6» deja las series
 *      etiquetadas Z6 dentro de una celda de Z5. Eso NO se arregla aquí (o la
 *      etiqueta está mal, o la celda es otra, y lo decide él): se DICE.
 */
describe("celdas que no se dejan medir", () => {
  /** `workouts` 759 — la rampa que hay GUARDADA: sin `duration_s`, ilegible. */
  const RAMPA_CADUCADA = {
    // `version` no es decorativo: sin él `isValidStructure` rechaza el fixture y
    // la lectura se cae al texto por el camino de siempre, con lo que el test
    // pasaría sin probar el rescate. Costó dos fallos rojos descubrirlo.
    version: 1 as const,
    steps: [
      {
        type: "ramp" as const,
        ramp_from: { zone: "Z3", metric: "power" as const },
        ramp_to: { zone: "Z6", metric: "power" as const },
        note: "progresivos PZ3 a PZ6",
      },
    ],
  };
  /** El texto suyo, que el parser de hoy sí sabe leer: 8 minutos. */
  const RAMPA_TEXTO = "8’ puerto progresivos PZ3 a PZ6";

  describe("cuando la estructura guardada está caducada", () => {
    it("con la zona delante, la lectura cae a SU texto", () => {
      const suyo: PeldanoDeCelda = { id: 759, texto: RAMPA_TEXTO, source: "coach_imported", structure: RAMPA_CADUCADA };

      // Sin zona no hay rescate: manda la guardada, y de la guardada no sale
      // ni un segundo. (Se mira `zoneSeconds` y no `measurable` porque ésa es
      // la vara con la que decide `mideEnZona`: una rampa sin duración puede
      // declararse «medible» y no traer volumen ninguno.)
      const aCiegas = estructuraDePeldano(suyo, "ciclismo");
      expect(aCiegas).toBe(RAMPA_CADUCADA);
      expect(measureHardness(aCiegas!, { targetZone: "Z6" }).zoneSeconds).toBe(0);

      // Con la zona, gana el texto — y son los 8' que él escribió. De esos 8',
      // a la celda Z6 le tocan 2: desde el 2026-08-24 la RAMPA se reparte
      // entre las cuatro zonas que atraviesa («solo el tramo final que llega a
      // Z6», decisión suya, ver `RAMPA_REPARTO_UNIFORME`). Lo que este test
      // vigila es el rescate —de 0 s a algo medible—, no cuánto vale la rampa.
      const conZona = estructuraDePeldano(suyo, "ciclismo", "Z6");
      const m = measureHardness(conZona!, { targetZone: "Z6" });
      expect(m.measurable).toBe(true);
      expect(Math.round(m.zoneSeconds)).toBe(120);
      expect(Math.round(m.offZoneSeconds)).toBe(360); // Z3 + Z4 + Z5
    });

    it("NO toca la guardada cuando la guardada sí mide, diga lo que diga el texto", () => {
      // La regla que protege los 16 peldaños `structure_status='manual'` que él
      // sembró a mano: la única puerta del rescate es «de nada a algo».
      const buena = parseWorkoutDescription('6x100Z4 r=15"', "natacion").structure!;
      const suyo: PeldanoDeCelda = { id: 1, texto: '9x100Z4 r=15"', source: "coach_imported", structure: buena };
      expect(estructuraDePeldano(suyo, "natacion", "Z4")).toBe(buena);
    });

    it("la celda de bici que estaba muda ya levanta rejilla", () => {
      const celda: PeldanoDeCelda[] = [
        { id: 731, texto: "4x(2’ +1’ cuesta 5-7% PZ6 r’=3’/2’)r’=5’ PZ1", source: "coach_imported", structure: null },
        { id: 759, texto: RAMPA_TEXTO, source: "coach_imported", structure: RAMPA_CADUCADA },
      ];
      const m = construirMatrizCelda({
        disciplina: "ciclismo",
        zona: "Z6",
        nivel: 2,
        semilla: celda[1]!,
        peldanos: celda,
      });
      if (!m.medible) throw new Error(`debería ser medible: ${m.motivo}`);
      // 120 y no 480 desde el reparto de rampa del 2026-08-24 (ver arriba): el
      // volumen EN ZONA de la semilla es el cuarto de la rampa que llega a Z6.
      expect(m.semilla.volumen).toBe(120);
      expect(m.semilla.unidad).toBe("s");
    });
  });

  describe("cuando la zona escrita no es la de la celda", () => {
    /** Su `(95%RZ6)` tal como está GUARDADO: las series, etiquetadas Z6. */
    const serieEnZ6 = (id: number, texto: string, reps: number, piece: number): PeldanoDeCelda => ({
      id,
      texto,
      source: "coach_imported",
      structure: {
        version: 1 as const,
        steps: [
          {
            type: "repeat" as const,
            reps,
            children: [
              { type: "interval" as const, distance_m: piece, target: { zone: "Z6" }, note: "95%R" },
              { type: "rest" as const, distance_m: 100, target: { zone: "Z1" } },
            ],
          },
        ],
      },
    });

    const CELDA_95R: PeldanoDeCelda[] = [
      serieEnZ6(443, "9x300/100Z1 (95%RZ6)", 9, 300),
      serieEnZ6(400, "12x200/100Z1 (95%RZ6)", 12, 200),
    ];

    it("lo DICE en su idioma: qué zona lleva escrita, cuál cuenta la celda y por dónde salir", () => {
      const m = construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z5",
        nivel: 8,
        semilla: CELDA_95R[0]!,
        peldanos: CELDA_95R,
      });
      if (m.medible) throw new Error("no debería ser medible: sus series llevan Z6");

      expect(m.motivo).toContain("Z6");
      expect(m.motivo).toContain("Z5");
      expect(m.motivo).toContain("9x300/100Z1 (95%RZ6)");
      // En su idioma: ni número interno de entreno, ni jerga del motor.
      expect(m.motivo).not.toContain("443");
      expect(m.motivo).not.toMatch(/peldañ|vocabulario|esqueleto|coordenada|grano|measurable/i);
      // Y no hay salida por otro entreno, porque aquí no la hay: se dice.
      expect(m.motivo).toContain("con los demás entrenos de esta celda pasa lo mismo");
    });

    it("cuando SÍ hay por dónde salir, la frase lo dice", () => {
      const conUnoLegible: PeldanoDeCelda[] = [
        ...CELDA_95R,
        { id: 475, texto: '4x50/15" + 6x300 95%RZ6 r=100Z1', source: "coach_imported", structure: null },
      ];
      const m = construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z5",
        nivel: 8,
        semilla: CELDA_95R[0]!,
        peldanos: conUnoLegible,
      });
      if (m.medible) throw new Error("no debería ser medible desde ESA semilla");
      expect(m.motivo).toContain("otro entreno de la escalera");
    });

    it("los que no se dejan medir SALEN en la rejilla en vez de desaparecer", () => {
      // El defecto que esto cierra: `medirPeldanos` los descartaba en silencio,
      // así que la línea «N de tus M entrenos… no caben» contaba M sobre los
      // MEDIDOS y los demás no aparecían por ninguna parte de la pantalla.
      const celda: PeldanoDeCelda[] = [
        { id: 475, texto: '4x50/15" + 6x300 95%RZ6 r=100Z1', source: "coach_imported", structure: null },
        ...CELDA_95R,
      ];
      const m = construirMatrizCelda({
        disciplina: "natacion",
        zona: "Z5",
        nivel: 8,
        semilla: celda[0]!,
        peldanos: celda,
      });
      if (!m.medible) throw new Error(`debería ser medible: ${m.motivo}`);

      // Los tres están en el mapa, no uno.
      expect(m.peldanosUbicados).toHaveLength(3);
      const mudos = m.peldanosUbicados.filter((u) => u.codigo === "sin_medida");
      expect(mudos.map((u) => u.id).sort((a, b) => a - b)).toEqual([400, 443]);
      for (const u of mudos) {
        expect(u.casilla).toBeNull();
        expect(u.motivo).toContain("Z6");
        expect(u.motivo).toContain(`workout ${u.id}`);
      }

      // Y en pantalla, UNA frase para los dos — no un párrafo por entreno.
      const suyos = m.avisos.filter((a) => a.includes("no salen en la tabla"));
      expect(suyos).toHaveLength(1);
      expect(suyos[0]!).toContain("2 de tus 3 entrenos");
      expect(suyos[0]!).toContain("Z6");
      expect(suyos[0]!).toContain("Z5");
    });
  });

  it("`zonasAjenas` no cuenta los descansos: un Z1 de recuperación no es otra zona", () => {
    const st = parseWorkoutDescription('6x200Z5 r=100Z1', "natacion").structure!;
    expect(zonasAjenas(st, "Z5")).toEqual([]);
    // La condición puede ser falsa: con otra zona de celda, la suya sí sale.
    expect(zonasAjenas(st, "Z4")).toEqual(["Z5"]);
  });
});

/* ========================================================================== */
/* LOS HUECOS SON HUECOS, NO ERRORES (2026-08-18)                             */
/* ========================================================================== */

/**
 * Su celda de natación·Z6 del BLOQUE 105, la que él tenía abierta cuando dijo
 * que las casillas vacías «suenan a fallo del sistema». La rejilla deja dos
 * huecos en la fila de trozos de ≈100 m, y hasta hoy los dos decían «no cabe»
 * sin más. Los peldaños son los diez reales de esa celda.
 */
const CELDA_105_Z6: PeldanoDeCelda[] = [
  { id: 1051, texto: "15x50Z6 C/1'30", source: "coach_imported", structure: null, indice: 1 },
  { id: 1052, texto: "12x50Z6 C/1'30 R=100Z1", source: "coach_imported", structure: null, indice: 2 },
  { id: 1053, texto: "8x75Z6 C/2'", source: "coach_imported", structure: null, indice: 3 },
  { id: 1054, texto: "12x50Z6 C/1'30", source: "coach_imported", structure: null, indice: 4 },
  { id: 1055, texto: "8x75Z6 C/2' R=100Z1", source: "coach_imported", structure: null, indice: 5 },
  { id: 1056, texto: "6x100Z6 C/2'15", source: "coach_imported", structure: null, indice: 6 },
];

describe("los huecos de la rejilla saben decir por qué lo son", () => {
  const matriz = construirMatrizCelda({
    disciplina: "natacion",
    zona: "Z6",
    nivel: 2,
    semilla: CELDA_105_Z6[0]!,
    peldanos: CELDA_105_Z6,
  });

  function ok() {
    if (!matriz.medible) throw new Error("debería ser medible");
    return matriz;
  }

  it("hay un hueco declarado por CADA casilla en blanco, ni uno más ni uno menos", () => {
    const m = ok();
    const enBlanco: string[] = [];
    m.esqueleto.rows.forEach((row, i) => {
      row.cells.forEach((c, j) => {
        if (c === null) enBlanco.push(`${i + 1}:${j + 1}`);
      });
    });
    const declarados = m.huecos.map((h) => `${h.fila}:${h.col}`);
    expect(declarados.sort()).toEqual(enBlanco.sort());
    // Y la coordenada apunta DE VERDAD a una casilla nula: un hueco mal
    // indexado pintaría el motivo en la casilla de al lado, que es peor que no
    // pintarlo.
    for (const h of m.huecos) {
      expect(m.esqueleto.rows[h.fila - 1]!.cells[h.col - 1]).toBeNull();
    }
  });

  it("ninguno se queda mudo: todos traen texto, y sin punto final", () => {
    for (const h of ok().huecos) {
      expect(h.texto.length).toBeGreaterThan(0);
      expect(h.texto.endsWith(".")).toBe(false);
    }
  });

  it("el que choca con el largo máximo lo dice con las DOS cifras", () => {
    const m = ok();
    const conTope = m.huecos.filter((h) => h.esTope && h.motivo.clase === "pieza-larga");
    // Esta celda tiene al menos uno: la fila más continua pide trozos por
    // encima de lo que él escribe aquí.
    expect(conTope.length).toBeGreaterThan(0);
    for (const h of conTope) {
      expect(h.motivo.limite).toBe(m.parametros.maxPiece.valor);
      // La cifra del texto es la MISMA que la del motivo: si divergen, la
      // pantalla estaría enseñando un número que el motor no calculó.
      expect(h.texto).toContain(`${h.motivo.pedida} m`);
      expect(h.texto).toContain(`${h.motivo.limite} m`);
    }
  });

  it("un hueco SIN tope no cita ninguno — y `esTope` es quien lo separa", () => {
    for (const h of ok().huecos) {
      if (h.esTope) expect(h.motivo.limite).not.toBeNull();
      else expect(h.motivo.limite).toBeNull();
    }
  });

  it("el motivo se mide contra los topes REALES de la celda, no contra los de otra", () => {
    const m = ok();
    for (const h of m.huecos) {
      if (h.motivo.clase === "pieza-larga") {
        expect(h.motivo.pedida).toBeGreaterThan(m.parametros.maxPiece.valor);
      }
      if (h.motivo.clase === "pieza-corta") {
        expect(h.motivo.pedida).toBeLessThan(m.parametros.minPiece.valor);
      }
    }
  });
});

/* ========================================================================== */
/* NI MÍNIMO NI MÁXIMO DE COLUMNAS (él, dos veces)                            */
/* ========================================================================== */

/**
 * «puede haber más columnas, no hay mínimo» … «ni máximo». Lo dijo dos veces, y
 * el motor tiene que poder cumplirlo: si el tope estuviera aquí, ninguna
 * pantalla podría quitarlo.
 *
 * El único freno legítimo del eje es el TECHO DEL NIVEL —doctrina suya: «el
 * nivel fija el volumen absoluto y el techo»—, que es una razón de
 * entrenamiento y no un número redondo escrito en un validador.
 */
describe("el eje de volumen no tiene tope artificial de columnas", () => {
  function conColumnas(columnas: number) {
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 2,
      semilla: CELDA_105_Z6[0]!,
      peldanos: CELDA_105_Z6,
      columnas,
    });
    if (!m.medible) throw new Error("debería ser medible");
    return m;
  }

  it("pide 12 columnas y salen 12 (+ la base): el motor no recorta", () => {
    // Sin techo medido no hay nada que pare el eje, así que salen todas.
    expect(conColumnas(12).pasos).toHaveLength(13);
    expect(conColumnas(20).pasos).toHaveLength(21);
  });

  it("y tampoco hay mínimo: pedir cero no rompe nada ni deja la rejilla muda", () => {
    // Cero NO es «una sola columna»: el eje también BAJA a las dosis cortas que
    // él escribe, y esa columna de la izquierda existe aunque no se pida
    // ninguna a la derecha. Medido: 600 (suya) + 750 (la base). Escrito aquí
    // porque suponer que la base es la primera columna es justo el error que
    // el docblock de `ubicarSemilla` prohíbe.
    const m = conColumnas(0);
    expect(m.pasos).toHaveLength(2);
    expect(m.pasos.findIndex((p) => p.esBase)).toBe(1);
    expect(m.esqueleto.rows.length).toBeGreaterThan(0);
  });

  it("cada columna añadida sube de verdad la dosis, no repite la anterior", () => {
    const vols = conColumnas(12).pasos.map((p) => p.volume);
    for (let i = 1; i < vols.length; i++) {
      expect(vols[i]!).toBeGreaterThan(vols[i - 1]!);
    }
  });

  it("lo ÚNICO que para el eje es el techo del nivel, y lo dice", () => {
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 2,
      semilla: CELDA_105_Z6[0]!,
      peldanos: CELDA_105_Z6,
      columnas: 12,
      techoVolumen: { valor: 1000, procedencia: "la misma celda en N3 (prueba)" },
    });
    if (!m.medible) throw new Error("debería ser medible");
    // Se para muy por debajo de las 13, y no en silencio.
    expect(m.pasos.length).toBeLessThan(13);
    expect(m.pasos.at(-1)!.topeDeNivel).toBe(true);
    expect(m.avisos.some((a) => a.includes("techo de nivel:"))).toBe(true);
  });
});


/* -------------------------------------------------------------------------- */
/* LA FILA ES DENSIDAD — su escalera de descanso (revisión del 2026-08-19)      */
/* -------------------------------------------------------------------------- */

/**
 * SU CELDA REAL de carrera·Z4·desarrollo_activar·N1 (`workout_blocks` 4), y el
 * caso canónico de la revisión de doctrina del 2026-08-19.
 *
 * Los diez peldaños son EL MISMO trabajo —`10x2'Z4`, 1.200 s en zona, diez
 * trozos— y lo único que cambia es el descanso, de `r=2'` a `r=30"` en pasos de
 * 10". Con la fila como «tamaño de trozo» los diez caían en UNA casilla, y
 * `scripts/eval/_colisiones-casilla.ts` los encontraba apilados en diez celdas
 * distintas del catálogo (N1 a N8 de esta misma familia).
 *
 * Su corrección: «sigo sin entender por qué me salen dos peldaños en la misma
 * celda; con la semántica de ahora eso no tiene sentido» — y la regla que lo
 * arregla: «Es la opción 1 pero en la columna, o sea hacia abajo, porque es más
 * concentrado manteniendo volumen».
 */
const ESCALERA_DESCANSO: PeldanoDeCelda[] = [
  `10x2’Z4 r=2’Z1`,
  `10x2’Z4 r=1’50"Z1`,
  `10x2’Z4 r=1’40"Z1`,
  `10x2’Z4 r=1’30"Z1`,
  `10x2’Z4 r=1’20"Z1`,
  `10x2’Z4 r=1’10"Z1`,
  `10x2’Z4 r=1’ Z1`,
  `10x2’Z4 r=50"Z1`,
  `10x2’Z4 r=40"Z1`,
  `10x2’Z4 r=30"Z1`,
].map((texto, i) => ({ id: 100 + i, texto, source: "coach_imported", structure: null, indice: i + 1 }));

describe("carrera·Z4·activar·N1 — diez descansos, diez filas", () => {
  const matriz = construirMatrizCelda({
    disciplina: "carrera",
    zona: "Z4",
    nivel: 1,
    semilla: ESCALERA_DESCANSO[0]!,
    peldanos: ESCALERA_DESCANSO,
  });

  it("los diez miden LO MISMO salvo el descanso: 1.200 s en diez trozos", () => {
    const medidos = medirPeldanos(ESCALERA_DESCANSO, "carrera", "Z4");
    expect(medidos).toHaveLength(10);
    expect(new Set(medidos.map((m) => m.volumen))).toEqual(new Set([1200]));
    expect(new Set(medidos.map((m) => m.continuidad.toFixed(6)))).toEqual(
      new Set([(0.1).toFixed(6)]),
    );
    // Y sus descansos relativos son exactamente lo que él escribe: `r=2'` sobre
    // piezas de 2' es 1,00; `r=30"` es 0,25.
    expect(medidos[0]!.rasgos.descansoRelativo).toBeCloseTo(1, 6);
    expect(medidos[9]!.rasgos.descansoRelativo).toBeCloseTo(0.25, 6);
  });

  it("CADA UNO tiene su propia casilla: cero apilamientos donde había diez", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.contencion.conCasilla).toBe(10);
    const casillas = matriz.peldanosUbicados.map((u) => `${u.casilla?.fila}:${u.casilla?.col}`);
    expect(new Set(casillas).size).toBe(10);
    // La disputa es la métrica del defecto: antes eran diez en una.
    expect(matriz.peldanosUbicados.every((u) => u.disputaCon.length === 0)).toBe(true);
  });

  it("y la rejilla escribe el descanso que él escribe, no uno inventado", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const suyas = matriz.peldanosUbicados.map(
      (u) => matriz.esqueleto.rows[u.casilla!.fila - 1]!.cells[u.casilla!.col - 1]!.descanso,
    );
    expect(suyas).toEqual([120, 110, 100, 90, 80, 70, 60, 50, 40, 30]);
  });

  it("las filas bajan hacia lo más concentrado, que es lo que él pidió", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    const suyas = matriz.peldanosUbicados.map((u) => u.casilla!.fila);
    // El de MÁS descanso está más arriba que el de menos: bajar por la columna
    // es concentrar. Si el orden se invirtiera, esto caería.
    expect(suyas[0]!).toBeLessThan(suyas[9]!);
  });

  it("el eje llega a las 10 que él pide sin rellenar nada: son todas suyas", () => {
    if (!matriz.medible) throw new Error("debería ser medible");
    expect(matriz.esqueleto.rows.length).toBeGreaterThanOrEqual(10);
    expect(matriz.avisos.some((a) => a.startsWith(AVISO_SUELO_FILAS))).toBe(false);
    // Diez de sus filas están ancladas en peldaños suyos, no en la convención.
    const ancladas = matriz.esqueleto.rows.filter((r) =>
      matriz.peldanosUbicados.some((u) => u.casilla?.fila === matriz.esqueleto.rows.indexOf(r) + 1),
    );
    expect(ancladas).toHaveLength(10);
  });

  it("con la vara vieja —solo el tamaño de trozo— los diez serían UNA fila", () => {
    // El guardarraíl del defecto. `continuityTargetsFromAnchors` es la función
    // de antes del 2026-08-19 y sigue exportada: con las mismas diez
    // continuidades devuelve una sola fila.
    const medidos = medirPeldanos(ESCALERA_DESCANSO, "carrera", "Z4");
    expect(continuityTargetsFromAnchors(medidos.map((m) => m.continuidad), [])).toHaveLength(1);
  });
});

/* -------------------------------------------------------------------------- */
/* EL REPARTO: una casilla plana no puede representar una serie compuesta       */
/* -------------------------------------------------------------------------- */

describe("ubicarPeldanos — el reparto se compara CASILLA a casilla", () => {
  /** Una fila con una casilla UNIFORME de continuidad 0,1 (10 trozos de 120). */
  const conUniforme: CellMatrixSkeleton = {
    volumes: [1200],
    rows: [
      {
        targetContinuity: 0.1,
        rasgos: rasgosDeFila(0.1),
        cells: [{ reps: 10, piece: 120, volume: 1200, continuity: 0.1, volumeDeviation: 0 }],
      },
    ],
    avisos: [],
  };

  it("un entreno COMPUESTO no se da por representado por una serie plana", () => {
    // Su `1x300 + 6x150` mide 1.200 s con un trozo efectivo de 131 s
    // (continuidad 0,109): cae en la banda del `10x120`, y hasta el 2026-08-19
    // la rejilla lo señalaba como suyo. Un pico de 300 enseñado como diez de 120.
    const [u] = ubicarPeldanos(conUniforme, [
      {
        id: 1,
        texto: "1x300 + 6x150",
        volumen: 1200,
        continuidad: 0.109,
        suyo: true,
        rasgos: rasgosDeFila(0.109, { reparto: "compuesta" }),
      },
    ]);
    expect(u!.casilla).toBeNull();
    expect(u!.codigo).toBe("otra_forma");
    expect(u!.motivo).toContain("DOS tamaños");
  });

  it("y la condición puede ser falsa: uno uniforme en esa misma casilla SÍ entra", () => {
    const [u] = ubicarPeldanos(conUniforme, [
      { id: 2, texto: "10x2'", volumen: 1200, continuidad: 0.109, suyo: true, rasgos: rasgosDeFila(0.109) },
    ]);
    expect(u!.casilla).toEqual({ fila: 1, col: 1 });
  });

  it("el DESCANSO también separa: la misma forma con otro descanso no es su casilla", () => {
    const [u] = ubicarPeldanos(conUniforme, [
      {
        id: 3,
        texto: `10x2' r=2'`,
        volumen: 1200,
        continuidad: 0.1,
        suyo: true,
        rasgos: rasgosDeFila(0.1, { descansoRelativo: 1 }),
      },
    ]);
    expect(u!.casilla).toBeNull();
    expect(u!.codigo).toBe("sin_fila");
  });
});

/* -------------------------------------------------------------------------- */
/* EL RITMO DE LA ZONA: la salida `c/` deja de esconder el descanso            */
/* -------------------------------------------------------------------------- */

/**
 * SU CELDA DE NATACIÓN·Z8·N5 (bloque 261), literal.
 *
 * Los tres peldaños llevan SOLO salida (`c/…`), que es tiempo de CICLO: no hay
 * ni un `r=` que sumar. Sin el ritmo de la zona la recuperación medida es 0 y
 * las casillas propuestas salían sin descanso ninguno — su queja.
 */
const CELDA_Z8_N5: PeldanoDeCelda[] = [
  `6x25 c/1’`,
  `3x50 c/2 Z8`,
  `3x75 c/3 Z8`,
].map((texto, i) => ({ id: 900 + i, texto, source: "coach_imported", structure: null, indice: i + 1 }));

/** Ritmo medio de Z8 para N5, derivado en vivo contra la base: 64,87 s/100 m. */
const RITMO_Z8_N5 = 64.87268518518519;

describe("natacion·Z8·N5 — el ritmo del nivel destapa el descanso de la salida", () => {
  it("SIN ritmo no hay nada que contar: recuperación 0 y descanso incompleto", () => {
    const medidos = medirPeldanos(CELDA_Z8_N5, "natacion", "Z8");
    expect(medidos).toHaveLength(3);
    // El defecto, medido: ni un descanso contado en toda la celda.
    expect(medidos.every((m) => m.rasgos.descansoRelativo === 0)).toBe(true);
    expect(medidos.every((m) => m.rasgos.descansoCompleto === false)).toBe(true);
    expect(medidos.every((m) => m.rasgos.descansoDerivado === false)).toBe(true);
  });

  it("CON ritmo los tres dan el MISMO descanso relativo: 2,70 de la pieza", () => {
    const medidos = medirPeldanos(CELDA_Z8_N5, "natacion", "Z8", RITMO_Z8_N5);
    expect(medidos).toHaveLength(3);
    // `6x25 c/1'`, `3x50 c/2'` y `3x75 c/3'` son la misma salida relativa, así
    // que su descanso relativo tiene que coincidir. Si la conversión estuviera
    // mal escalada, los tres divergirían.
    for (const m of medidos) expect(m.rasgos.descansoRelativo).toBeCloseTo(2.7, 2);
    expect(medidos.every((m) => m.rasgos.descansoCompleto === true)).toBe(true);
    expect(medidos.every((m) => m.rasgos.descansoDerivado === true)).toBe(true);
  });

  it("el ritmo NO toca ni el volumen ni la forma: solo el descanso", () => {
    // Es lo que permite encender esto sin reordenar ninguna escalera. Si el
    // ritmo moviera la continuidad, las filas cambiarían de sitio.
    const sin = medirPeldanos(CELDA_Z8_N5, "natacion", "Z8");
    const con = medirPeldanos(CELDA_Z8_N5, "natacion", "Z8", RITMO_Z8_N5);
    expect(con.map((m) => m.volumen)).toEqual(sin.map((m) => m.volumen));
    expect(con.map((m) => m.continuidad)).toEqual(sin.map((m) => m.continuidad));
    expect(con.map((m) => m.rasgos.reparto)).toEqual(sin.map((m) => m.rasgos.reparto));
  });

  it("la rejilla entera pasa de 0 casillas con descanso a todas sus filas con él", () => {
    const sinRitmo = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z8",
      nivel: 5,
      semilla: CELDA_Z8_N5[0]!,
      peldanos: CELDA_Z8_N5,
    });
    const conRitmo = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z8",
      nivel: 5,
      semilla: CELDA_Z8_N5[0]!,
      peldanos: CELDA_Z8_N5,
      ritmoZona: { valor: RITMO_Z8_N5, procedencia: "medido en vivo" },
    });
    if (!sinRitmo.medible || !conRitmo.medible) throw new Error("debería ser medible");

    const filasConDescanso = (m: typeof sinRitmo) =>
      m.medible
        ? m.esqueleto.rows.filter((f) => f.cells.some((c) => c !== null && (c.descanso ?? 0) > 0)).length
        : -1;

    // ANTES: ni una fila con descanso. DESPUÉS: todas.
    expect(filasConDescanso(sinRitmo)).toBe(0);
    expect(filasConDescanso(conRitmo)).toBe(conRitmo.esqueleto.rows.length);
    expect(conRitmo.esqueleto.rows.every((f) => f.rasgos.descansoCompleto)).toBe(true);
    expect(conRitmo.esqueleto.rows.every((f) => f.rasgos.descansoDerivado === true)).toBe(true);
  });

  it("y lo dice en la procedencia: DEDUCIDO del ritmo del NIVEL, no leído", () => {
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z8",
      nivel: 5,
      semilla: CELDA_Z8_N5[0]!,
      peldanos: CELDA_Z8_N5,
      ritmoZona: { valor: RITMO_Z8_N5, procedencia: "medido en vivo" },
    });
    if (!m.medible) throw new Error("debería ser medible");
    const p = m.parametros.filas.procedencia;
    expect(p).toContain("DEDUCIDO");
    // El número que se ha usado, dicho: sin él no se puede auditar.
    expect(p).toContain("64,9 s/100 m");
    // Y de quién es ese ritmo. Venderlo como del atleta es el defecto de la casa.
    expect(p).toContain("ritmo DEL NIVEL");
  });
});

describe("el ritmo de nado NO se cruza a bici ni a carrera", () => {
  /** Una celda de carrera escrita en METROS, que es donde la conversión picaría. */
  const CARRERA_EN_METROS: PeldanoDeCelda[] = [
    `10x400Z4 r=1’30"`,
    `8x500Z4 r=1’30"`,
  ].map((texto, i) => ({ id: 950 + i, texto, source: "coach_imported", structure: null, indice: i + 1 }));

  /** El umbral de carrera·Z4·N1, leído en vivo. Va por KILÓMETRO, no por 100 m. */
  const UMBRAL_CARRERA = 362.9179331306991;

  it("aunque le pasen un ritmo, carrera se mide EXACTAMENTE igual que sin él", () => {
    // Colar ese número como ritmo de nado convertiría los descansos de una
    // celda de carrera en metros disparatados, y lo haría EN SILENCIO: la
    // casilla enseñaría un `r≈` con pinta de dato.
    const sin = medirPeldanos(CARRERA_EN_METROS, "carrera", "Z4");
    const con = medirPeldanos(CARRERA_EN_METROS, "carrera", "Z4", UMBRAL_CARRERA);
    expect(con.map((m) => m.rasgos.descansoRelativo)).toEqual(
      sin.map((m) => m.rasgos.descansoRelativo),
    );
    expect(con.map((m) => m.rasgos.descansoCompleto)).toEqual(
      sin.map((m) => m.rasgos.descansoCompleto),
    );
    expect(con.every((m) => m.rasgos.descansoDerivado === false)).toBe(true);
  });

  it("y el candado está en la rejilla entera, no solo en `medirPeldanos`", () => {
    const con = construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z4",
      nivel: 1,
      semilla: CARRERA_EN_METROS[0]!,
      peldanos: CARRERA_EN_METROS,
      ritmoZona: { valor: UMBRAL_CARRERA, procedencia: "el de carrera, que va por km" },
    });
    if (!con.medible) throw new Error("debería ser medible");
    expect(con.esqueleto.rows.every((f) => f.rasgos.descansoDerivado !== true)).toBe(true);
  });
});

describe("un ritmo que no cierra la cuenta NO la declara cerrada", () => {
  it("una salida que no deja descanso positivo sigue incompleta", () => {
    // `c/1'30"` para 100 m a 95 s/100 m deja −5 s: imposible. Ahí no se puede
    // medir y hay que decirlo — un `r=` sería peor que el hueco.
    const imposible: PeldanoDeCelda[] = [
      { id: 970, texto: `10x100Z3 c/1’30"`, source: "coach_imported", structure: null, indice: 1 },
    ];
    const medidos = medirPeldanos(imposible, "natacion", "Z3", 95);
    expect(medidos).toHaveLength(1);
    expect(medidos[0]!.rasgos.descansoCompleto).toBe(false);
    expect(medidos[0]!.rasgos.descansoDerivado).toBe(false);
  });

  it("lo que él SÍ escribe en metros no se marca como deducido", () => {
    // `r=100Z1` está en la unidad del trabajo: la cuenta ya cerraba sin ritmo,
    // así que el ritmo no ha deducido nada y el número sigue siendo suyo.
    const suyo: PeldanoDeCelda[] = [
      { id: 980, texto: `6x100Z4 r=100Z1`, source: "coach_imported", structure: null, indice: 1 },
    ];
    const medidos = medirPeldanos(suyo, "natacion", "Z4", 95);
    expect(medidos[0]!.rasgos.descansoCompleto).toBe(true);
    expect(medidos[0]!.rasgos.descansoDerivado).toBe(false);
    expect(medidos[0]!.rasgos.descansoRelativo).toBeGreaterThan(0);
  });
});


/* ========================================================================== */
/* LA ARITMÉTICA DEL DESCANSO — su celda de natación·Z6·mantenimiento·N10      */
/* ========================================================================== */

/**
 * SU CELDA REAL, los diez peldaños tal y como están en el catálogo
 * (`workout_blocks` 144, natación·Z6·mantenimiento·N10, workouts 567…642). Es la
 * celda que él pegó el 2026-08-21 diciendo que las casillas no eran las suyas, y
 * la que midió `scripts/eval/_calidad-probe-caso.ts`.
 *
 * Su gramática es nítida y los diez la cumplen sin una excepción:
 *   · DENTRO de la serie manda el CICLO y va en TIEMPO — `C/30"`, `C/1’`, `C/1’45`;
 *   · ENTRE bloques pone una recuperación nadada, y ésa va en METROS — `R=200Z1`.
 */
const CELDA_CASO_Z6_N10: PeldanoDeCelda[] = [
  { id: 567, texto: `6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’`, source: "coach_imported", structure: null, indice: 1 },
  { id: 576, texto: `2x(6x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1`, source: "coach_imported", structure: null, indice: 2 },
  { id: 585, texto: `3x(6x50Z6 C/1’) R=200Z1`, source: "coach_imported", structure: null, indice: 3 },
  { id: 594, texto: `3x100z6 C/1’45 R=200Z1 + 6x50Z6 C/1’ R=150Z1 + 12X25Z6 C/30"`, source: "coach_imported", structure: null, indice: 4 },
  { id: 602, texto: `6x50Z6 C/1’R=200Z1 + 3x100Z6 C/1’45 R=200Z1 + 6x50Z6 C/1’`, source: "coach_imported", structure: null, indice: 5 },
  { id: 610, texto: `3x(100Z6 C/1’45 + 8x25Z6 C/30")R=200Z1`, source: "coach_imported", structure: null, indice: 6 },
  { id: 618, texto: `3x(100Z6 C/1’45 + 2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1`, source: "coach_imported", structure: null, indice: 7 },
  { id: 626, texto: `3x(100Z6 C/1’45 + 4x50Z6 C/1’)R=200Z1`, source: "coach_imported", structure: null, indice: 8 },
  { id: 634, texto: `3x(2x100Z6 C/1’45 + 2x50Z6 C/1’)R=300Z1`, source: "coach_imported", structure: null, indice: 9 },
  { id: 642, texto: `3x(3x100Z6 C/1’45)R=300Z1`, source: "coach_imported", structure: null, indice: 10 },
];

/** Ritmo medio de Z6 para N10, derivado en vivo contra la base (umbral 65 s/100 m, banda 1,12–1,20). */
const RITMO_Z6_N10 = 56.101190476190474;

/** La estructura de un peldaño suyo, ya parseada, para poder medirla a mano. */
function pasosDe(texto: string, zona = "Z6") {
  const st = estructuraDePeldano({ id: 1, texto, source: "coach_imported", structure: null }, "natacion", zona);
  if (!st) throw new Error(`no se deja parsear: ${texto}`);
  return st.steps;
}

describe("recuperacionEntreBloques — la `R=` va aparte, y la de la serie NO se toca", () => {
  it("su `3x(6x50Z6 C/1’) R=200Z1` son 600 m entre bloques, no 200", () => {
    // Los `repeat` se EXPANDEN: en `3x(… R=200Z1)` la recuperación ocurre tres
    // veces. Contarla una sola fue un error de lente medido y documentado.
    expect(
      recuperacionEntreBloques(pasosDe(`3x(6x50Z6 C/1’) R=200Z1`), {
        unidad: "m",
        ritmoSegundosPor100: RITMO_Z6_N10,
      }),
    ).toBe(600);
  });

  it("las dos `R=` de su `6x50 R=150 + 12x25 R=100 + 6x50Z5` suman 250 m", () => {
    expect(
      recuperacionEntreBloques(pasosDe(`6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1’`), {
        unidad: "m",
        ritmoSegundosPor100: RITMO_Z6_N10,
      }),
    ).toBe(250);
  });

  it("el `r=2'` de sus `10x2’Z4` de carrera NO es de bloque: va dentro de la serie", () => {
    // La prueba que protege su escalera de descanso entera. Si esto contara como
    // recuperación de bloque, los diez peldaños de carrera·Z4·activar perderían
    // su descanso de golpe y la fila —que es DENSIDAD— se quedaría sin la mitad.
    expect(
      recuperacionEntreBloques(pasosDe(`10x2’Z4 r=2’`, "Z4"), { unidad: "s" }),
    ).toBe(0);
  });

  it("un `r=` por repetición y una `R=` de bloque en el mismo entreno se separan", () => {
    // `2x(3x100Z8 r=2') R=5'Z1`: seis descansos de serie (que se quedan) y dos
    // de bloque (que salen). Es la forma compuesta que él escribe todos los días.
    expect(
      recuperacionEntreBloques(pasosDe(`2x(3x100Z8 r=2’)R=5’Z1`, "Z8"), { unidad: "s" }),
    ).toBe(600);
  });
});

describe("bloquesDeEntreno — el cuarto eje, con el MISMO criterio que la resta", () => {
  it("sus tres peldaños del caso dan 3, 2 y 1 — que es lo único que los separa", () => {
    // carrera·Z7·desarrollo_generico·N10, los tres con 720 s de trabajo y el
    // mismo `r=2’` por repetición. «Tres distintos: falta un eje.»
    expect(bloquesDeEntreno(pasosDe(`3x(4x1’Z7 r=2’)r=3’Z1`, "Z7"))).toBe(3);
    expect(bloquesDeEntreno(pasosDe(`2x(6x1’Z7 r=2’)r=3’Z1`, "Z7"))).toBe(2);
    expect(bloquesDeEntreno(pasosDe(`12x1’Z7 r=2’`, "Z7"))).toBe(1);
    // Y la fila de abajo de la misma celda, que caía en el mismo montón.
    expect(bloquesDeEntreno(pasosDe(`2x(3x2’Z7 r=4’)r=3’Z1`, "Z7"))).toBe(2);
    expect(bloquesDeEntreno(pasosDe(`6x2’Z7 r=4’`, "Z7"))).toBe(1);
  });

  it("una `R=` FINAL no separa nada: el parser emite un `rest` por repetición", () => {
    // Su `3x(6x50Z6)R=200Z1` trae TRES `R=200`, no dos. Contar recuperaciones en
    // vez de vueltas daría cuatro bloques donde él escribe tres.
    expect(bloquesDeEntreno(pasosDe(`3x(6x50Z6 C/1’) R=200Z1`))).toBe(3);
  });

  it("un `r=` de SERIE no cuenta como bloque: es el descanso de la fila", () => {
    // El candado que impide que el eje se coma la escalera de descanso de
    // carrera·Z4·activar: `10x2’Z4 r=2’` es un bloque, no diez.
    expect(bloquesDeEntreno(pasosDe(`10x2’Z4 r=2’`, "Z4"))).toBe(1);
  });

  it("sin recuperación entre las vueltas no hay dos bloques que contar", () => {
    // `3x(4x1’Z7 r=2’)` sin nada escrito entre vueltas se nada igual que
    // `12x1’Z7 r=2’`: nada las separa. No es una concesión, es la definición.
    expect(bloquesDeEntreno(pasosDe(`3x(4x1’Z7 r=2’)`, "Z7"))).toBe(1);
  });

  it("una SECUENCIA de trozos distintos es una composición, no bloques repetidos", () => {
    // `6x50 R=200 + 3x100 R=200 + 6x50` tiene tres trozos separados por
    // recuperación y aun así vale 1: el eje cuenta bloques IGUALES repetidos,
    // que es lo único que una casilla sabe escribir (`Bx(…)`). Esos tres no son
    // iguales entre sí — eso lo dice el otro rasgo discreto, el `reparto`.
    //
    // Y no es una preferencia: contando los trozos separados en vez de las
    // vueltas, los peldaños suyos SIN casilla pasan de 134 a 586 en el catálogo
    // entero (medido el 2026-08-27, `scripts/eval/_eje-bloques-medir.ts`).
    expect(
      bloquesDeEntreno(
        pasosDe(`6x50Z6 C/1’R=200Z1 + 3x100Z6 C/1’45 R=200Z1 + 6x50Z6 C/1’`),
      ),
    ).toBe(1);
  });

  it("lo de DENTRO de un bloque no se cuenta: ya tiene su eje", () => {
    // `2x(6x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1` son DOS bloques, no cuatro: las
    // dos series de dentro van pegadas y describen CÓMO ES un bloque (el
    // `reparto`), no cuántos hay.
    expect(bloquesDeEntreno(pasosDe(`2x(6x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1`))).toBe(2);
  });

  it("y el peldaño medido lleva el recuento y el tamaño de su recuperación", () => {
    // La cuenta entera de su peldaño 1, sobre el que él abrió la rejilla:
    // 1.980 s de recuperación total, 540 entre bloques (3 x 180) y 1.440 de
    // serie (12 x 120). El descanso relativo se queda en 2,00 —la resta que NO
    // se toca— y lo restado se recoge en los dos campos nuevos.
    const medido = medirPeldanos(
      [{ id: 2270, texto: `3x(4x1’Z7 r=2’)r=3’Z1`, source: "coach_imported", structure: null, indice: 1 }],
      "carrera",
      "Z7",
      null,
    )[0]!;
    expect(medido.volumen).toBe(720);
    expect(medido.rasgos.descansoRelativo).toBeCloseTo(2, 6);
    expect(medido.rasgos.bloques).toBe(3);
    // 180 s de recuperación por bloque sobre piezas de 60 s: 3,00. Y su hermano
    // de dos bloques da el MISMO número, que es lo que dice que el eje es el
    // recuento y no el tamaño — él escribe `r=3’Z1` en los dos.
    expect(medido.rasgos.entreBloquesRelativo).toBeCloseTo(3, 6);
    const hermano = medirPeldanos(
      [{ id: 2280, texto: `2x(6x1’Z7 r=2’)r=3’Z1`, source: "coach_imported", structure: null, indice: 2 }],
      "carrera",
      "Z7",
      null,
    )[0]!;
    expect(hermano.rasgos.bloques).toBe(2);
    expect(hermano.rasgos.entreBloquesRelativo).toBeCloseTo(3, 6);
  });
});

describe("la celda del caso: sus tres peldaños en TRES filas (2026-08-27)", () => {
  /**
   * Los diez peldaños reales de `workout_blocks` 244 (carrera·Z7·
   * desarrollo_generico·N10, `workouts` 2270…2368). Es la celda que él abrió y
   * de la que dijo **«tres distintos: falta un eje»**: los tres primeros caían
   * en la misma casilla y la pantalla, encima, le decía que era «el mismo
   * descanso» cuando son 1.980, 1.800 y 1.440 segundos.
   */
  const CELDA_CASO_Z7_N10: PeldanoDeCelda[] = [
    { id: 2270, texto: `3x(4x1’Z7 r=2’)r=3’Z1`, source: "coach_imported", structure: null, indice: 1 },
    { id: 2280, texto: `2x(6x1’Z7 r=2’)r=3’Z1`, source: "coach_imported", structure: null, indice: 2 },
    { id: 2290, texto: `12x1’Z7 r=2’`, source: "coach_imported", structure: null, indice: 3 },
    { id: 2300, texto: `3x(2’Z7 r=4’+ 2x1’Z7 r=2’)r=3’Z1`, source: "coach_imported", structure: null, indice: 4 },
    { id: 2312, texto: `4x(2’Z7 r=4’+ 1’Z7 r=2’)r=3’Z1`, source: "coach_imported", structure: null, indice: 5 },
    { id: 2324, texto: `3x2’Z7 r=4’ + 6x1’ Z7 r=2’`, source: "coach_imported", structure: null, indice: 6 },
    { id: 2336, texto: `3x2’Z7 r=4’ + 3x1’30" Z7 r=3’`, source: "coach_imported", structure: null, indice: 7 },
    { id: 2348, texto: `4x2’Z7 r=4’ + 4x1’ Z7 r=2’`, source: "coach_imported", structure: null, indice: 8 },
    { id: 2369, texto: `2x(3x2’Z7 r=4’)r=3’Z1`, source: "coach_imported", structure: null, indice: 9 },
    { id: 2368, texto: `6x2’Z7 r=4’`, source: "coach_imported", structure: null, indice: 10 },
  ];

  const matriz = construirMatrizCelda({
    disciplina: "carrera",
    zona: "Z7",
    nivel: 10,
    semilla: CELDA_CASO_Z7_N10[0]!,
    peldanos: CELDA_CASO_Z7_N10,
  });

  function ok() {
    if (!matriz.medible) throw new Error("debería ser medible");
    return matriz;
  }

  it("los tres caen en TRES casillas distintas, no en una", () => {
    const m = ok();
    const donde = (id: number) => {
      const u = m.peldanosUbicados.find((x) => x.id === id)!;
      expect(u.casilla).not.toBeNull();
      return `${u.casilla!.fila}:${u.casilla!.col}`;
    };
    expect(new Set([donde(2270), donde(2280), donde(2290)]).size).toBe(3);
    // Y ninguno de los tres disputa la casilla con nadie.
    for (const id of [2270, 2280, 2290]) {
      expect(m.peldanosUbicados.find((u) => u.id === id)!.disputaCon).toEqual([]);
    }
  });

  it("la fila de abajo también: `2x(3x2’)r=3’` y `6x2’` dejan de ser lo mismo", () => {
    const m = ok();
    const a = m.peldanosUbicados.find((u) => u.id === 2369)!;
    const b = m.peldanosUbicados.find((u) => u.id === 2368)!;
    expect(a.casilla).not.toBeNull();
    expect(b.casilla).not.toBeNull();
    expect(a.casilla!.fila).not.toBe(b.casilla!.fila);
  });

  it("y la casilla ENSEÑA el descanso entre bloques, en su notación", () => {
    const m = ok();
    const textos: string[] = [];
    for (const row of m.esqueleto.rows) {
      for (const c of row.cells) {
        if (!c) continue;
        textos.push(
          `${notacionDeCasilla(c, "Z7", "s")} ${notacionDeDescanso(c, row.rasgos, "s", "Z7") ?? ""}`.trim(),
        );
      }
    }
    // Su `r=3’Z1` se lee `R=3'`, no «540 s»: era la mitad de su queja — el
    // descanso entre bloques no se veía en ninguna parte de la casilla.
    expect(textos).toContain(`3x(4x1'Z7) r=2'Z1 R=3'Z1`);
    expect(textos).toContain(`2x(6x1'Z7) r=2'Z1 R=3'Z1`);
    expect(textos).toContain(`12x1'Z7 r=2'Z1`);
  });

  it("y lo que se COPIA de esa casilla es su entreno, bloque a bloque", () => {
    const m = ok();
    const u = m.peldanosUbicados.find((x) => x.id === 2270)!;
    const row = m.esqueleto.rows[u.casilla!.fila - 1]!;
    const conv = casillaAEstructura({
      casilla: row.cells[u.casilla!.col - 1]!,
      zona: "Z7",
      unidad: "s",
      rasgos: row.rasgos,
    });
    if (!conv.ok) throw new Error(conv.motivo);
    // `repeat(3){ repeat(4){ 1', r=2'Z1 }, r=3'Z1 }` — la MISMA forma que guarda
    // su workout 2270 en la base, zona de recuperacion incluida: su
    // `3x(4x1'Z7 r=2'Z1)r=3'Z1` se parsea con `target: { zone: "Z1" }` en los
    // dos `rest`. Lo que se ve y lo que se copia es un entreno, no dos parecidos.
    expect(conv.estructura.steps).toEqual([
      {
        type: "repeat",
        reps: 3,
        children: [
          {
            type: "repeat",
            reps: 4,
            children: [
              { type: "interval", duration_s: 60, target: { zone: "Z7" } },
              { type: "rest", duration_s: 120, target: { zone: "Z1" } },
            ],
          },
          { type: "rest", duration_s: 180, target: { zone: "Z1" } },
        ],
      },
    ]);
  });
});

describe("el descanso de la fila, con su celda del caso", () => {
  const medidos = () => medirPeldanos(CELDA_CASO_Z6_N10, "natacion", "Z6", RITMO_Z6_N10);

  it("su `3x(6x50Z6 C/1’)R=200Z1` da el descanso de la SALIDA, no la suma", () => {
    // El caso exacto que él pegó. La recuperación total que mide el motor son
    // 1.625 m: 1.025 de la salida `C/1’` + 600 de las tres `R=200Z1`. Con todo
    // junto salía 1,806 —y la casilla escribía `r≈45 m`, o sea `C/39"`—. Solo con
    // la salida salen 1.025/900 = 1,139, que sobre una pieza de 25 son 28 m: la
    // salida `C/30"` que él escribe literalmente en esta celda.
    const suyo = medidos().find((m) => m.id === 585)!;
    expect(suyo.volumen).toBe(900);
    expect(suyo.rasgos.descansoRelativo).toBeCloseTo(1025 / 900, 3);
    expect(suyo.rasgos.descansoCompleto).toBe(true);
    expect(suyo.rasgos.descansoDerivado).toBe(true);
    expect(suyo.rasgos.descansoComo).toBe("salida");
  });

  it("los diez pierden EXACTAMENTE su `R=` y ni un metro más", () => {
    // Peldaño a peldaño contra la medida cruda: lo que se resta es lo que
    // `recuperacionEntreBloques` dice, y nada más. Sin esta comprobación la
    // resta podría estar comiéndose descanso de la serie sin que se notara.
    for (const p of CELDA_CASO_Z6_N10) {
      const st = estructuraDePeldano(p, "natacion", "Z6")!;
      const cruda = measureHardness(st, {
        targetZone: "Z6",
        swimPaceSecondsPer100: RITMO_Z6_N10,
      });
      const bloque = recuperacionEntreBloques(st.steps, {
        unidad: cruda.unit,
        ritmoSegundosPor100: RITMO_Z6_N10,
      });
      const medido = medidos().find((m) => m.id === p.id)!;
      expect(medido.rasgos.descansoRelativo).toBeCloseTo(
        (cruda.recoverySeconds - bloque) / cruda.zoneSeconds,
        6,
      );
      // Y todos pierden algo: los diez llevan `R=`.
      expect(bloque).toBeGreaterThan(0);
    }
  });

  it("la casilla de ese peldaño escribe SU salida y SUS bloques: `3x(6x50Z6) C/1' R=200Z1`", () => {
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 10,
      semilla: CELDA_CASO_Z6_N10[0]!,
      peldanos: CELDA_CASO_Z6_N10,
      ritmoZona: { valor: RITMO_Z6_N10, procedencia: "umbral del nivel por la banda de la zona" },
    });
    if (!m.medible) throw new Error("debería ser medible");
    const textos: string[] = [];
    for (const row of m.esqueleto.rows) {
      for (const c of row.cells) {
        if (!c) continue;
        textos.push(
          `${notacionDeCasilla(c, "Z6", "m")} ${notacionDeDescanso(c, row.rasgos, "m", "Z6") ?? ""}`.trim(),
        );
      }
    }
    // Su `3x(6x50Z6 C/1’)R=200Z1`, letra por letra. La rejilla lo ha ido
    // alcanzando en tres pasos y cada uno arregló una mentira distinta:
    //   · antes decía `24x25Z6 r≈45 m` — la `R=200Z1` inflaba el descanso;
    //   · el 2026-08-22 pasó a `18x50Z6 C/1'`, sin `≈`, porque el 1’ ya no se
    //     deduce del ritmo del nivel sino que se lee de SU tabla pieza → salida
    //     de esta celda (50 → `C/1’`, cuota del 100% sobre nueve apariciones,
    //     ver `salidasSuyasDeLaCelda`);
    //   · y el 2026-08-27 recupera los TRES BLOQUES y la recuperación que va
    //     entre ellos, que era la última parte suya que la casilla no enseñaba.
    //     `18x50` y `3x(6x50) R=200` no son el mismo entreno, y hasta hoy se
    //     pintaban igual.
    expect(textos).toContain(`3x(6x50Z6) C/1' R=200Z1`);
    // Y su `2x(6x50Z6 C/1’ + 6x25Z6 C/30")R=200Z1`, con SUS DOS salidas, sus DOS
    // bloques y su `R=`.
    expect(textos).toContain(`2x(6x50Z6 + 6x25Z6) C/1' + C/30" R=200Z1`);
    // La marca importa y por eso se comprueba en negativo: nada de esta celda
    // se pinta como deducido, porque nada de esta celda lo es — salvo las
    // piezas que él no escribe aquí (el 75), que SÍ llevan su `≈`.
    expect(textos.filter((t) => t.includes("C/≈")).every((t) => t.includes("75Z6"))).toBe(true);
    // Ni una casilla de esta celda escribe el descanso en metros.
    for (const t of textos) expect(t).not.toMatch(/r[=≈≥]\d+ m/);
  });

  it("en carrera no cambia nada: el descanso sigue en la unidad del trabajo", () => {
    // El candado de disciplina. Su `10x2’Z4 r=2’` mide 1,000 de descanso
    // relativo y la casilla lo escribe `r=2'` — sin ritmo, sin salida y sin `≈`.
    const escalera: PeldanoDeCelda[] = [
      { id: 1, texto: `10x2’Z4 r=2’`, source: "coach_imported", structure: null, indice: 1 },
      { id: 2, texto: `10x2’Z4 r=30"`, source: "coach_imported", structure: null, indice: 2 },
    ];
    const medidosCarrera = medirPeldanos(escalera, "carrera", "Z4", null);
    expect(medidosCarrera[0]!.rasgos.descansoRelativo).toBeCloseTo(1, 6);
    expect(medidosCarrera[0]!.rasgos.descansoComo).toBe("trabajo");
    expect(medidosCarrera[1]!.rasgos.descansoRelativo).toBeCloseTo(0.25, 6);
    // Dos filas distintas: la escalera de descanso sigue entera.
    expect(medidosCarrera[0]!.rasgos.descansoRelativo).not.toBeCloseTo(
      medidosCarrera[1]!.rasgos.descansoRelativo,
      2,
    );
  });
});

/* ========================================================================== */
/* LA FORMA TAMBIÉN ES VOCABULARIO, Y ES DE LA CELDA (2026-08-24)             */
/*                                                                            */
/* *«Hay que ver si estos entrenos tienen sentido o no. Para mí no tiene       */
/* sentido lo de una serie de una cosa y el resto de otras para que cuadren    */
/* los metros.»* — mirando `carrera · Z7 · Progresión a máximo volumen de zona */
/* · N10`, donde la rejilla le proponía `1x500Z7 + 5x400Z7` para clavar 2.500. */
/*                                                                            */
/* Los diez peldaños de abajo son los del bloque 592, copiados del catálogo.   */
/* ========================================================================== */

/** Sus diez de carrera·Z7·progresión·N10. Ni uno mezcla dos tamaños de trozo. */
const CELDA_Z7_CARRERA: PeldanoDeCelda[] = [
  { id: 1, texto: "5x300 Z7 r=2’", source: "coach_imported", structure: null, indice: 1 },
  { id: 2, texto: "6x300 Z7 r=2’", source: "coach_imported", structure: null, indice: 2 },
  { id: 3, texto: "5x400 Z7 r=2’30", source: "coach_imported", structure: null, indice: 3 },
  { id: 4, texto: "6x400 Z7 r=2’30", source: "coach_imported", structure: null, indice: 4 },
  { id: 5, texto: "5x500 Z7 r=3’", source: "coach_imported", structure: null, indice: 5 },
  { id: 6, texto: "6x500 Z7 r=3’", source: "coach_imported", structure: null, indice: 6 },
  { id: 7, texto: "5x600 Z7 r=3’30", source: "coach_imported", structure: null, indice: 7 },
  { id: 8, texto: "6x600 Z7 r=3’30", source: "coach_imported", structure: null, indice: 8 },
  { id: 9, texto: "5x700 Z7 r=4’", source: "coach_imported", structure: null, indice: 9 },
  { id: 10, texto: "6x700 Z7 r=4’", source: "coach_imported", structure: null, indice: 10 },
];

function matrizZ7Carrera() {
  const m = construirMatrizCelda({
    disciplina: "carrera",
    zona: "Z7",
    nivel: 10,
    semilla: CELDA_Z7_CARRERA[0]!,
    peldanos: CELDA_Z7_CARRERA,
  });
  if (!m.medible) throw new Error("debería ser medible");
  return m;
}

describe("la serie de dos tamaños solo se propone donde él la escribe", () => {
  it("en su celda de carrera·Z7 no queda NI UNA casilla de dos tamaños", () => {
    const m = matrizZ7Carrera();
    const compuestas = m.esqueleto.rows.flatMap((r) =>
      r.cells.filter((c) => c !== null && esCompuesta(c)),
    );
    expect(compuestas).toEqual([]);
  });

  it("y ninguna casilla que quede escribe dos tamaños en su notación", () => {
    // La comprobación por el otro lado: no basta con que `segunda` esté vacío,
    // porque lo que él ve es el texto. Ni un `+` en toda la rejilla.
    const m = matrizZ7Carrera();
    for (const row of m.esqueleto.rows) {
      for (const c of row.cells) {
        if (c === null) continue;
        expect(notacionDeCasilla(c, "Z7", "m")).not.toContain("+");
      }
    }
  });

  it("NINGÚN hueco se queda mudo: el retirado dice qué forma era", () => {
    // Su ley, la que este arreglo no puede romper: una casilla vacía siempre
    // dice por qué. Y aquí, además, QUÉ se ha dejado de proponer — para que
    // pueda contradecirlo.
    const m = matrizZ7Carrera();
    const retirados = m.huecos.filter((h) => h.motivo.clase === "compuesta-no-tuya");
    expect(retirados.length).toBeGreaterThan(0);
    for (const h of m.huecos) {
      expect(h.texto.trim().length).toBeGreaterThan(0);
      expect(h.texto).not.toMatch(/undefined|NaN/);
    }
    for (const h of retirados) {
      expect(h.motivo.descartada).toMatch(/^\d+x\d+Z7 \+ \d+x\d+Z7$/);
      expect(h.texto).toContain("no mezclas dos tamaños");
      expect(h.texto).toContain(h.motivo.descartada!);
      // NO es un tope suyo: no choca con ningún número que él haya puesto.
      expect(h.esTope).toBe(false);
    }
  });

  it("el hueco retirado NO se cuenta como «no cuadra ni en dos tamaños»", () => {
    // En dos tamaños SÍ cuadraba: por eso hay una forma que enseñar. Servir ahí
    // el motivo de la geometría sería mentir sobre por qué está vacía.
    const m = matrizZ7Carrera();
    const geometria = m.avisos.find((a) => a.startsWith("hueco:"));
    for (const h of m.huecos.filter((x) => x.motivo.clase === "compuesta-no-tuya")) {
      const fila = m.esqueleto.rows[h.fila - 1]!;
      const coordenada = `≈${fila.targetContinuity.toFixed(2)} a ${m.esqueleto.volumes[h.col - 1]}`;
      expect(geometria ?? "").not.toContain(coordenada);
    }
  });

  it("y se dice DE DÓNDE sale la regla: de sus peldaños, no de la app", () => {
    const m = matrizZ7Carrera();
    const aviso = m.avisos.find((a) => a.includes("NO propone series de dos tamaños"));
    expect(aviso).toBeDefined();
    expect(aviso).toContain("10 peldaños de esta celda");
    expect(aviso).toContain("NINGUNO");
    // Y que NO es una norma global: donde él las escribe, se proponen.
    expect(aviso).toContain("1.144 de 3.416");
  });

  it("EN CAMBIO, donde él SÍ mezcla tamaños la rejilla las sigue proponiendo", () => {
    // La otra mitad, y la que impide que esto sea «ser estricto»: su celda de
    // natación·Z4 trae `9x100 r=15" R=100Z1 18x50 r=8"`, que son dos tamaños,
    // así que ahí la forma es suya y el relleno compuesto sigue encendido.
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z4",
      nivel: 5,
      semilla: CELDA_Z4[0]!,
      peldanos: CELDA_Z4,
    });
    if (!m.medible) throw new Error("debería ser medible");
    const compuestas = m.esqueleto.rows.flatMap((r) =>
      r.cells.filter((c) => c !== null && esCompuesta(c)),
    );
    expect(compuestas.length).toBeGreaterThan(0);
    expect(m.avisos.some((a) => a.includes("NO propone series de dos tamaños"))).toBe(false);
    expect(m.huecos.some((h) => h.motivo.clase === "compuesta-no-tuya")).toBe(false);
  });

  it("con MENOS de cinco peldaños no se apaga nada, y se dice que no se ha medido", () => {
    // Apagar la compuesta con tres peldaños uniformes sería decidir por él sin
    // datos: la misma invención con el signo cambiado.
    const m = construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z7",
      nivel: 10,
      semilla: CELDA_Z7_CARRERA[0]!,
      peldanos: CELDA_Z7_CARRERA.slice(0, 3),
    });
    if (!m.medible) throw new Error("debería ser medible");
    expect(m.avisos.some((a) => a.includes("NO propone series de dos tamaños"))).toBe(false);
    expect(m.avisos.some((a) => a.includes("sin haberlo medido"))).toBe(true);
  });
});

/* ========================================================================== */
/* LAS CUATRO COMBINACIONES: leer el descanso que cruza la unidad             */
/* ========================================================================== */

describe("el descanso en la OTRA unidad se lee, se mide y vuelve (2026-08-29)", () => {
  /** Su carrera por distancia con la recuperación en tiempo: 611 peldaños. */
  const CELDA_CARRERA_Z4_DIST: PeldanoDeCelda[] = [
    { id: 1, texto: "8x500Z4 r=1’", source: "coach_imported", structure: null, indice: 0 },
    { id: 2, texto: "4x1000Z4 r=2’", source: "coach_imported", structure: null, indice: 1 },
  ];

  it("`measureHardness` sigue diciendo la verdad: no lo suma y la densidad NO es fiable", () => {
    const st = estructuraDePeldano(CELDA_CARRERA_Z4_DIST[0]!, "carrera", "Z4")!;
    const m = measureHardness(st, { targetZone: "Z4" });
    expect(m.unit).toBe("m");
    // Ni un metro inventado: el descanso está en segundos y ahí se queda.
    expect(m.recoverySeconds).toBe(0);
    // Y se dice: sin ritmo con el que convertir, la densidad no se puede medir.
    expect(m.densityReliable).toBe(false);
  });

  it("pero `medirPeldanos` SÍ lo lee, en su unidad y partido por el volumen", () => {
    const [a, b] = medirPeldanos(CELDA_CARRERA_Z4_DIST, "carrera", "Z4");
    // El eje de la unidad del trabajo sigue en 0: ahí no hay nada que contar.
    expect(a!.rasgos.descansoRelativo).toBe(0);
    // 8 repeticiones × 60 s = 480 s sobre 4.000 m → 0,12 s por metro de pieza.
    expect(a!.rasgos.descansoOtraUnidad).toEqual({ valor: 480 / 4000, unidad: "s" });
    // Y el suyo de 1.000 m con 2’: 4 × 120 = 480 s sobre 4.000 m. El MISMO
    // ratio, que es justo lo que hace que los dos sean la misma fila.
    expect(b!.rasgos.descansoOtraUnidad).toEqual({ valor: 480 / 4000, unidad: "s" });
  });

  it("y la casilla de su propio peldaño escribe SU número, con `r=` y con Z1", () => {
    const matriz = construirMatrizCelda({
      disciplina: "carrera",
      zona: "Z4",
      nivel: 1,
      semilla: CELDA_CARRERA_Z4_DIST[0]!,
      peldanos: CELDA_CARRERA_Z4_DIST,
      columnas: 0,
    });
    expect(matriz.medible).toBe(true);
    if (!matriz.medible) return;
    const suyo = matriz.peldanosUbicados.find((u) => u.id === 1)!;
    expect(suyo.casilla).not.toBeNull();
    const fila = matriz.esqueleto.rows[suyo.casilla!.fila - 1]!;
    const cell = fila.cells[suyo.casilla!.col - 1]!;
    expect(notacionDeDescanso(cell, fila.rasgos, "m", "Z4")).toBe("r=1'Z1");
  });

  it("el relleno de 1 m de un `r= bajada` NO se lee como un metro de recuperación", () => {
    // Un parser viejo guardaba los descansos sin número como `rest` de 1 m
    // (92 apariciones, y 1 es el único valor). Leerlo sería escribir `r=1Z1`
    // sobre «la bajada», que es peor que callar.
    const peldano: PeldanoDeCelda = {
      id: 1,
      texto: "4x2’ progresivo PZ5 a PZ6 r= bajada",
      source: "coach_imported",
      structure: {
        steps: [
          {
            type: "repeat",
            reps: 4,
            children: [
              { type: "interval", duration_s: 120, target: { zone: "Z6" } },
              { type: "rest", distance_m: 1 },
            ],
          },
        ],
      },
      indice: 0,
    };
    const [m] = medirPeldanos([peldano], "ciclismo", "Z6");
    expect(m!.rasgos.descansoOtraUnidad).toBeUndefined();
  });

  it("ida y vuelta: lo que la casilla escribe vuelve a entrar por el parser", () => {
    // La condición del docblock de `notacionDeCasilla`, comprobada en las
    // CUATRO combinaciones — incluida la que su catálogo no tiene.
    const casos: Array<[string, "carrera" | "natacion", number, "m" | "s"]> = [
      ["8x200Z6 r=100Z1", "natacion", 100, "m"], // dist · dist
      ["8x500Z4 r=1'Z1", "carrera", 60, "s"], // dist · tiempo
      ["10x2'Z4 r=2'Z1", "carrera", 120, "s"], // tiempo · tiempo
      ["5x4'Z4 r=400Z1", "carrera", 400, "m"], // tiempo · dist
    ];
    for (const [texto, disciplina, valor, unidad] of casos) {
      const r = parseWorkoutDescription(texto, disciplina);
      expect(r.ok, texto).toBe(true);
      const rep = r.structure!.steps[0]!.children!.find((s) => s.type === "rest")!;
      expect(unidad === "m" ? rep.distance_m : rep.duration_s, texto).toBe(valor);
      expect(rep.target?.zone, texto).toBe("Z1");
    }
  });

  it("y las MARCAS de la app (`r≈`, `r≥`, `C/≈`) también vuelven a entrar", () => {
    // Son las que la rejilla escribe cuando el número no es literalmente suyo.
    // La marca se pierde al reparsear —la estructura solo guarda números— y eso
    // es lo correcto: quien reparsea ya no sabe de dónde salió.
    for (const texto of ["8x500Z4 r≈1'Z1", "8x500Z4 r≥1'Z1"]) {
      const r = parseWorkoutDescription(texto, "carrera");
      expect(r.ok, texto).toBe(true);
      const rep = r.structure!.steps[0]!.children!.find((s) => s.type === "rest")!;
      expect(rep.duration_s, texto).toBe(60);
    }
    const c = parseWorkoutDescription("10x75Z6 C/≈2'", "natacion");
    expect(c.ok).toBe(true);
    expect(c.structure!.steps[0]!.children![0]!.send_off_s).toBe(120);
  });

  it("lo que se COPIA lleva el descanso cruzado, en su unidad y con su marca", () => {
    const copia = casillaAEstructura({
      casilla: { reps: 8, piece: 500, volume: 4000, volumeDeviation: 0, descansoSegundos: 60 },
      zona: "Z4",
      unidad: "m",
      rasgos: { descansoCompleto: false },
    });
    expect(copia.ok).toBe(true);
    if (!copia.ok) return;
    const rest = copia.estructura.steps[0]!.children!.find((s) => s.type === "rest")!;
    expect(rest.duration_s).toBe(60);
    expect(rest.distance_m).toBeUndefined();
    expect(rest.target?.zone).toBe("Z1");
    // Y la marca es `r=`, no `r≥`: la cuenta en METROS está incompleta, pero el
    // segundo que se copia es exactamente el que él escribió.
    expect(copia.descanso?.marca).toBe("r=");
    expect(copia.descanso?.suyo).toBe(true);
  });

  it("y su espejo en metros, para la combinación que su catálogo no tiene", () => {
    const copia = casillaAEstructura({
      casilla: { reps: 5, piece: 240, volume: 1200, volumeDeviation: 0, descansoMetros: 400 },
      zona: "Z4",
      unidad: "s",
      rasgos: { descansoCompleto: false },
    });
    expect(copia.ok).toBe(true);
    if (!copia.ok) return;
    const rest = copia.estructura.steps[0]!.children!.find((s) => s.type === "rest")!;
    expect(rest.distance_m).toBe(400);
    expect(rest.duration_s).toBeUndefined();
    expect(copia.descanso?.notacion).toBe("r=400Z1");
  });
});

/* -------------------------------------------------------------------------- */
/* LA REJILLA NO LE FIRMA LO QUE NO ESCRIBIÓ                                   */
/* -------------------------------------------------------------------------- */

/**
 * El fallo, medido el 2026-08-29 sobre los 3.416 peldaños del catálogo
 * (paginado con `.range()`, contrastado con `count: exact`): la rejilla redacta
 * sus parámetros en segunda persona —«la repetición más corta que ESCRIBES en
 * esta celda», «TU repetición más larga»— y `PeldanoDeCelda` no llevaba
 * `source`, así que esa frase se escribía también sobre material de máquina.
 *
 * **150 de las 475 rejillas tienen algún peldaño que él no escribió, y 122 no
 * tienen ni uno suyo.** Natación·Z1 entera —sus 20 rejillas, sus 20 peldaños—
 * es `machine_generated`. La etiqueta llevaba puesta desde el 2026-08-13; lo
 * que faltaba era leerla.
 *
 * Los fixtures son SUS textos de natación·Z6 con la procedencia cambiada: lo
 * que se prueba es la voz, no la aritmética, y con los mismos números a los dos
 * lados la diferencia solo puede venir del `source`.
 */
describe("procedencia: la rejilla no acredita como suyo lo que no lo es", () => {
  const TEXTOS = [
    "3x(5x50Z6 C/1’30) R=100Z1",
    `3x100Z6 C/2’15  + 12x25Z6 C/45"`,
    `3x(100Z6 C/2’15 + 4x25Z6 C/45")R=100Z1`,
  ];
  const celdaCon = (source: string | null | undefined): PeldanoDeCelda[] =>
    TEXTOS.map((texto, i) => ({ id: 900 + i, texto, source, structure: null, indice: i + 1 }));

  const matrizCon = (source: string | null | undefined) => {
    const peldanos = celdaCon(source);
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 5,
      semilla: peldanos[0]!,
      peldanos,
    });
    if (!m.medible) throw new Error(`debería ser medible: ${m.motivo}`);
    return m;
  };

  it("`procedenciaDeCelda` separa lo suyo, lo de máquina y lo que no consta", () => {
    expect(procedenciaDeCelda(celdaCon("coach_imported"))).toEqual({
      total: 3,
      suyos: 3,
      propuestos: 0,
      sinDeterminar: 0,
    });
    expect(procedenciaDeCelda(celdaCon("machine_generated"))).toEqual({
      total: 3,
      suyos: 0,
      propuestos: 3,
      sinDeterminar: 0,
    });
    // `unknown` NO es «suyo»: es un origen de pleno derecho y cuenta con los
    // propuestos, igual que en la hoja del catálogo.
    expect(procedenciaDeCelda(celdaCon("unknown"))).toEqual({
      total: 3,
      suyos: 0,
      propuestos: 3,
      sinDeterminar: 3,
    });
    // Y no declararlo TAMPOCO es «suyo». Ésta es la clave del arreglo: quien no
    // pasa `source` no ha probado que el material sea de él.
    expect(procedenciaDeCelda(celdaCon(undefined)).suyos).toBe(0);
    // El vocabulario VIEJO sigue vivo en BD y se traduce para pintar.
    expect(procedenciaDeCelda(celdaCon("coach")).suyos).toBe(3);
    expect(procedenciaDeCelda(celdaCon("llm_variation")).suyos).toBe(0);
    // `coach_approved` es máquina que él dejó pasar: revisado no es escrito.
    expect(procedenciaDeCelda(celdaCon("coach_approved")).suyos).toBe(0);
  });

  it("con material SUYO la pantalla le habla de tú — la voz de siempre no se pierde", () => {
    const m = matrizCon("coach_imported");
    expect(m.procedencia).toEqual({ total: 3, suyos: 3, propuestos: 0, sinDeterminar: 0 });
    expect(m.semilla.suya).toBe(true);
    expect(m.parametros.minPiece.procedencia).toContain("que escribes en esta celda");
    expect(m.peldanosUbicados.every((u) => u.suyo)).toBe(true);
    // Y NINGÚN aviso le dice que esto lo propuso la IA, porque no es verdad.
    expect(m.avisos.some((a) => a.includes("propuso la IA"))).toBe(false);
  });

  it("con material de MÁQUINA no queda ni un «escribes» ni un «tuyo» en los parámetros", () => {
    const m = matrizCon("machine_generated");
    expect(m.procedencia).toEqual({ total: 3, suyos: 0, propuestos: 3, sinDeterminar: 0 });
    expect(m.semilla.suya).toBe(false);
    expect(m.peldanosUbicados.every((u) => u.suyo)).toBe(false);

    // LA COMPROBACIÓN DE VERDAD: ninguna procedencia de parámetro le atribuye el
    // material. Se barren TODAS, no solo la que se acaba de tocar.
    // Los CUATRO que se miden de los peldaños de esta celda. `maxReps` es
    // doctrina, `techoVolumen` lo mide la server action contra el nivel de al
    // lado, y el `escalon` cita sus 230 escalones REALES de calendario: ése sí
    // es suyo y ahí el «tuyo» es verdad. Acotar es la diferencia entre corregir
    // una atribución falsa y borrar también las verdaderas.
    for (const p of [
      m.parametros.quantum,
      m.parametros.minPiece,
      m.parametros.maxPiece,
      m.parametros.filas,
    ]) {
      expect(p.procedencia).not.toMatch(/\bescribes\b/);
      expect(p.procedencia).not.toMatch(/\btuy[oa]s?\b/);
      expect(p.procedencia).not.toMatch(/\btus\b/);
    }
    expect(m.parametros.minPiece.procedencia).toContain("que hay en esta celda");
    expect(m.parametros.minPiece.procedencia).toContain("3 propuestos por la IA");

    // Y LOS AVISOS DEL ESQUELETO TAMBIÉN. Los escribe `cell-matrix.ts`, que no
    // ve `workouts.source`: la voz se decide aquí y se le pasa hecha. Sin eso, la
    // rejilla se corregía por delante y seguía firmándole por detrás — los
    // avisos se leen en la misma pantalla, dentro del pliegue «avisos de la
    // rejilla». Se listan LAS FRASES, no un barrido: «tu mínimo son 10 filas» y
    // «tu método dice que el nivel fija el volumen» SON suyos y deben quedarse.
    const todos = m.avisos.join(" | ");
    expect(todos).not.toContain("así es como lo escribes tú");
    expect(todos).not.toContain("sale de tus peldaños");
    expect(todos).not.toContain("más formas TUYAS");
    expect(todos).not.toContain("tú no las escribes");
    expect(todos).not.toContain("tú no mezclas");
  });

  it("y lo dice, en su idioma y sin vocabulario nuevo: «propuesto por la IA»", () => {
    const m = matrizCon("machine_generated");
    const dicho = m.avisos.find((a) => a.includes("propuso la IA"));
    expect(dicho).toBeTruthy();
    // La redacción es la que ya usa la hoja del catálogo desde su decisión del
    // 2026-08-16. No se inventa una palabra para esto.
    expect(dicho!).toContain("Los 3 entrenos de esta celda no los escribiste tú");
    expect(dicho!).toContain("puedes cambiarlos");
    // Con UN solo entreno propuesto la frase concuerda en singular: la lee él.
    const uno = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 5,
      semilla: celdaCon("machine_generated")[0]!,
      peldanos: [celdaCon("machine_generated")[0]!],
    });
    if (!uno.medible) throw new Error("debería ser medible");
    const solo = uno.avisos.find((a) => a.includes("propuso la IA"))!;
    expect(solo).toContain("El único entreno de esta celda no lo escribiste tú");
    expect(solo).toContain("de él igual");
    expect(solo).toContain("puedes cambiarlo.");
  });

  it("los que NO CONSTA se cuentan con los propuestos, y se dice que no constan", () => {
    // Los 22 peldaños `unknown` del catálogo son los 22 de natación·Z4. No son
    // suyos ni de máquina, y presentarlos como suyos es el mismo fallo.
    const m = matrizCon("unknown");
    expect(m.procedencia.sinDeterminar).toBe(3);
    expect(m.procedencia.suyos).toBe(0);
    const dicho = m.avisos.find((a) => a.includes("propuso la IA"));
    expect(dicho!).toContain("no consta de dónde salieron");
  });

  it("MEZCLA: ni le firma el conjunto ni le quita lo suyo", () => {
    const peldanos: PeldanoDeCelda[] = [
      { id: 900, texto: TEXTOS[0]!, source: "coach_imported", structure: null, indice: 1 },
      { id: 901, texto: TEXTOS[1]!, source: "machine_generated", structure: null, indice: 2 },
      { id: 902, texto: TEXTOS[2]!, source: "coach_imported", structure: null, indice: 3 },
    ];
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 5,
      semilla: peldanos[0]!,
      peldanos,
    });
    if (!m.medible) throw new Error(`debería ser medible: ${m.motivo}`);
    expect(m.procedencia).toEqual({ total: 3, suyos: 2, propuestos: 1, sinDeterminar: 0 });
    // La SEMILLA sí es suya, y eso se dice aparte del conjunto: son dos
    // afirmaciones distintas y colapsarlas volvería a mentir en una de las dos.
    expect(m.semilla.suya).toBe(true);
    // Pero la frase sobre el vocabulario ya no puede ser «lo que TÚ escribes»:
    // uno de los tres peldaños que la miden no lo escribió él.
    expect(m.parametros.minPiece.procedencia).not.toMatch(/\bescribes\b/);
    expect(m.parametros.minPiece.procedencia).toContain("1 propuestos por la IA");
    const dicho = m.avisos.find((a) => a.includes("propuso la IA"));
    expect(dicho!).toContain("1 de los 3 entrenos de esta celda");
    // Y peldaño a peldaño la marca es exacta: dos suyos y uno no.
    expect(
      m.peldanosUbicados
        .filter((u) => u.suyo)
        .map((u) => u.id)
        .sort((a, b) => a - b),
    ).toEqual([900, 902]);
  });

  it("un peldaño de máquina que no se deja medir NO se describe como «Tu «…»»", () => {
    // Estas frases se leen enteras debajo de la tabla: son las que más se
    // parecen a una firma, porque llevan su texto entrecomillado detrás.
    const peldanos: PeldanoDeCelda[] = [
      { id: 900, texto: TEXTOS[0]!, source: "coach_imported", structure: null, indice: 1 },
      { id: 901, texto: TEXTOS[1]!, source: "coach_imported", structure: null, indice: 2 },
      { id: 9999, texto: "esto no es notación de nada", source: "machine_generated", structure: null, indice: 3 },
    ];
    const m = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 5,
      semilla: peldanos[0]!,
      peldanos,
    });
    if (!m.medible) throw new Error(`debería ser medible: ${m.motivo}`);
    const mudo = m.peldanosUbicados.find((u) => u.id === 9999)!;
    expect(mudo.suyo).toBe(false);
    expect(mudo.codigo).toBe("sin_medida");
    expect(mudo.motivo).toContain("propuesto por la IA");
    expect(mudo.motivo).not.toContain("Tu «");
    // La condición puede ser falsa: el MISMO texto ilegible declarado suyo sí se
    // describe con su voz. Lo que cambia es el `source`, nada más.
    const comoSuyo = construirMatrizCelda({
      disciplina: "natacion",
      zona: "Z6",
      nivel: 5,
      semilla: peldanos[0]!,
      peldanos: [...peldanos.slice(0, 2), { ...peldanos[2]!, source: "coach_imported" }],
    });
    if (!comoSuyo.medible) throw new Error("debería ser medible");
    expect(comoSuyo.peldanosUbicados.find((u) => u.id === 9999)!.motivo).toContain("Tu «");
  });

  it("y sin casilla por GEOMETRÍA tampoco: `ubicarPeldanos` respeta la procedencia", () => {
    // La otra rama, la que redacta `ubicarUnPeldano`: hay fila y hay casilla,
    // pero la casilla no es su forma. El texto acaba en «marcar esa casilla
    // como tuya sería señalar un entreno que no escribiste» — irónico cuando el
    // peldaño tampoco lo escribió él.
    const esqueleto = {
      volumes: [1200],
      rows: [
        {
          targetContinuity: 0.1,
          rasgos: rasgosDeFila(0.1),
          cells: [{ reps: 10, piece: 120, volume: 1200, continuity: 0.1, volumeDeviation: 0 }],
        },
      ],
      avisos: [],
    };
    const compuesto = {
      texto: "1x300 + 6x150",
      volumen: 1200,
      continuidad: 0.109,
      rasgos: rasgosDeFila(0.109, { reparto: "compuesta" as const }),
    };
    const [deMaquina] = ubicarPeldanos(esqueleto, [{ id: 1, suyo: false, ...compuesto }]);
    expect(deMaquina!.codigo).toBe("otra_forma");
    expect(deMaquina!.motivo).toContain("propuesto por la IA");
    expect(deMaquina!.motivo).not.toContain("tu forma");
    expect(deMaquina!.motivo).not.toContain("que no escribiste");

    const suyo = ubicarPeldanos(esqueleto, [{ id: 2, suyo: true, ...compuesto }])[0]!;
    expect(suyo.codigo).toBe("otra_forma");
    expect(suyo.motivo).toContain("Tu «");
    expect(suyo.motivo).toContain("que no escribiste");
  });
});

/* -------------------------------------------------------------------------- */
/* EL TITULAR DE LA SECCIÓN DE PELDAÑOS                                        */
/* -------------------------------------------------------------------------- */

/**
 * `tituloDeLosPeldanos` corona la sección de peldaños de
 * `/library/blocks/[blockId]`. Estaba escrito a mano y fijo —«Tus peldaños»—
 * mientras la rejilla de al lado, con el MISMO dato, ya alternaba con `voz()`.
 *
 * Lo medido el 2026-08-29 sobre los 475 bloques con material: **150 tienen
 * algún peldaño que él no escribió y 122 no tienen ni uno suyo** (los 28
 * restantes son mezcla). Es decir, ese `<h2>` acreditaba mal en 150 bloques.
 *
 * Los tres casos son tres y no dos a propósito: con mezcla ni «tuyos» ni
 * «propuestos» es cierto por separado, y colapsarlos volvería a mentir en uno
 * de los dos lados — el mismo razonamiento que ya hace `vozDeCelda`.
 */
describe("tituloDeLosPeldanos — el titular dice de quién es el material", () => {
  const de = (...sources: Array<string | null>) =>
    procedenciaDeCelda(sources.map((source) => ({ source })));

  it("todo suyo: se queda el nombre que le puso él", () => {
    expect(tituloDeLosPeldanos(de("coach_authored", "coach_dictated", "coach_imported"))).toBe(
      "Tus peldaños",
    );
    // El vocabulario viejo de BD también es suyo.
    expect(tituloDeLosPeldanos(de("coach", "voice"))).toBe("Tus peldaños");
  });

  it("nada suyo: la voz que él aprobó, no una inventada aquí", () => {
    expect(tituloDeLosPeldanos(de("machine_generated", "machine_composed"))).toBe(
      "Peldaños propuestos por la IA",
    );
    // `coach_approved` es máquina que él dejó pasar: revisado no es escrito.
    expect(tituloDeLosPeldanos(de("coach_approved"))).toBe("Peldaños propuestos por la IA");
    // Y no constar tampoco es ser suyo — ésta es la regresión de fondo.
    expect(tituloDeLosPeldanos(de(null, null))).toBe("Peldaños propuestos por la IA");
  });

  it("mezcla: dice el reparto en vez de firmarle el conjunto", () => {
    expect(tituloDeLosPeldanos(de("coach_authored", "machine_generated"))).toBe(
      "Peldaños: 1 tuyos y 1 propuestos por la IA",
    );
    expect(
      tituloDeLosPeldanos(de("coach_imported", "coach_imported", null)),
    ).toBe("Peldaños: 2 tuyos y 1 propuestos por la IA");
  });

  it("sin material no afirma nada de nadie", () => {
    expect(tituloDeLosPeldanos(de())).toBe("Peldaños");
  });
});
