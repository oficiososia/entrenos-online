import { describe, expect, it } from "vitest";

import { buildGrid, suggestVariation, MEASURED_ACCURACY, type GridAnchor } from "@/lib/workouts/grid-autofill";

/**
 * Todo lo de este fichero es texto REAL del entrenador, verbatim de la BD (lote
 * 2026-05-24, siembra desde su Excel). Nada inventado.
 */

/** natación · Z6 · desarrollo_habilidad, bloques #115-124, `variation_index = 1`. */
const NADO_Z6_V1: readonly string[] = [
  `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`,
  `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`,
  `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`,
  `3x(150Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`,
  `3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1`,
  `3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1`,
  `3x(150Z6 r=100Z1 + 6x50 Z6 C/1' )R=200Z1`,
  `3x(200Z6 r=100Z1 + 6x50 Z6 C/1' )R=200Z1`,
  `3x(200Z6 r=100Z1 + 7x50 Z6 C/1' )R=200Z1`,
  `3x(200Z6 r=100Z1 + 8x50 Z6 C/1' )R=200Z1`,
];

/** natación · Z7 · desarrollo_generico, `variation_index = 2`: `6x50 c/2'` → `20x50 c/1'`. */
const NADO_Z7_V2: readonly string[] = [
  `6x50 c/2’`,
  `6x50 c/2’`,
  `8x50 c/1’30`,
  `8x50 c/1’30`,
  `12x50 c/1’15`,
  `12x50 c/1’15`,
  `14x50 c/1’`,
  `16x50 c/1’`,
  `18x50 c/1’`,
  `20x50 c/1’`,
];

const col = (texts: readonly string[], variation: number): GridAnchor[] =>
  texts.map((description, i) => ({ level: i + 1, variation, description, origin: "catalogo" as const }));

const at = (texts: readonly string[], variation: number, levels: number[]): GridAnchor[] =>
  levels.map((l) => ({ level: l, variation, description: texts[l - 1], origin: "importado" as const }));

const cellAt = (out: ReturnType<typeof buildGrid>, level: number, variation: number) =>
  out.cells.find((c) => c.level === level && c.variation === variation)!;

/* ========================================================================== */
/* La cuadrícula sale con huecos — es el requisito de producto                 */
/* ========================================================================== */

describe("buildGrid — una cuadrícula llena del todo estaría mintiendo", () => {
  it("deja casillas EN BLANCO cuando la forma cambia, en vez de inventarlas", () => {
    // Dos anclas con ESQUELETO distinto: `2x(3x50…)` no lleva a `6x50…` por
    // ningún camino numérico. Es el 29% de sus transiciones y el techo del
    // enfoque: el motor se abstiene en vez de inventar.
    const anchors: GridAnchor[] = [
      { level: 1, variation: 1, description: `2x(3x50 c/2’ ) R’;3’ o 200Z1`, origin: "importado" },
      { level: 10, variation: 1, description: `20x50 c/1’`, origin: "importado" },
    ];
    const out = buildGrid(anchors, {
      discipline: "natacion",
      cellZone: "Z7",
      levels: { from: 1, to: 10 },
      variations: { from: 1, to: 1 },
    });
    expect(out.counts.ancla).toBe(2);
    expect(out.counts.vacia).toBe(8);
    for (const c of out.cells.filter((x) => x.confidence === "vacia")) {
      expect(c.description).toBeNull();
      expect(c.reason).toContain("esqueleto");
    }
    expect(out.notes.join(" ")).toContain("en blanco a propósito");
  });

  it("con anclas repartidas de forma estable SÍ llena la columna entera", () => {
    const out = buildGrid(at(NADO_Z6_V1, 1, [1, 5, 10]), {
      discipline: "natacion",
      cellZone: "Z6",
      levels: { from: 1, to: 10 },
      variations: { from: 1, to: 1 },
    });
    expect(out.counts.ancla).toBe(3);
    expect(out.counts.propuesta + out.counts.dudosa + out.counts.vacia).toBe(7);
  });

  it("nunca devuelve texto en una casilla vacía ni casilla vacía con texto", () => {
    const out = buildGrid(at(NADO_Z7_V2, 2, [1, 4, 7, 10]), {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 2, to: 2 },
    });
    for (const c of out.cells) {
      expect(c.description === null).toBe(c.confidence === "vacia");
    }
  });

  it("las anclas se devuelven intactas y marcadas como suyas", () => {
    const out = buildGrid(at(NADO_Z7_V2, 2, [1, 5, 10]), {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 2, to: 2 },
    });
    for (const l of [1, 5, 10]) {
      const c = cellAt(out, l, 2);
      expect(c.confidence).toBe("ancla");
      expect(c.basis).toBe("ancla");
      expect(c.description).toContain("x50");
    }
  });
});

