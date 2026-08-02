import { describe, expect, it } from "vitest";

import {
  HARDNESS_LADDER_DOCTRINE,
  selectRungByHardness,
  stepLadderByIndex,
  type RungLike,
  type RungSelectionInput,
} from "./select-rung-by-hardness";

/* -------------------------------------------------------------------------- */
/* Fixtures — curvas REALES del catálogo del coach                             */
/* -------------------------------------------------------------------------- */

/**
 * Construye una escalera con la curva de dureza dada. `workoutId` va en orden
 * INVERSO al peldaño a propósito (mismo sabotaje que el test de la escalera por
 * índice): si algo ordenara por id en vez de por peldaño/dureza, se vería.
 */
function ladder(curve: ReadonlyArray<number | null>): RungLike[] {
  return curve.map((h, i) => ({
    workoutId: 900 - i,
    variationIndex: i + 1,
    hardness: h,
  }));
}

/**
 * carrera Z3, block 8 del catálogo real (`workouts.hardness`, medidas de
 * lib/workouts/hardness.ts). El 79% de su recorrido vive en los 3 últimos
 * peldaños: es LA curva que rompe el paso por índice.
 */
const BL8 = ladder([0.04, 0.05, 0.08, 0.11, 0.13, 0.16, 0.21, 0.53, 0.63, 1.0]);

/** carrera Z4, block 30 real: recorrido total 0,067 repartido casi lineal. */
const BL30 = ladder([0.26, 0.27, 0.28, 0.28, 0.29, 0.3, 0.3, 0.31, 0.32, 0.33]);

/** ciclismo Z4, block 21 real: 10 peldaños, TODOS dureza 1,00 (`plana`). */
const BL21 = ladder(Array.from({ length: 10 }, () => 1.0));

/** natación Z7, block 212 real: 10 peldaños y solo DOS medibles. */
const BL212 = ladder([0.8, null, null, null, null, null, null, null, null, 1.0]);

/** Entrada por defecto: semana de carga, fase pico (ventana completa), bloque 3+1. */
function input(over: Partial<RungSelectionInput<RungLike>> = {}): RungSelectionInput<RungLike> {
  return {
    rungs: BL8,
    deload: false,
    phase: "peak",
    loadWeeksInBlock: 3,
    previousVariationIndex: null,
    previousTargetHardness: null,
    ...over,
  };
}

/** Recorre N semanas encadenando el cursor, como hace el bucle de asignación. */
function walk(
  rungs: readonly RungLike[],
  weeks: ReadonlyArray<{ deload: boolean; phase?: RungSelectionInput<RungLike>["phase"] }>,
  opts: { loadWeeksInBlock?: number; doctrine?: RungSelectionInput<RungLike>["doctrine"] } = {},
) {
  let cursor: { variationIndex: number; targetHardness: number | null } | null = null;
  let topUses = 0;
  return weeks.map((w) => {
    const sel = selectRungByHardness({
      rungs,
      deload: w.deload,
      phase: w.phase ?? "peak",
      loadWeeksInBlock: opts.loadWeeksInBlock ?? 3,
      previousVariationIndex: cursor?.variationIndex ?? null,
      previousTargetHardness: cursor?.targetHardness ?? null,
      topRungUses: topUses,
      doctrine: opts.doctrine,
    })!;
    cursor = { variationIndex: sel.weekVariationIndex, targetHardness: sel.weekTargetHardness };
    if (sel.usedTopRung) topUses += 1;
    return sel;
  });
}

/* -------------------------------------------------------------------------- */

describe("stepLadderByIndex — el paso de siempre, movido aquí como fuente única", () => {
  const plain = [1, 2, 3, 4, 5].map((i) => ({ workoutId: 910 - i, variationIndex: i }));

  it("estrena abajo, sube uno en carga y baja uno en descarga", () => {
    expect(stepLadderByIndex(plain, null, false)?.rung.variationIndex).toBe(1);
    expect(stepLadderByIndex(plain, 2, false)?.rung.variationIndex).toBe(3);
    expect(stepLadderByIndex(plain, 3, true)?.rung.variationIndex).toBe(2);
  });

  it("se queda en el tope / en el suelo y devuelve null sin peldaños", () => {
    expect(stepLadderByIndex(plain, 5, false)?.rung.variationIndex).toBe(5);
    expect(stepLadderByIndex(plain, 1, true)?.rung.variationIndex).toBe(1);
    expect(stepLadderByIndex([], 1, false)).toBeNull();
  });
});

