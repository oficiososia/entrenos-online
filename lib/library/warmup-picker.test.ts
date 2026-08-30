import { describe, it, expect } from "vitest";

import {
  valorarPiezas,
  encajaDisciplina,
  contarActivaciones,
  zonasDelTexto,
  type PiezaCandidata,
} from "./warmup-picker";
import { SWIM_WARMUP_SCALING, BIKE_RUN_WARMUP_SCALING } from "./warmup-doctrine";

/**
 * Piezas REALES del catálogo (nlxoxzvtykvjuzbwkubs, leídas el 2026-08-14).
 * El tamaño y el nº de series son los que hay en `session_segments`.
 */
const CATALOGO_NADO: PiezaCandidata[] = [
  { id: "350", name: "COMPUESTO · 350 m en 2 series", disciplineCode: "natacion", totalAmount: 350, nSeries: 2, nActivaciones: 1 },
  { id: "450", name: "450 m en 2 series · 2X 6x25/10\" PN tabla", disciplineCode: "natacion", totalAmount: 450, nSeries: 2, nActivaciones: 1 },
  { id: "1200", name: "1200 m en 2 series · 12x75/10\"", disciplineCode: "natacion", totalAmount: 1200, nSeries: 2, nActivaciones: 1 },
  { id: "2000", name: "2000 m en 4 series", disciplineCode: "natacion", totalAmount: 2000, nSeries: 4, nActivaciones: 1 },
  { id: "3900", name: "3900 m en 3 series", disciplineCode: "natacion", totalAmount: 3900, nSeries: 3, nActivaciones: 0 },
];

/** La rampa compartida de bici/carrera: `discipline_id` NULL en BD. */
const RAMPA_COMPARTIDA: PiezaCandidata = {
  id: "rampa",
  name: "Calentamiento bici/carrera · rampa progresiva 15'",
  disciplineCode: null,
  totalAmount: 900,
  nSeries: 1,
  nActivaciones: 0,
};

describe("encajaDisciplina", () => {
  it("una pieza SIN disciplina es compartida y vale para todas", () => {
    for (const d of ["natacion", "ciclismo", "carrera"]) {
      expect(encajaDisciplina({ disciplineCode: null }, d)).toBe(true);
    }
  });

  it("una pieza de natación no vale para un bloque de ciclismo", () => {
    expect(encajaDisciplina({ disciplineCode: "natacion" }, "ciclismo")).toBe(false);
    expect(encajaDisciplina({ disciplineCode: "natacion" }, "natacion")).toBe(true);
  });
});

describe("valorarPiezas — el filtro que faltaba (un bloque de bici ofrecía nados)", () => {
  it("marca como excluidas las piezas de otra disciplina, sin borrarlas", () => {
    const r = valorarPiezas(
      [...CATALOGO_NADO, RAMPA_COMPARTIDA],
      { disciplineCode: "ciclismo", mainAmount: 3600, mainZone: "Z2" },
      BIKE_RUN_WARMUP_SCALING,
    );
    // No se pierde ninguna: se devuelven todas, marcadas.
    expect(r).toHaveLength(6);
    const nados = r.filter((v) => v.pieza.disciplineCode === "natacion");
    expect(nados.every((v) => v.excluida === "otra_disciplina")).toBe(true);
    // La compartida NO se excluye.
    expect(r.find((v) => v.pieza.id === "rampa")!.excluida).toBeNull();
  });

  it("las excluidas van al final de la lista", () => {
    const r = valorarPiezas(
      [...CATALOGO_NADO, RAMPA_COMPARTIDA],
      { disciplineCode: "ciclismo", mainAmount: 3600, mainZone: "Z2" },
      BIKE_RUN_WARMUP_SCALING,
    );
    expect(r[0]!.pieza.id).toBe("rampa");
    expect(r.at(-1)!.excluida).toBe("otra_disciplina");
  });
});

