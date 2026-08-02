import { describe, it, expect } from "vitest";

import {
  buildLadderCurve,
  classifyLadderHealth,
  countHealth,
  densityIsReliable,
  formatSpan,
  LADDER_HEALTH_THRESHOLDS,
  type LadderRungMetrics,
} from "./ladder-health";

/**
 * Peldaño para los tests de GEOMETRÍA, donde solo importa la dureza.
 *
 * `density == continuity == hardness`: es el caso ambiguo (las dos fórmulas de
 * dureza dan el mismo número, 245 filas reales del catálogo son así), y por
 * tanto la fiabilidad de la densidad no se puede afirmar ni negar — el helper
 * no la contamina. Los tests de `densityIsReliable` construyen sus propios
 * peldaños con valores exactos.
 */
function rung(idx: number, hardness: number | null, over: Partial<LadderRungMetrics> = {}): LadderRungMetrics {
  return {
    idx,
    hardness,
    density: hardness,
    continuity: hardness,
    pieces: 4,
    recovery_amount: 120,
    ...over,
  };
}

describe("formatSpan — el recorrido tiene que caber en una celda", () => {
  it("quita el cero de la izquierda", () => {
    expect(formatSpan(0.376)).toBe(".38");
  });
  it("marca el signo cuando la escalera baja", () => {
    expect(formatSpan(-0.052)).toBe("−.05");
  });
  it("un recorrido nulo es un 0 pelado, no '.00'", () => {
    expect(formatSpan(0)).toBe("0");
    expect(formatSpan(-0.0001)).toBe("0");
  });
  it("el tope de la escala se escribe entero", () => {
    expect(formatSpan(1)).toBe("1.00");
  });
});

describe("classifyLadderHealth — el veredicto de una celda", () => {
  it("una celda sin peldaños está VACÍA, no rota", () => {
    const v = classifyLadderHealth({ rungs: 0, span: null, mechanic: null });
    expect(v.health).toBe("vacia");
    expect(v.reason).toBe("vacia");
    expect(v.chip).toBe("—");
  });

  it("un solo peldaño no es una escalera — y lo dice con esas palabras", () => {
    const v = classifyLadderHealth({ rungs: 1, span: null, mechanic: null });
    expect(v.health).toBe("plana");
    expect(v.reason).toBe("sin-escalera");
    expect(v.chip).toBe("?");
    expect(v.label).toContain("un solo peldaño");
  });

  it("10 peldaños pero menos de 2 medibles: sin escalera MEDIBLE", () => {
    const v = classifyLadderHealth({ rungs: 10, span: null, mechanic: null });
    expect(v.health).toBe("plana");
    expect(v.reason).toBe("sin-escalera");
    expect(v.label).toContain("10 peldaños");
  });

  it("recorrido ~0 es PLANA aunque la mecánica diga otra cosa", () => {
    const v = classifyLadderHealth({ rungs: 10, span: 0.004, mechanic: "densidad" });
    expect(v.health).toBe("plana");
    expect(v.reason).toBe("plana");
  });

  it("la mecánica 'plana' de BD basta para pintarla plana", () => {
    const v = classifyLadderHealth({ rungs: 3, span: 0.05, mechanic: "plana" });
    expect(v.health).toBe("plana");
    expect(v.reason).toBe("plana");
  });

  it("una escalera que BAJA no se confunde con una plana", () => {
    const v = classifyLadderHealth({ rungs: 10, span: -0.3, mechanic: "consolidacion" });
    expect(v.health).toBe("plana");
    expect(v.reason).toBe("retrocede");
    expect(v.chip).toBe("−.30");
  });

  it("entre el umbral de plana y el de sana, progresa POCO (ámbar)", () => {
    const v = classifyLadderHealth({ rungs: 10, span: 0.045, mechanic: "densidad" });
    expect(v.health).toBe("floja");
    expect(v.reason).toBe("progresa-poco");
  });

  it("recorrido amplio = SANA (el caso real de consolidación, media 0,376)", () => {
    const v = classifyLadderHealth({ rungs: 10, span: 0.376, mechanic: "consolidacion" });
    expect(v.health).toBe("sana");
    expect(v.reason).toBe("progresa");
    expect(v.chip).toBe(".38");
  });

  it("los umbrales son parámetros, no constantes de código", () => {
    const strict = { ...LADDER_HEALTH_THRESHOLDS, sanaMin: 0.5 };
    const input = { rungs: 10, span: 0.376, mechanic: "consolidacion" as const };
    expect(classifyLadderHealth(input).health).toBe("sana");
    expect(classifyLadderHealth(input, strict).health).toBe("floja");
  });

  it("el borde exacto del umbral cuenta como sana (>=), y el de plana como plana (<=)", () => {
    expect(classifyLadderHealth({ rungs: 5, span: 0.2, mechanic: null }).health).toBe("sana");
    expect(classifyLadderHealth({ rungs: 5, span: 0.02, mechanic: null }).health).toBe("plana");
    expect(classifyLadderHealth({ rungs: 5, span: -0.02, mechanic: null }).reason).toBe("plana");
  });

  it("un span que no es número real no se traga: cae en 'sin escalera'", () => {
    const v = classifyLadderHealth({ rungs: 4, span: Number.NaN, mechanic: null });
    expect(v.reason).toBe("sin-escalera");
    expect(v.span).toBeNull();
  });
});

