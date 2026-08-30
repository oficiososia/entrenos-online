/**
 * Tests del REPARTO. Lo que se protege aquí es lo que se midió en BD:
 *
 *  · que el reparto NO devuelva la misma pieza para todos (la enfermedad);
 *  · que respete la regla de zona y la banda que él eligió por disciplina;
 *  · que la vuelta a la calma no se juzgue con la banda del calentamiento;
 *  · que sea determinista (dos pasadas, la misma propuesta).
 */

import { describe, it, expect } from "vitest";

import {
  configDelBloque,
  proponerReparto,
  resumenDelReparto,
  type BloqueDelReparto,
  type PiezaDelReparto,
} from "./reparto-calentamientos";
import { configDelPeldano } from "@/lib/library/warmup-doctrine";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

function nado(id: string, metros: number, activaciones = 0): PiezaDelReparto {
  return {
    id,
    nombre: `Calentamiento ${id}`,
    disciplineCode: "natacion",
    totalMetros: metros,
    totalSegundos: null,
    nSeries: 3,
    nActivaciones: activaciones,
  };
}

function bici(id: string, segundos: number, activaciones = 0): PiezaDelReparto {
  return {
    id,
    nombre: `Preparación ${id}`,
    disciplineCode: "ciclismo",
    totalMetros: null,
    totalSegundos: segundos,
    nSeries: 2,
    nActivaciones: activaciones,
  };
}

function bloqueNado(
  blockId: number,
  extra: Partial<BloqueDelReparto> = {},
): BloqueDelReparto {
  return {
    blockId,
    nombre: `Bloque ${blockId}`,
    disciplineCode: "natacion",
    zona: "Z4",
    nivelN: 5,
    mainAmount: 2000,
    piezaActualId: null,
    esCanonico: false,
    ...extra,
  };
}

/* -------------------------------------------------------------------------- */
/* La enfermedad: una pieza para todos                                         */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — no le da la misma pieza a todos", () => {
  it("rota entre las piezas que encajan", () => {
    // Cuatro piezas dentro de la banda de natación (1.300-2.100) y con
    // activación (el principal es Z4): las cuatro encajan igual de bien.
    const piezas = [
      nado("a", 1500, 1),
      nado("b", 1600, 1),
      nado("c", 1700, 1),
      nado("d", 1800, 1),
    ];
    const bloques = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => bloqueNado(n));

    const filas = proponerReparto({ kind: "warmup", bloques, piezas });
    const usadas = new Set(filas.map((f) => f.propuesta?.id));

    expect(usadas.size).toBe(4);
    // Y de forma pareja: 8 bloques entre 4 piezas = 2 cada una.
    for (const p of piezas) {
      expect(filas.filter((f) => f.propuesta?.id === p.id)).toHaveLength(2);
    }
  });

  it("elegir por cercanía al objetivo daría la MISMA a todos (el contraejemplo)", () => {
    // Este test documenta por qué la rotación existe: con la banda absoluta el
    // objetivo (1.600) es idéntico para todos los bloques de natación, así que
    // "la más cercana" es siempre la misma pieza. Si algún día alguien cambia
    // la rotación por un argmax, este test se cae.
    const piezas = [nado("lejana", 2000, 1), nado("clavada", 1600, 1)];
    const bloques = [1, 2, 3, 4].map((n) => bloqueNado(n, { mainAmount: 1000 * n }));

    const filas = proponerReparto({ kind: "warmup", bloques, piezas });
    expect(new Set(filas.map((f) => f.propuesta?.id)).size).toBe(2);
  });

  it("dice cuándo solo hay una que encaja, en vez de fingir que eligió", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1)],
      piezas: [nado("unica", 1600, 1)],
    });
    expect(filas[0]!.motivo).toBe("unica_que_encaja");
  });

  it("es determinista: dos pasadas dan la misma propuesta", () => {
    const piezas = [nado("a", 1500, 1), nado("b", 1600, 1), nado("c", 1700, 1)];
    const bloques = [1, 2, 3, 4, 5].map((n) => bloqueNado(n));
    const uno = proponerReparto({ kind: "warmup", bloques, piezas });
    const dos = proponerReparto({ kind: "warmup", bloques, piezas });
    expect(uno.map((f) => f.propuesta?.id)).toEqual(dos.map((f) => f.propuesta?.id));
  });
});