describe("selectRungByHardness — la dureza objetivo manda, no el índice", () => {
  it("sin ningún peldaño utilizable devuelve null (el caller conserva la rotación)", () => {
    expect(selectRungByHardness(input({ rungs: [] }))).toBeNull();
    expect(
      selectRungByHardness(input({ rungs: [{ workoutId: 1, variationIndex: null, hardness: 0.5 }] })),
    ).toBeNull();
  });

  it("estrena en el suelo de la ventana y lo dice", () => {
    const sel = selectRungByHardness(input())!;
    expect(sel.mode).toBe("hardness");
    expect(sel.reason).toBe("estreno");
    expect(sel.rung.variationIndex).toBe(1);
    expect(sel.deliveredHardness).toBeCloseTo(0.04, 5);
    expect(sel.deviation).toBeCloseTo(0, 5);
    expect(sel.advancedHardness).toBeNull(); // no había semana anterior
  });

  it("SALTA los peldaños que no cuestan nada: el objetivo, no el índice [el fallo que cierra]", () => {
    // bl.8 en pico: recorrido 0,96 / 3 semanas de carga ⇒ paso 0,319.
    // Con el paso por índice la semana 2 sería el peldaño 2 (dureza 0,05: NADA).
    const [w1, w2] = walk(BL8, [{ deload: false }, { deload: false }]);
    expect(w1!.rung.variationIndex).toBe(1);
    // El índice daría el peldaño 2 (dureza 0,05: +0,01, o sea NADA). La dureza
    // objetivo (0,04 + paso 0,319) se planta en el peldaño 7 (0,21).
    expect(w2!.rung.variationIndex).toBe(7);
    expect(w2!.deliveredHardness!).toBeGreaterThan(w1!.deliveredHardness! + 0.1);
    expect(w2!.advancedHardness).toBe(true);
  });

  it("una celda de recorrido PEQUEÑO no sube lo mismo que una de recorrido grande", () => {
    // El fallo original en una frase: bl.8 y bl.30 avanzaban IGUAL (+1 índice).
    const grande = walk(BL8, [{ deload: false }, { deload: false }]);
    const pequena = walk(BL30, [{ deload: false }, { deload: false }]);
    const saltoGrande = grande[1]!.deliveredHardness! - grande[0]!.deliveredHardness!;
    const saltoPequeno = pequena[1]!.deliveredHardness! - pequena[0]!.deliveredHardness!;
    expect(saltoGrande).toBeGreaterThan(0.1);
    expect(saltoPequeno).toBeLessThan(0.05);
    // …y aun así la pequeña PROGRESA (no se queda clavada).
    expect(saltoPequeno).toBeGreaterThan(0);
  });

  it("el paso es el recorrido de la ventana / las semanas de CARGA del bloque", () => {
    const tres = selectRungByHardness(input({ previousTargetHardness: 0.04, loadWeeksInBlock: 3 }))!;
    const seis = selectRungByHardness(input({ previousTargetHardness: 0.04, loadWeeksInBlock: 6 }))!;
    expect(tres.step!).toBeCloseTo(seis.step! * 2, 6);
    expect(tres.targetHardness!).toBeGreaterThan(seis.targetHardness!);
  });

  it("0 semanas de carga no divide por cero (bloque todo-descarga)", () => {
    const sel = selectRungByHardness(input({ loadWeeksInBlock: 0, previousTargetHardness: 0.04 }))!;
    expect(Number.isFinite(sel.step!)).toBe(true);
    expect(sel.step!).toBeGreaterThan(0);
  });
});