/* ========================================================================== */
/* Los dos ejes NO son simétricos                                             */
/* ========================================================================== */

describe("buildGrid — el eje de nivel construye, el de variación se abstiene", () => {
  it("por el eje de NIVEL reproduce su escalera con anclas repartidas", () => {
    // Su familia de referencia (nado Z6 habilidad). Con N1/N5/N10 la gramática
    // reproduce 5 de los 7 peldaños pedidos; aquí se fijan los que él escribió.
    const out = buildGrid(at(NADO_Z6_V1, 1, [1, 5, 10]), {
      discipline: "natacion",
      cellZone: "Z6",
      variations: { from: 1, to: 1 },
    });
    // N2 y N3 repiten a N1 — su ley del 87%, que sale sola de poner los
    // movimientos lo más tarde posible dentro del hueco.
    expect(cellAt(out, 2, 1).description).toBe(cellAt(out, 1, 1).description);
    expect(cellAt(out, 2, 1).isPlateau).toBe(true);
    expect(cellAt(out, 3, 1).isPlateau).toBe(true);
    // N4 sube el CONTINUO de 100 a 150, que es lo que él hizo.
    expect(cellAt(out, 4, 1).description).toBe(NADO_Z6_V1[3]);
    expect(cellAt(out, 4, 1).moved).toContain("continuo");
    // N8 y N9, por encima del ancla N5, salen exactos siguiendo el ritmo.
    expect(cellAt(out, 8, 1).description).toBe(NADO_Z6_V1[7]);
    expect(cellAt(out, 9, 1).description).toBe(NADO_Z6_V1[8]);
  });

  it("las palancas que mueve quedan nombradas, no solo el texto", () => {
    const out = buildGrid(at(NADO_Z7_V2, 2, [1, 5, 10]), {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 2, to: 2 },
    });
    expect(cellAt(out, 9, 2).moved).toContain("nReps");
  });

  it("tres anclas en variaciones DISTINTAS no dan pendiente propia en ninguna columna", () => {
    const anchors: GridAnchor[] = [
      { level: 1, variation: 1, description: NADO_Z6_V1[0], origin: "importado" },
      { level: 5, variation: 2, description: NADO_Z7_V2[4], origin: "importado" },
      { level: 10, variation: 3, description: NADO_Z7_V2[9], origin: "importado" },
    ];
    const out = buildGrid(anchors, { discipline: "natacion", cellZone: "Z7" });
    expect(out.counts.propuesta).toBe(0);
    expect(out.notes.join(" ")).toContain("variaciones distintas");
  });

  it("marca DUDOSA todo lo que sale del eje de variación", () => {
    const anchors: GridAnchor[] = [
      { level: 3, variation: 1, description: `6x50 c/2’`, origin: "importado" },
      { level: 3, variation: 2, description: `8x50 c/1’30`, origin: "importado" },
    ];
    const out = buildGrid(anchors, {
      discipline: "natacion",
      cellZone: "Z7",
      levels: { from: 3, to: 3 },
      variations: { from: 1, to: 4 },
    });
    for (const c of out.cells.filter((x) => x.basis === "eje-variacion")) {
      expect(c.confidence).toBe("dudosa");
      expect(c.reason).toContain("VARIACIÓN");
    }
  });
});

/* ========================================================================== */
/* Tres seguidas: el aviso que impide que la herramienta parezca rota          */
/* ========================================================================== */

describe("buildGrid — avisa cuando le dan tres peldaños seguidos", () => {
  it("dice que tres seguidas aciertan el 4% y que hay que repartirlas", () => {
    const out = buildGrid(at(NADO_Z7_V2, 2, [1, 2, 3]), {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 2, to: 2 },
    });
    const note = out.notes.join(" ");
    expect(note).toContain("4%");
    expect(note).toContain("87%");
    expect(note).toContain("N1, N4, N7, N10");
  });

  it("no avisa cuando ya vienen repartidas", () => {
    const out = buildGrid(at(NADO_Z7_V2, 2, [1, 4, 7, 10]), {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 2, to: 2 },
    });
    expect(out.notes.join(" ")).not.toContain("4%");
  });
});

/* ========================================================================== */
/* Pendiente prestada de la familia hermana                                    */
/* ========================================================================== */