describe("valorarPiezas — ordena por lo que pide el peldaño", () => {
  it("con SU banda, el principal pequeño ya NO arrastra el objetivo: manda la banda", () => {
    // Bloque 135 real: Z6·mantenimiento N1, principal 75 m. Antes el objetivo
    // caía al suelo (400) y la pieza de 450 ganaba. Con SU banda (2026-08-16:
    // 1300-2100, objetivo 1600) gana la de 2000 — la única DENTRO de la banda.
    // La tensión con su correlación negativa tamaño↔zona (sprint corto → menos
    // calentamiento) queda declarada en warmup-doctrine; la banda se aplica tal
    // y como la eligió.
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z6" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.pieza.id).toBe("2000");
    expect(r[0]!.avisos).toHaveLength(0);
    // La de 3900 sigue la última de las que encajan por disciplina.
    expect(r.at(-1)!.pieza.id).toBe("3900");
  });

  it("la banda es la MISMA sea cual sea el principal — eso es lo que significa absoluta", () => {
    // Con el ratio, un principal de 4000 daba una banda distinta que uno de 75.
    // Con SU banda absoluta las dos consultas ordenan igual.
    const grande = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    const chico = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    expect(grande.map((v) => v.pieza.id)).toEqual(chico.map((v) => v.pieza.id));
    expect(grande[0]!.pieza.id).toBe("2000"); // la única dentro de [1300, 2100]
    const orden = grande.map((v) => v.pieza.id);
    expect(orden.indexOf("2000")).toBeLessThan(orden.indexOf("350"));
    expect(orden.indexOf("1200")).toBeLessThan(orden.indexOf("350"));
  });

  it("el desvío relativo es fracción del objetivo — el de SU banda", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    // Objetivo = 1600 (su banda). La pieza de 1200 desvía 400 → 25% relativo.
    const pieza1200 = r.find((v) => v.pieza.id === "1200")!;
    expect(pieza1200.desvio).toBe(400);
    expect(pieza1200.desvioRelativo).toBeCloseTo(400 / 1600, 9);
  });
});

describe("valorarPiezas — la regla de ZONA se aplica de verdad", () => {
  it("avisa si el principal NO es Z1 y la pieza no trae activación", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[4]!], // la de 3900, con 0 activaciones
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("sin_activacion_y_la_pide");
  });

  it("avisa si el principal es Z1 y la pieza SÍ trae activación (no se servirá)", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[2]!], // la de 1200, con 1 activación
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: "Z1" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("activacion_que_sobra");
  });

  it("sin zona del principal no se avisa de activación en ningún sentido", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: null },
      SWIM_WARMUP_SCALING,
    );
    for (const v of r) {
      expect(v.avisos).not.toContain("sin_activacion_y_la_pide");
      expect(v.avisos).not.toContain("activacion_que_sobra");
    }
  });
});