/* -------------------------------------------------------------------------- */
/* La doctrina que ya existía y no se ejecutaba                                */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — la regla de zona manda", () => {
  it("un principal Z4 no recibe una pieza sin activación mientras haya con ella", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z4" })],
      piezas: [nado("sin", 1600, 0), nado("con", 1600, 1)],
    });
    expect(filas[0]!.propuesta?.id).toBe("con");
  });

  it("un principal Z1 no recibe una pieza CON activación mientras haya sin ella", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z1" })],
      piezas: [nado("con", 1600, 1), nado("sin", 1600, 0)],
    });
    expect(filas[0]!.propuesta?.id).toBe("sin");
  });

  it("si ninguna encaja, propone la menos mala y lo DICE (no la esconde)", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z4" })],
      piezas: [nado("sin", 1600, 0)],
    });
    expect(filas[0]!.propuesta?.id).toBe("sin");
    expect(filas[0]!.motivo).toBe("la_menos_mala");
    expect(filas[0]!.propuesta?.avisos).toContain("sin_activacion_y_la_pide");
  });
});

describe("configDelBloque — la banda por ZONA de bici y carrera se ejecuta", () => {
  it("Z1-Z2 en bici deja la pieza corta como válida (min 0)", () => {
    const c = configDelBloque("ciclismo", "Z2", "warmup");
    expect(c.bandaAbsoluta).toEqual({ min: 0, objetivo: 450, max: 600 });
  });

  it("Z4 en carrera pide los 10-20' con priming (su recalibración del 2026-08-20)", () => {
    const c = configDelBloque("carrera", "Z4", "warmup");
    expect(c.bandaAbsoluta).toEqual({ min: 600, objetivo: 1100, max: 1200 });
  });

  it("sin zona cae al ratio de respaldo, sin banda absoluta", () => {
    expect(configDelBloque("ciclismo", null, "warmup").bandaAbsoluta).toBeUndefined();
  });

  it("natación conserva SU banda absoluta (1.300-2.100)", () => {
    expect(configDelBloque("natacion", "Z4", "warmup").bandaAbsoluta).toEqual({
      min: 1300,
      objetivo: 1600,
      max: 2100,
    });
  });

  it("una pieza de bici de 6' no se marca corta en Z2 (donde el mínimo es 0)", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [
        {
          blockId: 1,
          nombre: "Rodaje",
          disciplineCode: "ciclismo",
          zona: "Z2",
          nivelN: 5,
          mainAmount: 3600,
          piezaActualId: null,
          esCanonico: false,
        },
      ],
      piezas: [bici("corta", 360, 1)],
    });
    expect(filas[0]!.propuesta?.avisos).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Vuelta a la calma                                                           */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — la vuelta a la calma no se juzga con la banda del calentamiento", () => {
  it("una vuelta a la calma de 400 m NO sale como «se queda corta»", () => {
    const filas = proponerReparto({
      kind: "cooldown",
      bloques: [bloqueNado(1, { zona: "Z4" })],
      piezas: [{ ...nado("vc", 400), nombre: "Vuelta a la calma 400" }],
    });
    expect(filas[0]!.propuesta?.id).toBe("vc");
    expect(filas[0]!.propuesta?.avisos).toEqual([]);
  });

  it("tampoco le exige activación: eso es del calentamiento, no de lo que va detrás", () => {
    const filas = proponerReparto({
      kind: "cooldown",
      bloques: [bloqueNado(1, { zona: "Z4" })],
      piezas: [{ ...nado("vc", 400, 0), nombre: "Vuelta a la calma 400" }],
    });
    expect(filas[0]!.propuesta?.avisos).toEqual([]);
  });

  it("con la banda del calentamiento SÍ saldría corta (el contraste)", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z4" })],
      piezas: [nado("vc", 400, 1)],
    });
    expect(filas[0]!.propuesta?.avisos).toContain("demasiado_pequena");
  });
});