describe("buildGrid — con UNA sola ancla pide la pendiente prestada", () => {
  const oneAnchor: GridAnchor[] = [
    { level: 1, variation: 3, description: `6x50 c/2’`, origin: "importado" },
  ];

  it("sin hermanas se abstiene: una sola ancla no tiene pendiente", () => {
    const out = buildGrid(oneAnchor, {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 3, to: 3 },
    });
    expect(out.counts.propuesta).toBe(0);
    expect(out.counts.dudosa).toBe(0);
    expect(out.counts.vacia).toBe(9);
  });

  it("con una hermana copia su ritmo y lo marca DUDOSA, diciendo de dónde", () => {
    const out = buildGrid(oneAnchor, {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 3, to: 3 },
      siblings: col(NADO_Z7_V2, 2),
    });
    expect(out.counts.dudosa).toBeGreaterThan(0);
    expect(out.counts.propuesta).toBe(0);
    const c = cellAt(out, 5, 3);
    expect(c.basis).toBe("rampa-hermana");
    expect(c.borrowedFrom).toBe(2);
    expect(c.reason).toContain("variación 2");
  });

  it("copiar el ritmo REAL conserva sus mesetas (N2 repite a N1)", () => {
    const out = buildGrid(oneAnchor, {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 3, to: 3 },
      siblings: col(NADO_Z7_V2, 2),
    });
    expect(cellAt(out, 2, 3).isPlateau).toBe(true);
    expect(cellAt(out, 2, 3).description).toBe(cellAt(out, 1, 3).description);
  });
});

/* ========================================================================== */
/* Guardarraíles científicos                                                   */
/* ========================================================================== */

describe("buildGrid — guardarraíles: no escribe lo inejecutable", () => {
  it("no propaga un descanso inejecutable: lo descarta, no lo arregla en silencio", () => {
    // El caso real que motivó el guardarraíl: una familia de nado Z3 con el
    // descanso por debajo del piso de la zona (10 s, Maglischo En-1). Si él
    // importa uno de ésos, todo lo derivado lo heredaría.
    const anchors: GridAnchor[] = [
      { level: 1, variation: 1, description: `6x100Z3 r=5"`, origin: "importado" },
      { level: 5, variation: 1, description: `10x100Z3 r=5"`, origin: "importado" },
    ];
    const out = buildGrid(anchors, {
      discipline: "natacion",
      cellZone: "Z3",
      levels: { from: 1, to: 5 },
      variations: { from: 1, to: 1 },
    });
    const descartadas = out.cells.filter((c) => c.reason?.includes("guardarraíl"));
    expect(descartadas.length).toBeGreaterThan(0);
    expect(descartadas[0].description).toBeNull();
    expect(descartadas[0].reason).toContain("piso de Z3");
  });

  it("avisa del problema en SU entreno pero no le toca el texto", () => {
    const anchors: GridAnchor[] = [
      { level: 1, variation: 1, description: `6x100Z3 r=5"`, origin: "importado" },
      { level: 5, variation: 1, description: `10x100Z3 r=5"`, origin: "importado" },
    ];
    const out = buildGrid(anchors, {
      discipline: "natacion",
      cellZone: "Z3",
      levels: { from: 1, to: 5 },
      variations: { from: 1, to: 1 },
    });
    const suyo = cellAt(out, 1, 1);
    expect(suyo.confidence).toBe("ancla");
    expect(suyo.description).toContain(`6x100Z3`);
    expect(suyo.warnings.join(" ")).toContain("piso de Z3");
  });

  it("SALIDA sin ritmo: no aprueba en silencio — avisa de que no puede saberlo", () => {
    // Una salida (`c/2'`) es tiempo de CICLO, no descanso: sin el ritmo de la
    // zona para ese nivel no hay forma de saber qué descanso deja. Antes esto
    // pasaba mudo (el guardarraíl solo miraba el `descanso` explícito) y por ahí
    // se coló la familia de nado Z3 con descansos negativos.
    const out = buildGrid(at(NADO_Z7_V2, 2, [1, 5, 10]), {
      discipline: "natacion",
      cellZone: "Z7",
      variations: { from: 2, to: 2 },
    });
    const conSalida = out.cells.filter((c) => c.description?.includes("c/"));
    expect(conSalida.length).toBeGreaterThan(0);
    for (const c of conSalida) {
      expect(c.warnings.join(" ")).toContain("salida sin verificar");
    }
  });

  it("SALIDA con ritmo: descarta la que deja el descanso por debajo del piso", () => {
    // Las salidas VIEJAS de natación·Z3·desarrollo_activar: eran exactamente el
    // ritmo de umbral Z4 del nivel, así que a ritmo Z3 dejan descanso negativo.
    // Con el ritmo Z3 a mano (level_thresholds + zone_definitions) el
    // guardarraíl las ve; sin él, no.
    const ritmoZ3 = new Map<number, number>([
      [1, 134], [2, 123], [3, 118], [4, 112], [5, 106],
    ]);
    const anchors: GridAnchor[] = [
      { level: 1, variation: 1, description: `6x100Z3 c/2'00"`, origin: "importado" },
      { level: 5, variation: 1, description: `10x100Z3 c/1'35"`, origin: "importado" },
    ];
    const opts = {
      discipline: "natacion" as const,
      cellZone: "Z3",
      levels: { from: 1, to: 5 },
      variations: { from: 1, to: 1 },
    };
    const conRitmo = buildGrid(anchors, { ...opts, zonePaceSecondsPer100ByLevel: ritmoZ3 });
    // Su propio texto NO se toca, pero queda avisado con el número.
    const suyo = cellAt(conRitmo, 1, 1);
    expect(suyo.confidence).toBe("ancla");
    expect(suyo.description).toContain(`6x100Z3`);
    expect(suyo.warnings.join(" ")).toContain("-14s de descanso real");
    // Y lo derivado se DESCARTA en vez de propagar la salida inejecutable.
    const descartadas = conRitmo.cells.filter((c) => c.reason?.includes("guardarraíl"));
    expect(descartadas.length).toBe(3); // N2, N3, N4
    expect(descartadas[0].description).toBeNull();

    // Sin el ritmo, esas mismas 3 casillas SÍ se proponen — pero ninguna se da
    // por buena en silencio: todas llevan el aviso de que no se pudo verificar.
    const sinRitmo = buildGrid(anchors, opts);
    const propuestas = sinRitmo.cells.filter((c) => c.description !== null);
    expect(propuestas.length).toBe(5);
    for (const c of propuestas) {
      expect(c.warnings.join(" ")).toContain("salida sin verificar");
    }
  });

  it("la salida y el descanso no se extrapolan: se congelan en el valor del ancla", () => {
    // Medido: no se incrementan, se REDEFINEN de golpe (45"→30"). Extrapolarlos
    // linealmente produce basura, así que la gramática no lo hace.
    const out = buildGrid(at(NADO_Z6_V1, 1, [1, 5, 10]), {
      discipline: "natacion",
      cellZone: "Z6",
      variations: { from: 1, to: 1 },
    });
    for (const c of out.cells) {
      if (!c.description) continue;
      expect(c.moved).not.toContain("descanso");
    }
  });

  it("ningún número propuesto queda en cero o negativo", () => {
    const anchors: GridAnchor[] = [
      { level: 8, variation: 1, description: `4x100Z4 r=30"`, origin: "importado" },
      { level: 10, variation: 1, description: `2x100Z4 r=30"`, origin: "importado" },
    ];
    const out = buildGrid(anchors, {
      discipline: "natacion",
      cellZone: "Z4",
      levels: { from: 1, to: 10 },
      variations: { from: 1, to: 1 },
    });
    for (const c of out.cells) {
      if (!c.description) continue;
      expect(c.description).not.toMatch(/(^|\D)0x/);
      expect(c.description).not.toContain("-");
    }
  });
});

