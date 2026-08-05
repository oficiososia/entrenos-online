/**
 * Tests de `selectRungBySemantics` — la bifurcación por lo que ES cada celda.
 *
 * Las curvas de dureza de los fixtures NO son inventadas: son las MEDIDAS en BD
 * (2026-08-05) de tres celdas reales, elegidas porque cada una rompe el motor de
 * una forma distinta:
 *
 *  · block 114 (nado Z6 · activar · N10) — ROTACIÓN sobre una MESETA: nueve de
 *    sus diez formas miden exactamente lo mismo. Es el caso que desploma la
 *    rampa al v1 en cada descarga.
 *  · block 144 (nado Z6 · mantenimiento · N10) — ROTACIÓN con relieve real
 *    (0,056 · 0,083 · 0,111): aquí la descarga SÍ puede bajar carga de verdad.
 *  · block 18 (carrera Z3 · mantenimiento · N8) — la RAMPA ejemplar, 0,056 →
 *    1,000. Es el control: aquí no debe cambiar absolutamente nada.
 */

import { describe, it, expect } from "vitest";
import { selectRungByHardness, type RungLike, type RungSelection } from "./select-rung-by-hardness";
import {
  selectRungBySemantics,
  type SemanticRungInput,
  type SemanticRungSelection,
} from "./select-rung-by-semantics";
import type { ProgressionSemantics } from "./progression-semantics";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** block 114: v1 blando y una MESETA de nueve formas idénticas. */
const CURVA_114 = [0.033, 0.067, 0.067, 0.067, 0.067, 0.067, 0.067, 0.067, 0.067, 0.067];
/** block 144: dos suaves, una media y una meseta alta de siete. */
const CURVA_144 = [0.083, 0.056, 0.056, 0.111, 0.111, 0.111, 0.111, 0.111, 0.111, 0.111];
/** block 18: la rampa limpia. */
const CURVA_18 = [0.056, 0.067, 0.083, 0.1, 0.111, 0.167, 0.2, 0.333, 0.5, 1.0];

function rungs(curve: readonly number[]): RungLike[] {
  return curve.map((h, i) => ({ workoutId: 1000 + i, variationIndex: i + 1, hardness: h }));
}

function sem(over: Partial<ProgressionSemantics> = {}): ProgressionSemantics {
  return {
    v: 1,
    direccion: "rotacion",
    volumenZona: "constante",
    esqueleto: null,
    perilla: null,
    linealidad: null,
    confianza: "alta",
    origen: "agente",
    flags: [],
    nota: null,
    ...over,
  };
}

const ROTACION = sem();
const RAMPA = sem({ direccion: "hacia_continuo" });
const CRECIENTE = sem({ direccion: "hacia_continuo", volumenZona: "creciente" });

/** Entrada base: semana de CARGA, fase específica, estreno. */
function input(over: Partial<SemanticRungInput<RungLike>> = {}): SemanticRungInput<RungLike> {
  return {
    rungs: rungs(CURVA_114),
    deload: false,
    phase: "build",
    loadWeeksInBlock: 4,
    previousVariationIndex: null,
    previousTargetHardness: null,
    ...over,
  };
}

/**
 * Simula N entregas seguidas manteniendo el LEDGER como lo hace el motor
 * (`rotationLedgerByFamily`: un push por entrega) y la semilla por ordinal de
 * sesión (`weekIndex + sessionIdx*37`, que en 1 sesión/semana es el índice).
 */