/* -------------------------------------------------------------------------- */
/* Las trampas de unidad y de disciplina                                       */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — no cruza unidades ni disciplinas", () => {
  it("no propone a un bloque de natación una pieza compartida medida en segundos", () => {
    const compartida: PiezaDelReparto = {
      id: "bicicarrera",
      nombre: "Vuelta a la calma bici/carrera · 10' Z1 suave",
      disciplineCode: null,
      totalMetros: null,
      totalSegundos: 600,
      nSeries: 1,
      nActivaciones: 0,
    };
    const filas = proponerReparto({
      kind: "cooldown",
      bloques: [bloqueNado(1)],
      piezas: [compartida],
    });
    expect(filas[0]!.propuesta).toBeNull();
    expect(filas[0]!.sinPropuesta).toBe("ninguna_con_tamano");
    // Pero sigue estando en el desplegable: elegirla es decisión suya.
    expect(filas[0]!.candidatas.map((c) => c.id)).toContain("bicicarrera");
  });

  it("no propone una pieza de otra disciplina", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1)],
      piezas: [bici("b", 900, 1)],
    });
    expect(filas[0]!.propuesta).toBeNull();
    expect(filas[0]!.sinPropuesta).toBe("catalogo_vacio");
    expect(filas[0]!.candidatas).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* «Este bloque es el entreno completo»                                        */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — a un entreno completo no se le cuelga nada", () => {
  it("no propone pieza aunque haya varias que encajen", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { esEntrenoCompleto: true })],
      piezas: [nado("a", 1600, 1), nado("b", 1500, 1), nado("c", 1700, 1)],
    });
    expect(filas[0]!.propuesta).toBeNull();
    expect(filas[0]!.sinPropuesta).toBe("entreno_completo");
    expect(filas[0]!.motivo).toBeNull();
  });

  it("la fila SIGUE saliendo, con sus candidatas: esconderla descuadraría el recuento", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { esEntrenoCompleto: true })],
      piezas: [nado("a", 1600, 1)],
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]!.candidatas.map((c) => c.id)).toContain("a");
  });

  it("sin la marca, el MISMO bloque sí recibe propuesta", () => {
    // El contraste es el punto: los dos bloques son idénticos salvo la marca, y
    // antes de que existiera eran literalmente la misma fila.
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1)],
      piezas: [nado("a", 1600, 1)],
    });
    expect(filas[0]!.propuesta?.id).toBe("a");
  });

  it("cuenta como «sin propuesta» en el resumen, no como un cambio", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { esEntrenoCompleto: true }), bloqueNado(2)],
      piezas: [nado("a", 1600, 1)],
    });
    const r = resumenDelReparto(filas);
    expect(r.sinPropuesta).toBe(1);
    expect(r.cambian).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* El número que se le enseña antes de escribir                                */
/* -------------------------------------------------------------------------- */