describe("valorarPiezas — avisos de tamaño", () => {
  /**
   * ÉL CERRÓ LA BANDA POR ARRIBA el 2026-08-30: *«si 1.300 es el suelo, 2.100 es
   * el techo»*. Este test decía lo contrario («NO avisa de que se pasa») y
   * pasaba sin comprobarlo: solo miraba `demasiado_pequena`.
   */
  it("avisa `demasiado_grande` cuando se pasa del techo de la banda", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[4]!], // 3.900 m contra la banda absoluta [1300, 2100]
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z6" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("demasiado_grande");
    expect(r[0]!.avisos).not.toContain("demasiado_pequena");
    // AVISO, NO VETO: sigue en la lista y no se excluye. Es la diferencia que
    // deja intacta su decisión del 2026-08-17 («incluso más de 2.100»).
    expect(r).toHaveLength(1);
    expect(r[0]!.excluida).toBeNull();
  });

  it("dentro de banda no avisa de ninguno de los dos bordes", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[3]!], // 2.000 m, dentro de [1300, 2100]
      { disciplineCode: "natacion", mainAmount: 800, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toEqual([]);
  });

  it("el techo se lee de la banda de ESA coordenada, no de un número escrito aquí", () => {
    // La misma rampa de 900 s: se pasa en Z2 (banda [0, 600]) y no en Z4
    // (banda [600, 1200]). Si el techo fuera una constante, las dos darían igual.
    const enZ2 = valorarPiezas([RAMPA_COMPARTIDA], {
      disciplineCode: "ciclismo",
      mainAmount: 3600,
      mainZone: "Z2",
    });
    const enZ4 = valorarPiezas([RAMPA_COMPARTIDA], {
      disciplineCode: "ciclismo",
      mainAmount: 1200,
      mainZone: "Z4",
    });
    expect(enZ2[0]!.avisos).toContain("demasiado_grande");
    expect(enZ4[0]!.avisos).not.toContain("demasiado_grande");
  });

  it("avisa `demasiado_pequena` cuando ni entera llega", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[0]!], // 350 m
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" }, // banda [1000, 2600]
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("demasiado_pequena");
  });

  it("sin principal no se inventa ningún aviso de tamaño", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: null, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    for (const v of r) {
      expect(v.desvio).toBeNull();
      expect(v.avisos).not.toContain("demasiado_pequena");
      // Y TAMPOCO el del techo: sin banda no hay ni suelo ni techo que cruzar.
      // Es justo lo que hace que el reparto tenga que CALLARSE en esos bloques
      // (`sin_banda_medible`): aquí todas salen limpias.
      expect(v.avisos).not.toContain("demasiado_grande");
    }
  });

  it("en la vuelta a la calma tampoco hay techo: el eje de tamaño está apagado", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[4]!], // 3.900 m
      { disciplineCode: "natacion", mainAmount: 800, mainZone: "Z4", kind: "cooldown" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).not.toContain("demasiado_grande");
  });
});

/* -------------------------------------------------------------------------- */
/* La activación FUERA DEL AGUA                                                */
/* -------------------------------------------------------------------------- */

describe("contarActivaciones — el eje que en bici y carrera estaba muerto", () => {
  it("natación: cuenta las series marcadas como activación", () => {
    expect(
      contarActivaciones({
        pieceKind: "warmup",
        series: [
          { swimRole: "warmup", texto: "600Z1" },
          { swimRole: "preset", texto: "4x50Z4" },
        ],
      }),
    ).toBe(1);
  });

  it("bici/carrera: una pieza cuyo `piece_kind` es `activation` LO ES", () => {
    // Medido en BD: las 11 piezas de activación de bici y carrera tienen
    // `swim_role` NULL (lo pone así `saveWarmupsToLibrary` a propósito), así
    // que contando solo `preset` salían todas como "sin activación".
    expect(
      contarActivaciones({
        pieceKind: "activation",
        series: [{ swimRole: null, texto: `6x20"Z7/1'40suave` }],
      }),
    ).toBe(1);
  });

  it("sin declaración de ninguna clase, la zona del texto decide", () => {
    expect(
      contarActivaciones({
        pieceKind: "preparation",
        series: [{ swimRole: null, texto: "20' Z1" }],
      }),
    ).toBe(0);
    expect(
      contarActivaciones({
        pieceKind: "preparation",
        series: [{ swimRole: null, texto: "10' Z1 + 3' Z4" }],
      }),
    ).toBe(1);
  });

  it("una pieza sin texto ni rol no inventa activación", () => {
    expect(contarActivaciones({ pieceKind: null, series: [{}] })).toBe(0);
  });
});