function rotate(
  n: number,
  over: Partial<SemanticRungInput<RungLike>> = {},
  deloadAt: (i: number) => boolean = () => false,
): { picks: number[]; hardness: number[]; reasons: string[]; repeats: number } {
  const ledger: number[] = [];
  const picks: number[] = [];
  const hardness: number[] = [];
  const reasons: string[] = [];
  let repeats = 0;
  let prev: number | null = null;
  for (let i = 0; i < n; i++) {
    // Anotado a mano: sin el tipo explícito, TS ve `sel` alimentando el cursor
    // que a su vez alimenta la llamada siguiente y lo declara circular (TS7022).
    const sel: SemanticRungSelection<RungLike> | null = selectRungBySemantics(
      input({
        semantics: ROTACION,
        recentVariationIndexes: ledger,
        seed: i,
        deload: deloadAt(i),
        previousVariationIndex: prev,
        ...over,
      }),
    );
    if (!sel) throw new Error("sin peldaño");
    picks.push(sel.rung.variationIndex!);
    hardness.push(sel.deliveredHardness!);
    reasons.push(sel.reason);
    if (sel.rotationRepeat) repeats += 1;
    ledger.push(sel.rung.variationIndex!);
    prev = sel.weekVariationIndex;
  }
  return { picks, hardness, reasons, repeats };
}

/* -------------------------------------------------------------------------- */
/* ROTACIÓN                                                                    */
/* -------------------------------------------------------------------------- */

describe("rotación — NO se escala dureza", () => {
  it("no hay objetivo, ni paso, ni desvío: esa pregunta no aplica a esta celda", () => {
    const sel = selectRungBySemantics(input({ semantics: ROTACION, seed: 3 }))!;
    expect(sel.policy).toBe("rotacion");
    expect(sel.mode).toBe("rotacion");
    expect(sel.targetHardness).toBeNull();
    expect(sel.weekTargetHardness).toBeNull();
    expect(sel.step).toBeNull();
    expect(sel.deviation).toBeNull();
    expect(sel.usedTopRung).toBe(false);
  });

  it("diez semanas de CARGA seguidas y la dureza NO rampa (block 144, que sí tiene relieve)", () => {
    const { hardness } = rotate(10, { rungs: rungs(CURVA_144) });
    // La rampa entregaría una serie no decreciente. La rotación no: recorre el
    // repertorio, así que la dureza sube y baja — que es lo que el coach hace.
    const monotona = hardness.every((h, i) => i === 0 || h >= hardness[i - 1]!);
    expect(monotona).toBe(false);
    // Y jamás se sale del rango de la celda (no inventa dureza).
    expect(Math.min(...hardness)).toBe(0.056);
    expect(Math.max(...hardness)).toBe(0.111);
  });

  it("el rationale dice que es una rotación y por qué salió esa forma", () => {
    const sel = selectRungBySemantics(input({ semantics: ROTACION, seed: 0 }))!;
    expect(sel.rationale).toContain("ROTACIÓN");
    expect(sel.rationale).toContain("no se escala dureza");
    expect(sel.rationale).toContain("nunca usado en este plan");
  });
});