describe("countHealth — el conteo de la leyenda", () => {
  it("devuelve SIEMPRE las cuatro claves aunque alguna sea 0", () => {
    expect(countHealth([])).toEqual({ sana: 0, floja: 0, plana: 0, vacia: 0 });
  });
  it("cuenta por estado", () => {
    const counts = countHealth([
      { health: "sana" },
      { health: "sana" },
      { health: "plana" },
      { health: "vacia" },
    ]);
    expect(counts).toEqual({ sana: 2, floja: 0, plana: 1, vacia: 1 });
  });
});

describe("densityIsReliable — ¿la densidad entró de verdad en la dureza?", () => {
  it("varias piezas con CERO recuperación ⇒ hubo mezcla de unidades", () => {
    expect(
      densityIsReliable(rung(1, 0.6, { recovery_amount: 0, pieces: 8 })),
    ).toBe(false);
  });

  it("una sola pieza sin recuperación es un continuo normal, no una mezcla", () => {
    expect(
      densityIsReliable(rung(1, 0.6, { recovery_amount: 0, pieces: 1 })),
    ).toBe(true);
  });

  it("dureza == continuidad (y densidad distinta) ⇒ la densidad se descartó", () => {
    // Caso que el proxy de piezas NO pilla: TAMBIÉN hay descansos en la unidad
    // buena, así que recovery_amount > 0. Son 78 peldaños reales del catálogo.
    expect(
      densityIsReliable({
        idx: 1,
        hardness: 0.4,
        density: 0.9,
        continuity: 0.4,
        pieces: 6,
        recovery_amount: 300,
      }),
    ).toBe(false);
  });

  it("con densidad == continuidad las dos fórmulas dan lo mismo: no se avisa", () => {
    expect(
      densityIsReliable({
        idx: 1,
        hardness: 0.5,
        density: 0.5,
        continuity: 0.5,
        pieces: 6,
        recovery_amount: 300,
      }),
    ).toBe(true);
  });

  it("la fórmula normal (0,3·d + 0,7·c) es fiable", () => {
    expect(
      densityIsReliable({
        idx: 1,
        hardness: 0.3 * 0.9 + 0.7 * 0.4,
        density: 0.9,
        continuity: 0.4,
        pieces: 6,
        recovery_amount: 300,
      }),
    ).toBe(true);
  });

  it("un peldaño sin medir no es 'poco fiable': es que no hay medida", () => {
    expect(densityIsReliable(rung(1, null))).toBe(true);
  });
});