describe("zonasDelTexto — la zona vive dentro de la notación, no en una columna", () => {
  it("lee las zonas de su notación real", () => {
    expect(zonasDelTexto(`2x(5'z2+1'z1)`)).toEqual(["z2", "z1"]);
    expect(zonasDelTexto(`12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa`)).toEqual([
      "Z1",
      "Z1",
      "Z2",
      "Z1",
    ]);
  });

  it("no confunde Z10 con Z1", () => {
    expect(zonasDelTexto("5' Z10")).toEqual(["Z10"]);
  });

  it("un texto vacío no da zonas (y no revienta)", () => {
    expect(zonasDelTexto(null)).toEqual([]);
    expect(zonasDelTexto("")).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* LA BANDA NO SE PASA: SE DEDUCE                                              */
/* -------------------------------------------------------------------------- */

/** Piezas de bici/carrera con los tamaños que hay en BD, en SEGUNDOS. */
const PIEZAS_BICI: PiezaCandidata[] = [
  { id: "rampa900", name: "rampa progresiva 15'", disciplineCode: null, totalAmount: 900, nSeries: 1, nActivaciones: 1 },
  { id: "corta540", name: "entrada 9'", disciplineCode: "ciclismo", totalAmount: 540, nSeries: 1, nActivaciones: 1 },
  { id: "corta300", name: "entrada 5'", disciplineCode: "ciclismo", totalAmount: 300, nSeries: 1, nActivaciones: 1 },
];

/**
 * EL FALLO DEL 2026-08-17, EN UN TEST.
 *
 * `valorarPiezas` recibía la banda por el tercer parámetro, así que cada
 * pantalla tenía que ACORDARSE de inyectar la banda por zona de bici y carrera:
 * `/library/reparto` se acordaba (`configDelBloque`) y la ficha del bloque no
 * —pasaba `scalingConfigForDiscipline(...).config` crudo—. La misma pieza, el
 * mismo bloque, dos veredictos. Medido sobre las filas reales: 35 de 502 bloques.
 *
 * Ahora la banda sale de la COORDENADA, que ya venía entera en `bloque`. No se
 * puede pasar mal porque no se puede pasar.
 */
describe("valorarPiezas — la banda sale de la coordenada, no del parámetro", () => {
  const bloqueZ4 = { disciplineCode: "ciclismo" as const, mainAmount: 1200, mainZone: "Z4" };

  it("principal Z4 de 20': se juzga contra [600, 1200], no contra el punto del ratio", () => {
    const r = valorarPiezas(PIEZAS_BICI, bloqueZ4);
    const porId = new Map(r.map((v) => [v.pieza.id, v]));
    // Objetivo 1.100 (banda por zona recalibrada por él el 2026-08-20), no el
    // ratio, que sobre 1.200 s de principal colapsa en un solo valor.
    expect(porId.get("rampa900")!.desvio).toBe(200);
    expect(porId.get("corta540")!.desvio).toBe(560);
    // Solo la de 540 s y la de 300 s se quedan cortas frente al mínimo de 600.
    expect(porId.get("rampa900")!.avisos).not.toContain("demasiado_pequena");
    expect(porId.get("corta540")!.avisos).toContain("demasiado_pequena");
    expect(porId.get("corta300")!.avisos).toContain("demasiado_pequena");
  });

  it("da IGUAL lo que pase el llamante por el tercer parámetro: el veredicto es el mismo", () => {
    // (a) como llamaba la ficha del bloque: la config de la disciplina, cruda.
    const comoLaFicha = valorarPiezas(PIEZAS_BICI, bloqueZ4, BIKE_RUN_WARMUP_SCALING);
    // (b) como llama el reparto: sin config, la coordenada manda.
    const comoElReparto = valorarPiezas(PIEZAS_BICI, bloqueZ4);
    // (c) y hasta con la config de OTRA disciplina, que es el error más gordo.
    const conLaEquivocada = valorarPiezas(PIEZAS_BICI, bloqueZ4, SWIM_WARMUP_SCALING);

    const huella = (r: ReturnType<typeof valorarPiezas>) =>
      r.map((v) => `${v.pieza.id}:${v.desvio}:${v.avisos.join("+")}`);
    expect(huella(comoLaFicha)).toEqual(huella(comoElReparto));
    expect(huella(conLaEquivocada)).toEqual(huella(comoElReparto));
  });

  it("Z1-Z2: el mínimo es 0 y ninguna pieza «se queda corta» (la pieza es opcional)", () => {
    const r = valorarPiezas(PIEZAS_BICI, {
      disciplineCode: "ciclismo",
      mainAmount: 3600,
      mainZone: "Z2",
    });
    for (const v of r) expect(v.avisos).not.toContain("demasiado_pequena");
  });

  it("en la vuelta a la calma el eje de tamaño se APAGA, no se reutiliza el del calentamiento", () => {
    const r = valorarPiezas(
      PIEZAS_BICI,
      { disciplineCode: "ciclismo", mainAmount: 1200, mainZone: "Z4", kind: "cooldown" },
    );
    for (const v of r) expect(v.avisos).not.toContain("demasiado_pequena");
  });
});

/* -------------------------------------------------------------------------- */
/* LA GARANTÍA ES DE TIPO, NO DE MEMORIA                                       */
/* -------------------------------------------------------------------------- */

/**
 * Estos dos no comprueban conducta: comprueban que el COMPILADOR impide
 * construir la pregunta a medias. Si alguien vuelve a abrir cualquiera de las
 * dos puertas, `tsc` se queja de que el `@ts-expect-error` sobra y el fichero
 * deja de compilar — que es exactamente la alarma que faltaba.
 */
describe("el tipo no deja llamar al valorador a medias", () => {
  it("no se puede omitir la zona del principal", () => {
    // @ts-expect-error — `mainZone` es obligatorio (`null` = «no consta»).
    // Omitirla devolvía la banda por ratio sin un solo aviso.
    expect(() => valorarPiezas([], { disciplineCode: "ciclismo", mainAmount: 1200 })).not.toThrow();
  });

  it("no se puede colar una banda por el tercer parámetro", () => {
    expect(() =>
      valorarPiezas([], { disciplineCode: "ciclismo", mainAmount: 1200, mainZone: "Z4" }, {
        ...BIKE_RUN_WARMUP_SCALING,
        // @ts-expect-error — `RatiosDeRespaldo` no admite `bandaAbsoluta`: la
        // banda no se pasa, se deduce de la coordenada.
        bandaAbsoluta: { min: 1, objetivo: 2, max: 3 },
      }),
    ).not.toThrow();
  });
});

/* ========================================================================== */
/* EL DESEMPATE — «gana la forma que él MÁS REPITE»                           */
/* ========================================================================== */

/**
 * Las CINCO piezas reales de 1.600 m del catálogo de natación
 * (nlxoxzvtykvjuzbwkubs, leídas el 2026-08-29). Las cinco quedan a desvío 0 del
 * objetivo de su banda absoluta, así que las cinco empatan — y una de ellas la
 * escribió cuatro veces y las otras cuatro, una.
 */
const LAS_CINCO_DE_1600: PiezaCandidata[] = [
  { id: "0aa757ee", name: "1600 m · 3 series", disciplineCode: "natacion", totalAmount: 1600, nSeries: 3, nActivaciones: 2, vecesEscrita: 1 },
  { id: "510bd620", name: "1600 m · 2 series", disciplineCode: "natacion", totalAmount: 1600, nSeries: 2, nActivaciones: 1, vecesEscrita: 4 },
  { id: "56463fb7", name: "1600 m · 3 series", disciplineCode: "natacion", totalAmount: 1600, nSeries: 3, nActivaciones: 1, vecesEscrita: 1 },
  { id: "7c4996d1", name: "1600 m · 2 series", disciplineCode: "natacion", totalAmount: 1600, nSeries: 2, nActivaciones: 1, vecesEscrita: 1 },
  { id: "9804e48d", name: "1600 m · 2 series", disciplineCode: "natacion", totalAmount: 1600, nSeries: 2, nActivaciones: 1, vecesEscrita: 1 },
];

describe("valorarPiezas — el desempate por lo que él más repite", () => {
  /**
   * La razón de que el desempate importe TANTO: con la banda absoluta el
   * objetivo no se mueve con el principal, así que el empate es el caso normal
   * y no el raro. Medido en BD el 2026-08-29: mismas candidatas y mismo desvío
   * para principales de 400 a 5.000 m.
   */
  it("con la banda absoluta el desvío del primero no cambia con el principal", () => {
    const desvios = [400, 800, 1200, 2000, 3000, 5000].map(
      (main) =>
        valorarPiezas(LAS_CINCO_DE_1600, {
          disciplineCode: "natacion",
          mainAmount: main,
          mainZone: "Z4",
        })[0]!.desvio,
    );
    expect(desvios).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("a igual desvío gana la que él escribió más veces, no la primera del array", () => {
    const r = valorarPiezas(LAS_CINCO_DE_1600, {
      disciplineCode: "natacion",
      mainAmount: 2000,
      mainZone: "Z4",
    });
    // Las cinco encajan igual de bien…
    expect(r.slice(0, 5).every((v) => v.desvio === 0)).toBe(true);
    // …y manda la que él repitió cuatro veces, no la que iba primera.
    expect(r[0]!.pieza.id).toBe("510bd620");
  });

  it("el orden no depende del orden de entrada", () => {
    const alReves = [...LAS_CINCO_DE_1600].reverse();
    const a = valorarPiezas(LAS_CINCO_DE_1600, {
      disciplineCode: "natacion",
      mainAmount: 2000,
      mainZone: "Z4",
    }).map((v) => v.pieza.id);
    const b = valorarPiezas(alReves, {
      disciplineCode: "natacion",
      mainAmount: 2000,
      mainZone: "Z4",
    }).map((v) => v.pieza.id);
    expect(b).toEqual(a);
  });

  it("a igual frecuencia gana la de más series — su mecanismo del tamaño", () => {
    const r = valorarPiezas(
      LAS_CINCO_DE_1600.filter((p) => p.vecesEscrita === 1),
      { disciplineCode: "natacion", mainAmount: 2000, mainZone: "Z4" },
    );
    expect(r[0]!.pieza.nSeries).toBe(3);
  });

  /**
   * Una COMPUESTA tiene `historical_uses` a NULL a propósito: él nunca escribió
   * el conjunto. Sin el `?? 0` esa pieza no se podría comparar; con él, queda
   * por debajo de cualquiera que él sí haya escrito, que es lo que su doctrina
   * pide.
   */
  it("una compuesta (sin frecuencia) no le gana a una suya que sí la tiene", () => {
    const compuesta: PiezaCandidata = {
      id: "aaaa0000",
      name: "COMPUESTO · 1600 m",
      disciplineCode: "natacion",
      totalAmount: 1600,
      nSeries: 5,
      nActivaciones: 1,
      vecesEscrita: null,
    };
    const r = valorarPiezas([compuesta, ...LAS_CINCO_DE_1600], {
      disciplineCode: "natacion",
      mainAmount: 2000,
      mainZone: "Z4",
    });
    expect(r[0]!.pieza.id).toBe("510bd620");
    expect(r.at(-1)!.pieza.id).toBe("aaaa0000");
  });

  it("el desempate NUNCA gana a la banda: una fuera de banda sigue detrás", () => {
    const grandeYMuyEscrita: PiezaCandidata = {
      id: "zzzz9999",
      name: "3900 m · 3 series",
      disciplineCode: "natacion",
      totalAmount: 3900,
      nSeries: 3,
      nActivaciones: 1,
      vecesEscrita: 99,
    };
    const r = valorarPiezas([grandeYMuyEscrita, ...LAS_CINCO_DE_1600], {
      disciplineCode: "natacion",
      mainAmount: 2000,
      mainZone: "Z4",
    });
    expect(r[0]!.pieza.id).toBe("510bd620");
    expect(r.findIndex((v) => v.pieza.id === "zzzz9999")).toBe(5);
  });

  it("sin `vecesEscrita` en ninguna, el orden sigue siendo estable (por id)", () => {
    const sinFrecuencia = LAS_CINCO_DE_1600.map(({ vecesEscrita: _ignorado, ...p }) => p);
    const r = valorarPiezas(sinFrecuencia, {
      disciplineCode: "natacion",
      mainAmount: 2000,
      mainZone: "Z4",
    });
    expect(r.map((v) => v.pieza.id)).toEqual([
      "0aa757ee", // 3 series
      "56463fb7", // 3 series
      "510bd620", // 2 series, id menor
      "7c4996d1",
      "9804e48d",
    ]);
  });
});