describe("selectRungByHardness — la DESCARGA baja de dureza de verdad (doctrina §2.6, R5)", () => {
  it("en descarga la dureza entregada BAJA respecto a la semana anterior", () => {
    const w = walk(BL8, [{ deload: false }, { deload: false }, { deload: false }, { deload: true }]);
    const antes = w[2]!.deliveredHardness!;
    const rec = w[3]!;
    expect(rec.deliveredHardness!).toBeLessThan(antes);
    expect(rec.reason).toBe("descarga");
    expect(rec.advancedHardness).toBe(true); // "avanzó" = bajó, que es lo pedido
  });

  it("baja aunque el peldaño CONTIGUO no bajara de dureza [el fallo de bl.30]", () => {
    // bl.30: del peldaño 4 al 3 la dureza pasa de 0,28 a 0,28 — el índice
    // "bajaba" sin bajar nada. La garantía obliga a un peldaño estrictamente
    // menos duro (0,27 o menos).
    const sel = selectRungByHardness(
      input({
        rungs: BL30,
        deload: true,
        previousVariationIndex: 4,
        previousTargetHardness: 0.28,
      }),
    )!;
    expect(sel.deliveredHardness!).toBeLessThan(0.28);
    expect(sel.advancedHardness).toBe(true); // "avanzó" en la dirección pedida = bajó
    // Y de paso queda documentado: en una celda cuyo recorrido ENTERO es 0,067,
    // un solo paso de descarga (0,022) ya llega al suelo de la ventana — por eso
    // la razón es `suelo` y no `descarga`. El desvío lo cuenta todo.
    expect(sel.reason).toBe("suelo");
  });

  it("si ya está en el suelo se queda y lo declara (no inventa un peldaño por debajo)", () => {
    const sel = selectRungByHardness(
      input({ deload: true, previousVariationIndex: 1, previousTargetHardness: 0.04 }),
    )!;
    expect(sel.rung.variationIndex).toBe(1);
    expect(sel.reason).toBe("suelo");
    expect(sel.advancedHardness).toBe(false); // no pudo bajar: se ve, no se oculta
  });

  it("tras la descarga la escalera RETOMA la subida (el objetivo es acumulativo)", () => {
    const w = walk(BL8, [
      { deload: false },
      { deload: false },
      { deload: true },
      { deload: false },
    ]);
    expect(w[3]!.deliveredHardness!).toBeGreaterThan(w[2]!.deliveredHardness!);
  });
});

describe("selectRungByHardness — techo por fase y reserva del peldaño más duro", () => {
  it("en BASE no se toca lo más duro: la ventana se recorta", () => {
    const base = walk(BL8, Array.from({ length: 8 }, () => ({ deload: false, phase: "base" as const })));
    const maxBase = Math.max(...base.map((s) => s.deliveredHardness!));
    // ceilingByPhase.base = 0,6 sobre 9 peldaños (el tope ya está reservado)
    // ⇒ los 6 más fáciles: hasta 0,16.
    expect(maxBase).toBeLessThanOrEqual(0.16 + 1e-9);
    expect(base.some((s) => s.reason === "techo-fase")).toBe(true);
  });

  it("en PICO la ventana es la celda entera y el tope SÍ aparece", () => {
    const pico = walk(BL8, Array.from({ length: 8 }, () => ({ deload: false, phase: "peak" as const })));
    expect(pico.some((s) => s.rung.variationIndex === 10)).toBe(true);
    expect(pico.some((s) => s.usedTopRung)).toBe(true);
  });

  it("el peldaño MÁS DURO no sale fuera de pico, ni siquiera con techo 1,0", () => {
    const sel = selectRungByHardness(
      input({
        phase: "build",
        previousTargetHardness: 1.0, // pide lo máximo a propósito
        doctrine: { ceilingByPhase: { ...HARDNESS_LADDER_DOCTRINE.ceilingByPhase, build: 1.0 } },
      }),
    )!;
    expect(sel.rung.variationIndex).not.toBe(10);
    expect(sel.usedTopRung).toBe(false);
  });

  it("CUPO del tope: 'se hará poco' (mediana ~2,5 veces al año) y es configurable", () => {
    const doctrine = { maxTopRungUses: 2 };
    const w = walk(
      BL8,
      Array.from({ length: 12 }, () => ({ deload: false, phase: "peak" as const })),
      { doctrine },
    );
    expect(w.filter((s) => s.usedTopRung).length).toBe(2);
    // Agotado el cupo, la escalera se queda por debajo del tope, no falla.
    expect(w[w.length - 1]!.rung.variationIndex).not.toBe(10);
  });

  it("la doctrina es CONFIGURABLE: subir el techo de base cambia el resultado", () => {
    const conDefault = walk(
      BL8,
      Array.from({ length: 6 }, () => ({ deload: false, phase: "base" as const })),
    );
    const conTechoAlto = walk(
      BL8,
      Array.from({ length: 6 }, () => ({ deload: false, phase: "base" as const })),
      { doctrine: { ceilingByPhase: { ...HARDNESS_LADDER_DOCTRINE.ceilingByPhase, base: 1.0 } } },
    );
    const maxDefault = Math.max(...conDefault.map((s) => s.deliveredHardness!));
    const maxAlto = Math.max(...conTechoAlto.map((s) => s.deliveredHardness!));
    expect(maxAlto).toBeGreaterThan(maxDefault);
  });

  it("una ventana que se quedaría en 1 peldaño se ensancha al mínimo, no se congela", () => {
    // 3 peldaños medibles, fase con techo 0,1 ⇒ ceil(2*0,1)=1 … pero
    // minWindowRungs=2 lo evita.
    const tres = ladder([0.1, 0.5, 0.9]);
    const w = walk(
      tres,
      Array.from({ length: 3 }, () => ({ deload: false, phase: "transition" as const })),
      {
        doctrine: { ceilingByPhase: { ...HARDNESS_LADDER_DOCTRINE.ceilingByPhase, transition: 0.01 } },
      },
    );
    // 2 de 3 peldaños (el tope sigue reservado a pico), no 1: la escalera se
    // mueve en vez de congelarse en el suelo.
    expect(w[0]!.rationale).toContain("2/3 peldaños");
    expect(new Set(w.map((s) => s.rung.variationIndex)).size).toBeGreaterThan(1);
    expect(w.some((s) => s.rung.variationIndex === 3)).toBe(false);
  });
});