describe("rotación — no repite dentro de la ventana", () => {
  it("diez entregas en una celda de diez formas = las DIEZ formas, sin repetir ninguna", () => {
    const { picks, repeats } = rotate(10);
    expect(new Set(picks).size).toBe(10);
    expect(picks.slice().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(repeats).toBe(0);
  });

  it("al agotar el ciclo vuelve por la MENOS reciente, no por la primera", () => {
    const { picks } = rotate(12);
    // La entrega 11 reabre el ciclo con la forma más antigua, que es la que
    // salió primero. Y la 12 con la segunda. Es un ciclo, no un reinicio.
    expect(picks[10]).toBe(picks[0]);
    expect(picks[11]).toBe(picks[1]);
  });

  it("esto es EXACTAMENTE lo que la rampa no hacía: 20 semanas dan 10 formas, no 5", () => {
    // El fallo documentado: sobre la meseta del 114 la rampa entrega
    // v1..v5 → v1 → v1..v5 → v1… — cinco formas, siempre las mismas.
    const conSemantica = rotate(20, {}, (i) => (i + 1) % 5 === 0);
    expect(new Set(conSemantica.picks).size).toBe(10);

    const sinSemantica: number[] = [];
    let prev: number | null = null;
    let target: number | null = null;
    for (let i = 0; i < 20; i++) {
      const sel: RungSelection<RungLike> = selectRungByHardness(
        input({ previousVariationIndex: prev, previousTargetHardness: target, deload: (i + 1) % 5 === 0 }),
      )!;
      sinSemantica.push(sel.rung.variationIndex!);
      prev = sel.weekVariationIndex;
      target = sel.weekTargetHardness;
    }
    expect(new Set(sinSemantica).size).toBeLessThanOrEqual(5);
  });

  it("una ventana más corta (doctrina configurable) permite volver antes", () => {
    const { picks } = rotate(6, { rotationDoctrine: { rotationWindowRungs: 2 } });
    // Con ventana 2 solo se bloquean las 2 últimas: el LRU sigue mandando, pero
    // el ciclo ya no está forzado a agotar el repertorio.
    expect(picks.length).toBe(6);
    for (let i = 2; i < picks.length; i++) {
      expect(picks.slice(i - 2, i)).not.toContain(picks[i]);
    }
  });

  it("un repertorio de DOS formas no puede dar un ciclo largo: repite y lo DECLARA", () => {
    const { picks, repeats, reasons } = rotate(4, { rungs: rungs([0.05, 0.09]) });
    expect(new Set(picks).size).toBe(2);
    // Alternancia limpia, y ni una sola repetición silenciosa: con 2 formas el
    // ciclo es de 2 y la ventana (pool−1 = 1) lo permite sin marcar nada.
    expect(picks[0]).not.toBe(picks[1]);
    expect(repeats).toBe(0);
    expect(reasons.every((r) => r === "rotacion-variedad")).toBe(true);
  });

  it("con UNA sola forma no hay nada que rotar: la entrega y marca rotationRepeat", () => {
    const sel = selectRungBySemantics(
      input({ semantics: ROTACION, rungs: rungs([0.07]), recentVariationIndexes: [1], seed: 0 }),
    )!;
    expect(sel.rung.variationIndex).toBe(1);
    expect(sel.rotationRepeat).toBe(true);
    expect(sel.reason).toBe("rotacion-agotada");
    expect(sel.rationale).toContain("REPITE");
  });
});

describe("rotación — la descarga BAJA la carga igual", () => {
  it("block 144: con el v6 (0,111) detrás, la descarga entrega algo ESTRICTAMENTE más blando", () => {
    const sel = selectRungBySemantics(
      input({
        rungs: rungs(CURVA_144),
        semantics: ROTACION,
        deload: true,
        previousVariationIndex: 6,
        recentVariationIndexes: [4, 5, 6],
        seed: 1,
      }),
    )!;
    expect(sel.reason).toBe("rotacion-descarga");
    expect(sel.deliveredHardness!).toBeLessThan(0.111);
    // …y sigue siendo una ROTACIÓN dentro de las blandas: elige entre v1/v2/v3.
    expect([1, 2, 3]).toContain(sel.rung.variationIndex);
    expect(sel.advancedHardness).toBe(true);
    expect(sel.rationale).toContain("estrictamente más blandas");
  });

  it("y VARÍA: la descarga no clava una forma «de descarga», rota entre las blandas", () => {
    // El LRU sigue mandando DENTRO del pool blando: la forma suave que se acaba
    // de usar no se repite en la siguiente descarga.
    const conV1Reciente = selectRungBySemantics(
      input({ rungs: rungs(CURVA_144), semantics: ROTACION, deload: true, previousVariationIndex: 6, recentVariationIndexes: [1, 5, 6], seed: 1 }),
    )!;
    expect(conV1Reciente.rung.variationIndex).not.toBe(1);

    const conV2Reciente = selectRungBySemantics(
      input({ rungs: rungs(CURVA_144), semantics: ROTACION, deload: true, previousVariationIndex: 6, recentVariationIndexes: [2, 5, 6], seed: 1 }),
    )!;
    expect(conV2Reciente.rung.variationIndex).not.toBe(2);

    // Y a lo largo de un plan con descargas cada 5 semanas salen VARIAS formas
    // blandas distintas, no siempre la misma.
    const { picks } = rotate(20, { rungs: rungs(CURVA_144) }, (i) => (i + 1) % 5 === 0);
    const enDescarga = picks.filter((_, i) => (i + 1) % 5 === 0);
    expect(new Set(enDescarga).size).toBeGreaterThan(1);
  });

  it("block 114 (MESETA): entrega el único que de verdad baja, y dice que es una meseta", () => {
    const sel = selectRungBySemantics(
      input({ semantics: ROTACION, deload: true, previousVariationIndex: 5, recentVariationIndexes: [2, 3, 4, 5], seed: 7 }),
    )!;
    expect(sel.rung.variationIndex).toBe(1);
    expect(sel.deliveredHardness).toBe(0.033);
    expect(sel.reason).toBe("rotacion-descarga");
    // Honestidad: la puerta blanda no recorta nada porque no hay mitad blanda.
    expect(sel.rationale).toContain("MESETA");
  });

  it("ya en el suelo, lo dice en vez de fingir que ha descargado", () => {
    const sel = selectRungBySemantics(
      input({ semantics: ROTACION, deload: true, previousVariationIndex: 1, recentVariationIndexes: [1], seed: 2 }),
    )!;
    expect(sel.reason).toBe("rotacion-suelo");
    expect(sel.rationale).toContain("ya se está en el suelo");
    // No se rompe: sigue entregando una forma del repertorio.
    expect(sel.rung.variationIndex).toBeGreaterThanOrEqual(1);
  });

  it("una celda de rotación SIN dureza medida descarga sin puerta, y no rompe", () => {
    const sinMedir: RungLike[] = [1, 2, 3, 4].map((vi) => ({ workoutId: vi, variationIndex: vi, hardness: null }));
    const sel = selectRungBySemantics(
      input({ rungs: sinMedir, semantics: ROTACION, deload: true, previousVariationIndex: 2, recentVariationIndexes: [1, 2], seed: 0 }),
    )!;
    expect(sel.policy).toBe("rotacion");
    expect(sel.deliveredHardness).toBeNull();
    expect(sel.rationale).toContain("sin puerta blanda");
  });

  it("el techo de fase se puede ENCENDER por doctrina y entonces recorta el pool", () => {
    // Por defecto la rotación usa el repertorio entero (R-6). Con la perilla
    // puesta, en base solo entran las formas más blandas.
    const abierto = selectRungBySemantics(input({ rungs: rungs(CURVA_144), semantics: ROTACION, phase: "base", seed: 0 }))!;
    expect(abierto.rationale).toContain("repertorio completo");

    const cerrado = selectRungBySemantics(
      input({ rungs: rungs(CURVA_144), semantics: ROTACION, phase: "base", seed: 0, rotationDoctrine: { rotationPhaseCeiling: true } }),
    )!;
    expect(cerrado.rationale).toContain("techo de base");
    expect(cerrado.deliveredHardness!).toBeLessThanOrEqual(0.111);
  });
});

describe("rotación — determinismo", () => {
  it("misma semilla y mismo ledger ⇒ mismo peldaño, siempre", () => {
    const args = { semantics: ROTACION, recentVariationIndexes: [3, 7], seed: 42 };
    const a = selectRungBySemantics(input(args))!;
    const b = selectRungBySemantics(input(args))!;
    expect(a.rung.variationIndex).toBe(b.rung.variationIndex);
  });

  it("la misma tirada de 10 semanas se reproduce exacta (regenerar el plan no lo cambia)", () => {
    expect(rotate(10).picks).toEqual(rotate(10).picks);
  });

  it("semillas distintas entran por formas distintas (variedad entre celdas de la misma semana)", () => {
    const porSemilla = [0, 1, 2, 3, 4].map(
      (seed) => selectRungBySemantics(input({ semantics: ROTACION, seed }))!.rung.variationIndex,
    );
    expect(new Set(porSemilla).size).toBeGreaterThan(1);
  });
});

/* -------------------------------------------------------------------------- */
/* CRECIENTE                                                                   */
/* -------------------------------------------------------------------------- */

describe("volumen creciente — manda el ÍNDICE, porque el índice ES el volumen", () => {
  // La dureza va INVERTIDA respecto al índice a propósito: es el sabotaje que
  // separa "elegir por volumen" de "elegir por dureza". Reproduce el caso real
  // de nado Z6 · progresión (corr dureza 0,11 con corr volumen 0,97).
  const INVERTIDA = [0.9, 0.7, 0.5, 0.3, 0.1];

  it("sube de peldaño aunque la dureza BAJE — el volumen no puede retroceder", () => {
    const picks: number[] = [];
    let prev: number | null = null;
    for (let i = 0; i < 4; i++) {
      const sel: SemanticRungSelection<RungLike> = selectRungBySemantics(
        input({ rungs: rungs(INVERTIDA), semantics: CRECIENTE, phase: "peak", previousVariationIndex: prev }),
      )!;
      expect(sel.policy).toBe("creciente");
      expect(sel.mode).toBe("index");
      picks.push(sel.rung.variationIndex!);
      prev = sel.weekVariationIndex;
    }
    expect(picks).toEqual([1, 2, 3, 4]);
  });

  it("la rampa por dureza, en esa MISMA celda, RETROCEDE en volumen (por eso hacía falta la bifurcación)", () => {
    // Cursor en el v5 (el de más volumen y menos dureza medida). La rampa apunta
    // a durezas MÁS ALTAS, que en esta celda son los peldaños de MENOS volumen:
    // entrega el v4 y en las siguientes semanas seguiría bajando 3, 2, 1.
    const sel = selectRungByHardness(
      input({ rungs: rungs(INVERTIDA), phase: "peak", previousVariationIndex: 5, previousTargetHardness: 0.1 }),
    )!;
    expect(sel.rung.variationIndex).toBe(4);
    expect(sel.rung.variationIndex!).toBeLessThan(5);

    // La política de creciente, con el mismo cursor, avanza: 5 es el tope.
    const creciente = selectRungBySemantics(
      input({ rungs: rungs(INVERTIDA), semantics: CRECIENTE, phase: "peak", previousVariationIndex: 4 }),
    )!;
    expect(creciente.rung.variationIndex).toBe(5);
  });

  it("la descarga baja un peldaño = menos volumen en zona", () => {
    const sel = selectRungBySemantics(
      input({ rungs: rungs(INVERTIDA), semantics: CRECIENTE, phase: "peak", deload: true, previousVariationIndex: 4 }),
    )!;
    expect(sel.rung.variationIndex).toBe(3);
    expect(sel.reason).toBe("creciente-descarga");
  });

  it("el techo de la fase también recorta el VOLUMEN: en base no se llega a los últimos", () => {
    const sel = selectRungBySemantics(
      input({ rungs: rungs(CURVA_18), semantics: CRECIENTE, phase: "base", previousVariationIndex: 9 }),
    )!;
    // base = 0,6 sobre 9 (el tope va reservado a pico) ⇒ como mucho el peldaño 6.
    expect(sel.rung.variationIndex).toBeLessThanOrEqual(6);
    expect(sel.reason).toBe("creciente-techo");
    expect(sel.rationale).toContain("ventana de base");
  });

  it("`rotacion · creciente` (bici Z7 · Mant) también va por índice: el ciclo Y el crecimiento", () => {
    const sel = selectRungBySemantics(
      input({ rungs: rungs(CURVA_18), semantics: sem({ direccion: "rotacion", volumenZona: "creciente" }), phase: "peak", previousVariationIndex: 3 }),
    )!;
    expect(sel.policy).toBe("creciente");
    expect(sel.rung.variationIndex).toBe(4);
  });

  it("no finge una dureza objetivo que nadie usó", () => {
    const sel = selectRungBySemantics(input({ rungs: rungs(INVERTIDA), semantics: CRECIENTE }))!;
    expect(sel.targetHardness).toBeNull();
    expect(sel.step).toBeNull();
    expect(sel.rationale).toContain("VOLUMEN CRECIENTE");
  });
});

/* -------------------------------------------------------------------------- */
/* REGRESIÓN: rampa y fallback                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Todo lo que `selectRungByHardness` decide, comparado campo a campo. Se quitan
 * los DOS campos que este módulo añade (`policy` y `rotationRepeat`); lo demás
 * —peldaño entregado, objetivo, paso, desvío, cupo del top, razón y hasta el
 * texto del rationale— tiene que ser idéntico.
 */
function mismaDecision(conSemantica: object, esperado: object) {
  const strip = (s: object) =>
    Object.fromEntries(
      Object.entries(s).filter(([k]) => k !== "policy" && k !== "rotationRepeat"),
    );
  expect(strip(conSemantica)).toEqual(esperado);
}

describe("hacia_continuo — la rampa de siempre, byte a byte", () => {
  const escenarios: Array<[string, Partial<SemanticRungInput<RungLike>>]> = [
    ["estreno en base", { phase: "base" }],
    ["carga con cursor", { previousVariationIndex: 4, previousTargetHardness: 0.1 }],
    ["descarga", { deload: true, previousVariationIndex: 8, previousTargetHardness: 0.4 }],
    ["pico con cupo del top gastado", { phase: "peak", topRungUses: 3, previousVariationIndex: 9, previousTargetHardness: 0.9 }],
    ["con span persistido", { phase: "peak", cellHardnessSpan: 0.944, previousVariationIndex: 2, previousTargetHardness: 0.07 }],
    ["repetición en la misma semana", { occurrence: 2, previousVariationIndex: 3, previousTargetHardness: 0.09 }],
  ];

  for (const [nombre, over] of escenarios) {
    it(`${nombre}: idéntico a selectRungByHardness`, () => {
      const base = input({ rungs: rungs(CURVA_18), ...over });
      const conSemantica = selectRungBySemantics({ ...base, semantics: RAMPA })!;
      expect(conSemantica.policy).toBe("rampa");
      mismaDecision(conSemantica, selectRungByHardness(base)!);
    });
  }
});

describe("fallback — un dato ausente no puede cambiar el entreno de nadie", () => {
  const base = input({ rungs: rungs(CURVA_18), previousVariationIndex: 4, previousTargetHardness: 0.12 });
  const esperado = selectRungByHardness(base)!;

  it("sin semántica (los 140 bloques sin el campo)", () => {
    const sel = selectRungBySemantics(base)!;
    expect(sel.policy).toBe("fallback");
    mismaDecision(sel, esperado);
  });

  it("semántica null explícita", () => {
    const sel = selectRungBySemantics({ ...base, semantics: null })!;
    expect(sel.policy).toBe("fallback");
    mismaDecision(sel, esperado);
  });

  it("confianza BAJA: la celda que el coach declaró sin cerrar (blocks 10 y 20)", () => {
    // Aunque diga `rotacion`: un dato que ni su autor sostiene no manda sobre el
    // entreno del atleta.
    const sel = selectRungBySemantics({ ...base, semantics: sem({ confianza: "baja" }) })!;
    expect(sel.policy).toBe("fallback");
    mismaDecision(sel, esperado);
  });

  it("confianza MEDIA sí manda (son 60 celdas: la cola de revisión, no material roto)", () => {
    const sel = selectRungBySemantics({ ...base, semantics: sem({ confianza: "media" }) })!;
    expect(sel.policy).toBe("rotacion");
  });

  it("sin ningún peldaño utilizable devuelve null (el caller conserva la rotación de coordenada)", () => {
    expect(selectRungBySemantics(input({ rungs: [], semantics: ROTACION }))).toBeNull();
    expect(selectRungBySemantics(input({ rungs: [], semantics: CRECIENTE }))).toBeNull();
    expect(selectRungBySemantics(input({ rungs: [] }))).toBeNull();
  });
});