describe("resumenDelReparto — el número que se dice antes de guardar", () => {
  it("no cuenta como cambio el bloque que YA tiene esa pieza", () => {
    const piezas = [nado("a", 1600, 1)];
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { piezaActualId: "a" }), bloqueNado(2)],
      piezas,
    });
    const r = resumenDelReparto(filas);
    expect(r.cambian).toBe(1);
    expect(r.yaLaTienen).toBe(1);
  });

  it("cuenta aparte los canónicos y los que llevan aviso", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { esCanonico: true }), bloqueNado(2)],
      piezas: [nado("sin", 1600, 0)],
    });
    const r = resumenDelReparto(filas);
    expect(r.cambian).toBe(2);
    expect(r.canonicos).toBe(1);
    expect(r.conAviso).toBe(2);
  });

  it("cuenta los que se quedan sin propuesta", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1)],
      piezas: [],
    });
    expect(resumenDelReparto(filas).sinPropuesta).toBe(1);
  });

  /**
   * LOS TRES MOTIVOS NO SE SUMAN — es la lección del titular que decía «100
   * bloques están sin nada» cuando los pendientes eran 50.
   */
  it("desglosa los tres motivos de «sin propuesta» en vez de amontonarlos", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [
        bloqueNado(1), // hueco de verdad: se le propone
        bloqueNado(2, { esEntrenoCompleto: true }), // decisión suya
        bloqueNado(3, { mainAmount: null }), // no se puede medir la banda
        bloqueNado(4, { mainAmount: null }),
      ],
      piezas: [nado("a", 1600, 1)],
    });
    const r = resumenDelReparto(filas);
    expect(r.sinPropuesta).toBe(3);
    expect(r.entrenoCompleto).toBe(1);
    expect(r.sinBandaMedible).toBe(2);
    // El pendiente de verdad es UNO, y es el único que cambia.
    expect(r.cambian).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* DONDE NO HAY BANDA, NO SE PROPONE NADA (su decisión del 2026-08-30)         */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — sin banda medible, el reparto se calla", () => {
  /**
   * EL FALLO, MEDIDO: `bandaDelPeldano` exige `mainAmount > 0`, así que sin
   * principal no hay banda; sin banda el valorador no puede marcar ni suelo ni
   * techo y TODAS las piezas salen limpias. Son los 26 bloques de natación·Z5
   * vacíos, a 12 de los cuales el reparto les colgaba una por debajo de su
   * suelo — al 59, una de 150 m.
   */
  it("no propone la pieza de 150 m a un bloque sin principal que medir", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(59, { mainAmount: null })],
      piezas: [nado("150", 150, 1), nado("1600", 1600, 1)],
    });
    expect(filas[0]!.propuesta).toBeNull();
    expect(filas[0]!.sinPropuesta).toBe("sin_banda_medible");
    expect(filas[0]!.motivo).toBeNull();
    // La fila SIGUE saliendo y con sus candidatas: callar no es esconder, y
    // elegirla a mano sigue siendo suyo.
    expect(filas).toHaveLength(1);
    expect(filas[0]!.candidatas).toHaveLength(2);
  });

  it("NO le quita la que ya tiene: solo deja de proponer", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(73, { mainAmount: null, piezaActualId: "1200" })],
      piezas: [nado("1200", 1200, 1), nado("1600", 1600, 1)],
    });
    expect(filas[0]!.propuesta).toBeNull();
    expect(filas[0]!.piezaActual?.id).toBe("1200");
  });

  /**
   * La marca del entrenador manda ANTES que cualquier medida: si él ya ha dicho
   * que ese bloque ES el entreno completo, el motivo que se enseña es el suyo,
   * no el del dato que falta.
   */
  it("su marca de entreno completo gana al motivo de la banda", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { mainAmount: null, esEntrenoCompleto: true })],
      piezas: [nado("a", 1600, 1)],
    });
    expect(filas[0]!.sinPropuesta).toBe("entreno_completo");
  });

  /**
   * En la vuelta a la calma la banda está apagada A PROPÓSITO
   * (`configDelPeldano`: *«no se sabe, así que no se opina»*), y ahí
   * `bandaDelPeldano` también devuelve `null` sin principal. Silenciarla también
   * ahí dejaría sin propuesta a bloques a los que el tamaño no se les juzga por
   * doctrina — lo contrario de lo que él pidió.
   */
  it("la vuelta a la calma SÍ se propone aunque no haya principal que medir", () => {
    const filas = proponerReparto({
      kind: "cooldown",
      bloques: [bloqueNado(1, { mainAmount: null })],
      piezas: [nado("a", 400, 0)],
    });
    expect(filas[0]!.sinPropuesta).toBeNull();
    expect(filas[0]!.propuesta?.id).toBe("a");
  });
});