describe("selectRungByHardness — celdas que la dureza NO puede medir", () => {
  it("celda PLANA (10 peldaños, dureza 1,00) → paso por índice, y lo dice", () => {
    const sel = selectRungByHardness(input({ rungs: BL21, previousVariationIndex: 3 }))!;
    expect(sel.mode).toBe("index");
    expect(sel.reason).toBe("celda-plana");
    expect(sel.rung.variationIndex).toBe(4); // el paso de siempre
    expect(sel.targetHardness).toBeNull();
    expect(sel.rationale).toContain("PLANA");
  });

  it("celda con menos de 3 peldaños medidos → paso por índice (natación Z7 real)", () => {
    const sel = selectRungByHardness(input({ rungs: BL212, previousVariationIndex: 2 }))!;
    expect(sel.mode).toBe("index");
    expect(sel.reason).toBe("sin-dureza");
    expect(sel.measuredRungs).toBe(2);
    expect(sel.rung.variationIndex).toBe(3);
  });

  it("celda SIN NINGUNA dureza medida → índice, sin romperse", () => {
    const sinNada = ladder([null, null, null, null, null]);
    const sel = selectRungByHardness(input({ rungs: sinNada, previousVariationIndex: 2 }))!;
    expect(sel.mode).toBe("index");
    expect(sel.deliveredHardness).toBeNull();
    expect(sel.deviation).toBeNull();
  });

  it("una dureza fuera de [0,1] o no numérica se ignora, no envenena la medida", () => {
    const sucia: RungLike[] = [
      { workoutId: 1, variationIndex: 1, hardness: 0.1 },
      { workoutId: 2, variationIndex: 2, hardness: 42 },
      { workoutId: 3, variationIndex: 3, hardness: Number.NaN },
      { workoutId: 4, variationIndex: 4, hardness: 0.9 },
    ];
    const sel = selectRungByHardness(input({ rungs: sucia }))!;
    expect(sel.measuredRungs).toBe(2); // solo 0,1 y 0,9
    expect(sel.mode).toBe("index"); // …y con 2 no llega al mínimo
  });
});