/* ========================================================================== */
/* Procedencia y colocación                                                    */
/* ========================================================================== */

describe("suggestVariation — dónde cae un entreno recién pegado", () => {
  it("lo reconoce como un peldaño que ya existe si el texto coincide", () => {
    const s = suggestVariation(`12x50 c/1’15`, col(NADO_Z7_V2, 2));
    expect(s).toEqual({ variation: 2, isNew: false, matchedLevel: 5 });
  });

  it("lo mete en la columna de su misma FORMA aunque los números difieran", () => {
    const s = suggestVariation(`22x50 c/55"`, col(NADO_Z7_V2, 2));
    expect(s?.variation).toBe(2);
    expect(s?.isNew).toBe(false);
  });

  it("propone una columna NUEVA si su forma no existe en la celda", () => {
    const s = suggestVariation(`3x(400Z4 r=100Z1)`, col(NADO_Z7_V2, 2));
    expect(s?.isNew).toBe(true);
    expect(s?.variation).not.toBe(2);
  });

  it("sin nada con que comparar, no adivina", () => {
    expect(suggestVariation(`6x50 c/2’`, [])).toBeNull();
  });
});

describe("MEASURED_ACCURACY — el acierto es un resultado medido, no una promesa", () => {
  it("distingue el eje de variación (ruido) de la interpolación (lo bueno)", () => {
    expect(MEASURED_ACCURACY["eje-variacion"].exact).toBeLessThan(0.05);
    expect(MEASURED_ACCURACY.interpolacion.exact).toBeGreaterThan(0.3);
    expect(MEASURED_ACCURACY["rampa-hermana"].exact).toBeLessThan(
      MEASURED_ACCURACY.interpolacion.exact,
    );
  });
});