describe("buildLadderCurve — casos de borde", () => {
  it("celda vacía: curva vacía, sin recta y sin salto", () => {
    const c = buildLadderCurve([]);
    expect(c.points).toEqual([]);
    expect(c.segments).toEqual([]);
    expect(c.measuredCount).toBe(0);
    expect(c.span).toBeNull();
    expect(c.trend).toBeNull();
    expect(c.biggestJump).toBeNull();
    expect(c.outlier).toBeNull();
  });

  it("un solo peldaño: se centra, y NO hay recorrido que medir", () => {
    const c = buildLadderCurve([rung(1, 0.42)]);
    expect(c.points).toHaveLength(1);
    expect(c.points[0]!.x).toBe(0.5);
    expect(c.points[0]!.y).toBe(0.42);
    expect(c.measuredCount).toBe(1);
    expect(c.span).toBeNull();
    expect(c.trend).toBeNull();
  });

  it("dureza nula en TODOS los peldaños: puntos sin medir, cero recta", () => {
    const c = buildLadderCurve([rung(1, null), rung(2, null), rung(3, null)]);
    expect(c.points.every((p) => !p.measured)).toBe(true);
    expect(c.measuredCount).toBe(0);
    expect(c.span).toBeNull();
    expect(c.segments).toEqual([]);
  });

  it("escalera PLANA: recta horizontal, recorrido 0 y ningún outlier", () => {
    const c = buildLadderCurve([rung(1, 0.5), rung(2, 0.5), rung(3, 0.5), rung(4, 0.5)]);
    expect(c.span).toBe(0);
    expect(c.trend).toEqual({ x1: 0, y1: 0.5, x2: 1, y2: 0.5 });
    expect(c.points.every((p) => p.deviation === 0)).toBe(true);
    expect(c.outlier).toBeNull();
    expect(c.biggestJump).toBeNull();
  });

  it("escalera que sube: X repartido de 0 a 1 y recorrido con signo", () => {
    const c = buildLadderCurve([rung(1, 0.2), rung(2, 0.4), rung(3, 0.9)]);
    expect(c.points.map((p) => p.x)).toEqual([0, 0.5, 1]);
    expect(c.span).toBeCloseTo(0.7, 10);
    expect(c.measuredCount).toBe(3);
    expect(c.segments).toHaveLength(1);
  });

  it("señala EL salto: el tramo más grande entre peldaños consecutivos", () => {
    const c = buildLadderCurve([rung(1, 0.2), rung(2, 0.25), rung(3, 0.7), rung(4, 0.72)]);
    expect(c.biggestJump).toEqual({ fromIdx: 2, toIdx: 3, delta: expect.closeTo(0.45, 10) });
  });

  it("un frenazo también es un salto (se mide en valor absoluto)", () => {
    const c = buildLadderCurve([rung(1, 0.2), rung(2, 0.9), rung(3, 0.1)]);
    expect(c.biggestJump!.fromIdx).toBe(2);
    expect(c.biggestJump!.toIdx).toBe(3);
    expect(c.biggestJump!.delta).toBeCloseTo(-0.8, 10);
  });

  it("señala el peldaño que se sale de la recta, y solo si se sale de verdad", () => {
    // Recta ideal 0 → 1 en 5 puntos: .00 .25 .50 .75 1.00. El 3º sube a .80.
    const c = buildLadderCurve([
      rung(1, 0), rung(2, 0.25), rung(3, 0.8), rung(4, 0.75), rung(5, 1),
    ]);
    expect(c.outlier!.idx).toBe(3);
    expect(c.outlier!.deviation).toBeCloseTo(0.3, 10);

    // La misma escalera SIN desviaciones no marca a nadie.
    const recta = buildLadderCurve([
      rung(1, 0), rung(2, 0.25), rung(3, 0.5), rung(4, 0.75), rung(5, 1),
    ]);
    expect(recta.outlier).toBeNull();
  });

  it("los huecos no se puentean: un peldaño sin medir parte la línea en dos", () => {
    const c = buildLadderCurve([rung(1, 0.1), rung(2, null), rung(3, 0.5), rung(4, 0.6)]);
    expect(c.segments).toHaveLength(2);
    expect(c.segments[0]!.map((p) => p.idx)).toEqual([1]);
    expect(c.segments[1]!.map((p) => p.idx)).toEqual([3, 4]);
    // El recorrido se mide entre el PRIMER y el ÚLTIMO medido, saltando el hueco.
    expect(c.span).toBeCloseTo(0.5, 10);
  });

  it("lista los peldaños con densidad no fiable para poder avisar", () => {
    const c = buildLadderCurve([
      rung(1, 0.3),
      rung(2, 0.5, { recovery_amount: 0, pieces: 6 }),
      rung(3, 0.7),
    ]);
    expect(c.unreliableIdx).toEqual([2]);
    expect(c.points[1]!.densityReliable).toBe(false);
    expect(c.points[0]!.densityReliable).toBe(true);
  });

  it("no reindexa: respeta el variation_index que venga", () => {
    const c = buildLadderCurve([rung(3, 0.2), rung(7, 0.6)]);
    expect(c.points.map((p) => p.idx)).toEqual([3, 7]);
    expect(c.points.map((p) => p.x)).toEqual([0, 1]);
  });

  it("los umbrales de salto y outlier también son parámetros", () => {
    const rungs = [rung(1, 0), rung(2, 0.06), rung(3, 0.1)];
    expect(buildLadderCurve(rungs).biggestJump).not.toBeNull();
    const sordo = { ...LADDER_HEALTH_THRESHOLDS, jumpMin: 0.5, outlierMin: 0.5 };
    expect(buildLadderCurve(rungs, sordo).biggestJump).toBeNull();
    expect(buildLadderCurve(rungs, sordo).outlier).toBeNull();
  });
});