describe("selectRungByHardness — empates, huecos y peldaño anterior desconocido", () => {
  it("si ninguna dureza cuadra coge la MÁS CERCANA y devuelve el desvío", () => {
    // Hueco enorme entre 0,10 y 0,90: el objetivo cae en medio y nada lo alcanza.
    const conHueco = ladder([0.1, 0.1, 0.1, 0.9, 0.9]);
    const sel = selectRungByHardness(
      input({ rungs: conHueco, previousVariationIndex: 1, previousTargetHardness: 0.1 }),
    )!;
    expect(Math.abs(sel.deviation!)).toBeGreaterThan(0);
    expect(sel.rationale).toContain("desvío");
  });

  it("en EMPATE manda la dirección de la semana (contiguo arriba en carga)", () => {
    const meseta = ladder([0.2, 0.2, 0.2, 0.2, 0.6]);
    const sel = selectRungByHardness(
      input({ rungs: meseta, previousVariationIndex: 1, previousTargetHardness: 0.2 }),
    )!;
    // Objetivo 0,3: empatan los cuatro 0,2 (dist 0,1) contra el 0,6 (dist 0,3).
    expect(sel.deliveredHardness).toBeCloseTo(0.2, 5);
    expect(sel.rung.variationIndex).toBe(2); // el contiguo hacia arriba, no el 1
    expect(sel.advancedHardness).toBe(false); // la dureza NO se movió: se declara
  });

  it("peldaño anterior DESCONOCIDO (cursor sin objetivo) se ancla en su dureza", () => {
    const sel = selectRungByHardness(
      input({ previousVariationIndex: 7, previousTargetHardness: null }),
    )!;
    // Ancla = dureza del peldaño 7 (0,21), + paso ⇒ objetivo por encima de 0,21.
    expect(sel.targetHardness!).toBeGreaterThan(0.21);
    expect(sel.reason).toBe("progresa");
  });

  it("peldaño anterior que YA NO EXISTE en la celda cae a estreno, sin romperse", () => {
    const sel = selectRungByHardness(input({ previousVariationIndex: 99 }))!;
    expect(sel.reason).toBe("estreno");
    expect(sel.rung.variationIndex).toBe(1);
  });

  it("`occurrence` da variedad dentro de la semana SIN mover el peldaño de la semana", () => {
    const base = selectRungByHardness(input({ previousTargetHardness: 0.04, occurrence: 0 }))!;
    const segunda = selectRungByHardness(input({ previousTargetHardness: 0.04, occurrence: 1 }))!;
    expect(segunda.rung.workoutId).not.toBe(base.rung.workoutId);
    expect(segunda.weekVariationIndex).toBe(base.weekVariationIndex);
    expect(segunda.weekTargetHardness).toBe(base.weekTargetHardness);
  });

  it("un `occurrence` que se sale de la ventana se queda arriba, no rompe", () => {
    const sel = selectRungByHardness(input({ previousTargetHardness: 0.04, occurrence: 99 }))!;
    expect(sel.rung.variationIndex).toBeDefined();
  });

  it("es determinista", () => {
    expect(selectRungByHardness(input({ previousTargetHardness: 0.3 }))).toEqual(
      selectRungByHardness(input({ previousTargetHardness: 0.3 })),
    );
  });
});

describe("selectRungByHardness — el plan real, de punta a punta", () => {
  it("un mesociclo 3+1 de bl.8 en base PROGRESA en carga y BAJA en la descarga", () => {
    const w = walk(
      BL8,
      [
        { deload: false, phase: "base" },
        { deload: false, phase: "base" },
        { deload: false, phase: "base" },
        { deload: true, phase: "base" },
      ],
      { loadWeeksInBlock: 3 },
    );
    const h = w.map((s) => s.deliveredHardness!);
    expect(h[1]!).toBeGreaterThan(h[0]!);
    expect(h[2]!).toBeGreaterThan(h[1]!);
    expect(h[3]!).toBeLessThan(h[2]!);
    // Y el recorrido ENTREGADO en 4 semanas ya supera el 0,064 que el motor
    // viejo lograba en 38 (el número del plan real: ver la cabecera del módulo).
    expect(Math.max(...h) - Math.min(...h)).toBeGreaterThan(0.064);
  });

  it("bl.30 (recorrido 0,067) también progresa y descarga, a su escala", () => {
    const w = walk(
      BL30,
      [
        { deload: false, phase: "build" },
        { deload: false, phase: "build" },
        { deload: false, phase: "build" },
        { deload: true, phase: "build" },
      ],
      { loadWeeksInBlock: 3 },
    );
    const h = w.map((s) => s.deliveredHardness!);
    expect(h[1]!).toBeGreaterThan(h[0]!);
    expect(h[2]!).toBeGreaterThan(h[1]!);
    expect(h[3]!).toBeLessThan(h[2]!);
  });
});