/* -------------------------------------------------------------------------- */
/* Cuánto se sirve DE VERDAD                                                   */
/* -------------------------------------------------------------------------- */

describe("proponerReparto — el número que se enseña es el que se sirve", () => {
  const piezaGrande: PiezaDelReparto = {
    id: "grande",
    nombre: "Calentamiento 2800 m en 3 series",
    disciplineCode: "natacion",
    totalMetros: 2800,
    totalSegundos: null,
    nSeries: 3,
    nActivaciones: 1,
    series: [
      { texto: "1000 vr", cantidad: 1000, swimRole: "warmup" },
      { texto: "8x100/10\" AL tubo", cantidad: 800, swimRole: "warmup" },
      { texto: "4x250 PROG", cantidad: 1000, swimRole: "preset" },
    ],
  };

  it("una pieza que se pasa dice a cuánto queda tras el ajuste", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z4", mainAmount: 1850 })],
      piezas: [piezaGrande],
    });
    expect(filas[0]!.propuesta?.cantidad).toBe(2800);
    // Y lo que llega al peldaño es menos: si no se dijera, la pantalla enseñaría
    // 2.800 m junto a un bloque que recibe otra cosa.
    expect(filas[0]!.sirve).not.toBeNull();
    expect(filas[0]!.sirve!).toBeLessThan(2800);
  });

  it("si no se recorta nada, no se dice nada (no hay nota que dar)", () => {
    const justa: PiezaDelReparto = {
      ...piezaGrande,
      id: "justa",
      totalMetros: 1600,
      series: [{ texto: "1600 vr", cantidad: 1600, swimRole: "warmup" }],
    };
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z4", mainAmount: 1850 })],
      piezas: [justa],
    });
    expect(filas[0]!.sirve).toBeNull();
  });

  it("la vuelta a la calma no se escala, así que no inventa un tamaño servido", () => {
    const filas = proponerReparto({
      kind: "cooldown",
      bloques: [bloqueNado(1, { zona: "Z4", mainAmount: 1850 })],
      piezas: [piezaGrande],
    });
    expect(filas[0]!.propuesta?.id).toBe("grande");
    expect(filas[0]!.sirve).toBeNull();
  });

  it("sin las series de la pieza no se inventa ninguna cifra", () => {
    const filas = proponerReparto({
      kind: "warmup",
      bloques: [bloqueNado(1, { zona: "Z4", mainAmount: 1850 })],
      piezas: [nado("sinSeries", 2800, 1)],
    });
    expect(filas[0]!.propuesta?.id).toBe("sinSeries");
    expect(filas[0]!.sirve).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* configDelBloque YA NO DECIDE: delega                                        */
/* -------------------------------------------------------------------------- */

/**
 * `configDelBloque` era la ÚNICA función del repo que aplicaba la banda por zona
 * de bici y carrera al valorador, así que el reparto juzgaba con una regla y la
 * ficha del bloque con otra. Ahora la regla vive en `configDelPeldano`
 * (`warmup-doctrine.ts`) y esto es una fachada. Este test cae si alguien vuelve
 * a escribir aquí la decisión.
 */
describe("configDelBloque delega en la regla única (no la reimplementa)", () => {
  it("coincide con configDelPeldano en las 24 combinaciones", () => {
    const discs = ["natacion", "ciclismo", "carrera"] as const;
    const zonas = [null, "Z1", "Z2", "Z4"];
    const kinds = ["warmup", "cooldown"] as const;
    for (const d of discs) {
      for (const z of zonas) {
        for (const k of kinds) {
          expect(configDelBloque(d, z, k)).toEqual(
            configDelPeldano({ disciplineCode: d, mainZone: z, kind: k }).config,
          );
        }
      }
    }
  });
});
