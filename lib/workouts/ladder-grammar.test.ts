import { describe, expect, it } from "vitest";

import {
  LADDER_DOCTRINE,
  buildLadder,
  locateRung,
  readShape,
  renderShape,
  type KnownRung,
} from "@/lib/workouts/ladder-grammar";

/**
 * La familia de referencia del entrenador: natación · Z6 · desarrollo_habilidad,
 * bloques #115-124, columna `variation_index = 1`. Verbatim de la BD
 * (lote 2026-05-24, siembra desde su Excel).
 */
const NADO_Z6_HABILIDAD: readonly KnownRung[] = [
  { level: 1, description: `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1` },
  { level: 2, description: `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1` },
  { level: 3, description: `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1` },
  { level: 4, description: `3x(150Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1` },
  { level: 5, description: `3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1` },
  { level: 6, description: `3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1` },
  { level: 7, description: `3x(150Z6 r=100Z1 + 6x50 Z6 C/1' )R=200Z1` },
  { level: 8, description: `3x(200Z6 r=100Z1 + 6x50 Z6 C/1' )R=200Z1` },
  { level: 9, description: `3x(200Z6 r=100Z1 + 7x50 Z6 C/1' )R=200Z1` },
  { level: 10, description: `3x(200Z6 r=100Z1 + 8x50 Z6 C/1' )R=200Z1` },
];

const at = (level: number) => NADO_Z6_HABILIDAD.find((r) => r.level === level)!;

/* ========================================================================== */
/* PASO 1 — leer la forma                                                     */
/* ========================================================================== */

describe("readShape — nombrar cada número por lo que es", () => {
  it("clasifica las palancas de la escalera de referencia", () => {
    const s = readShape(at(1).description);
    expect(s.slots.map((x) => [x.lever, x.value])).toEqual([
      ["series", 3],
      ["continuo", 100],
      ["descanso", 100],
      ["nReps", 6],
      ["repSize", 25],
      ["salida", 45],
      ["descanso", 200],
    ]);
  });

  it("la zona no es una palanca (Z6 es andamio, no número editable)", () => {
    const s = readShape("6x100Z6 r=30\"");
    expect(s.slots.some((x) => x.value === 6 && x.lever === "continuo")).toBe(false);
    expect(s.skeleton).toContain("Z6");
  });

  it("un tiempo compuesto es UN valor en segundos, no dos números", () => {
    const s = readShape("8x100 Z4 c/1'45");
    const salida = s.slots.find((x) => x.lever === "salida");
    expect(salida?.value).toBe(105);
    expect(s.slots.filter((x) => x.value === 45)).toHaveLength(0);
  });

  it("distingue series (`3x(`) de repeticiones (`6x25`)", () => {
    const s = readShape("2x(3x100 Z6 r=100Z1)R=200Z1");
    expect(s.slots[0]).toMatchObject({ lever: "series", value: 2 });
    expect(s.slots[1]).toMatchObject({ lever: "nReps", value: 3 });
    expect(s.slots[2]).toMatchObject({ lever: "repSize", value: 100 });
  });

  it("shapeKey unifica `60\"` y `1'`: son la misma forma escrita distinto", () => {
    expect(readShape(`6x50 Z6 C/60"`).shapeKey).toBe(readShape(`6x50 Z6 C/1'`).shapeKey);
    expect(readShape(`6x50 Z6 C/60"`).skeleton).not.toBe(readShape(`6x50 Z6 C/1'`).skeleton);
  });

  it("renderShape devuelve el texto intacto si no se cambia ningún valor", () => {
    for (const r of NADO_Z6_HABILIDAD) {
      const s = readShape(r.description);
      expect(renderShape(s, s.slots.map((x) => x.value))).toBe(s.text);
    }
  });

  it("renderShape escribe los tiempos como él (60s → 1', no 60\")", () => {
    const s = readShape(`3x(150Z6 r=100Z1 + 6x25 Z6 C/30" )R=200Z1`);
    const v = s.slots.map((x) => (x.lever === "salida" ? 60 : x.value));
    expect(renderShape(s, v)).toContain("C/1'");
  });
});

/* ========================================================================== */
/* PASO 2 — situarlo                                                          */
/* ========================================================================== */

describe("locateRung — dureza y en qué escalón cae", () => {
  const anchors = [at(1), at(5), at(10)];

  it("reconoce un peldaño que ya es ancla", () => {
    const p = locateRung(at(5).description, anchors, { discipline: "natacion", cellZone: "Z6" });
    expect(p.exactLevel).toBe(5);
  });

  it("sitúa un peldaño desconocido entre las dos anclas correctas", () => {
    const p = locateRung(at(7).description, anchors, { discipline: "natacion", cellZone: "Z6" });
    expect(p.between).toEqual({ below: 5, above: 10 });
    expect(p.estimatedLevel).toBeGreaterThan(5);
    expect(p.estimatedLevel).toBeLessThan(10);
  });

  it("mide con los dos ejes existentes sin tocarlos", () => {
    const p = locateRung(at(7).description, anchors, { discipline: "natacion", cellZone: "Z6" });
    expect(p.hardness).not.toBeNull();
    expect(p.levelVolume).not.toBeNull();
    // 3x(150 + 6x50) = 450 + 900 = 1350 m en Z6
    expect(p.workAmount).toBe(1350);
  });

  it("el volumen entre niveles ordena la escalera de abajo arriba", () => {
    const vols = [1, 4, 7, 10].map(
      (l) =>
        locateRung(at(l).description, [at(1), at(10)], { discipline: "natacion", cellZone: "Z6" })
          .workAmount!,
    );
    expect(vols).toEqual([...vols].sort((a, b) => a - b));
  });

  it("avisa cuando el entreno no tiene la forma de la escalera", () => {
    const p = locateRung("40' Z2 continuo", anchors, { discipline: "natacion", cellZone: "Z6" });
    expect(p.sameShapeAsLadder).toBe(false);
    expect(p.notes.join(" ")).toContain("forma distinta");
  });
});

/* ========================================================================== */
/* PASO 3 — construir los peldaños que faltan                                 */
/* ========================================================================== */

describe("buildLadder — reconstrucción a ciegas de la familia de referencia", () => {
  const anchors = [at(1), at(5), at(10)];
  const built = buildLadder(anchors, {
    levels: { from: 1, to: 10 },
    discipline: "natacion",
    cellZone: "Z6",
  });
  const got = (l: number) => built.find((b) => b.level === l)!;
  const truth = (l: number) => readShape(at(l).description).text;

  it("devuelve los 10 peldaños y marca cuáles son anclas", () => {
    expect(built.map((b) => b.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(built.filter((b) => b.isAnchor).map((b) => b.level)).toEqual([1, 5, 10]);
  });

  it("reproduce N2 y N3 como repeticiones de N1 (su ley del 87%)", () => {
    expect(got(2).description).toBe(truth(2));
    expect(got(3).description).toBe(truth(3));
    expect(got(2).isPlateau).toBe(true);
  });

  it("reproduce N4 subiendo el CONTINUO, que es lo que él hizo", () => {
    expect(got(4).description).toBe(truth(4));
    expect(got(4).moved).toEqual(["continuo"]);
  });

  it("reproduce N8 y N9 exactos", () => {
    expect(got(8).description).toBe(truth(8));
    expect(got(9).description).toBe(truth(9));
    expect(got(9).moved).toEqual(["nReps"]);
  });

  it("acierta 5 de los 7 peldaños pedidos — y los 2 que falla, se reportan", () => {
    const pedidos = [2, 3, 4, 6, 7, 8, 9];
    const aciertos = pedidos.filter((l) => got(l).description === truth(l));
    expect(aciertos).toEqual([2, 3, 4, 8, 9]);
    // Los 2 fallos son N6 y N7: adelanta el continuo y no ve el cambio de
    // repSize que él mete en N7. Se deja fijado a propósito: si el motor
    // mejora, este test lo dirá.
    expect(got(6).description).not.toBe(truth(6));
    expect(got(7).description).not.toBe(truth(7));
  });
});

describe("buildLadder — reglas de la gramática", () => {
  it("con UNA sola ancla se abstiene en vez de inventar", () => {
    const out = buildLadder([at(1)], { levels: { from: 1, to: 10 } });
    expect(out.filter((b) => b.isAnchor)).toHaveLength(1);
    expect(out.filter((b) => !b.isAnchor).every((b) => b.description === null)).toBe(true);
    expect(out[1].reason).toContain("una sola ancla");
  });

  it("se abstiene cuando las anclas no comparten forma (cambio de esqueleto)", () => {
    const out = buildLadder(
      [
        { level: 1, description: "8x100 Z4 r=30\"" },
        { level: 5, description: "2x(4x200 Z4 r=30\") R=3'" },
      ],
      { levels: { from: 1, to: 5 } },
    );
    expect(out.find((b) => b.level === 3)!.description).toBeNull();
    expect(out.find((b) => b.level === 3)!.reason).toContain("esqueleto");
  });

  it("reparte los saltos naturales uno por peldaño: 6x→10x da 7,8,9", () => {
    const out = buildLadder(
      [
        { level: 1, description: `6x2'Z4 r=1'Z1` },
        { level: 5, description: `10x2'Z4 r=1'Z1` },
      ],
      { levels: { from: 1, to: 5 } },
    );
    expect(out.slice(1, 4).map((b) => b.description)).toEqual([
      `7x2'Z4 r=1'Z1`,
      `8x2'Z4 r=1'Z1`,
      `9x2'Z4 r=1'Z1`,
    ]);
  });

  it("cuando sobran casillas, las repeticiones se ponen al principio", () => {
    const out = buildLadder(
      [
        { level: 1, description: `6x2'Z4 r=1'Z1` },
        { level: 5, description: `7x2'Z4 r=1'Z1` },
      ],
      { levels: { from: 1, to: 5 } },
    );
    expect(out.slice(1, 4).map((b) => b.isPlateau)).toEqual([true, true, true]);
    expect(out[3].description).toBe(`6x2'Z4 r=1'Z1`);
  });

  it("extrapola por encima del ancla más alta siguiendo el ritmo observado", () => {
    const out = buildLadder(
      [
        { level: 1, description: `6x2'Z4 r=1'Z1` },
        { level: 3, description: `8x2'Z4 r=1'Z1` },
      ],
      { levels: { from: 1, to: 5 } },
    );
    expect(out.find((b) => b.level === 4)!.description).toBe(`9x2'Z4 r=1'Z1`);
    expect(out.find((b) => b.level === 5)!.description).toBe(`10x2'Z4 r=1'Z1`);
  });

  it("no extrapola cuando lo único que cambió fue la salida (se redefine, no se incrementa)", () => {
    const out = buildLadder(
      [
        { level: 1, description: `6x50 Z6 C/1'` },
        { level: 3, description: `6x50 Z6 C/45"` },
      ],
      { levels: { from: 1, to: 5 } },
    );
    expect(out.find((b) => b.level === 4)!.description).toBeNull();
  });

  it("la doctrina es un parámetro: cambiar el orden cambia el resultado", () => {
    const anchors = [at(1), at(5)];
    const base = buildLadder(anchors, { levels: { from: 1, to: 5 } });
    const alt = buildLadder(anchors, {
      levels: { from: 1, to: 5 },
      doctrine: { leverOrder: ["salida", "continuo", "repSize", "nReps", "series", "descanso", "otro"] },
    });
    expect(base.find((b) => b.level === 4)!.moved).toEqual(["continuo"]);
    expect(alt.find((b) => b.level === 4)!.moved).toEqual(["salida"]);
  });

  it("la rejilla de saltos es la suya: el continuo de nado va de 50 en 50", () => {
    expect(LADDER_DOCTRINE.notchByLever.continuo).toEqual({ meters: 50, seconds: 60 });
    expect(LADDER_DOCTRINE.notchByLever.salida).toBe("single");
    const out = buildLadder(
      [
        { level: 1, description: `100Z6 r=100Z1` },
        { level: 4, description: `250Z6 r=100Z1` },
      ],
      { levels: { from: 1, to: 4 } },
    );
    expect(out.slice(1, 3).map((b) => b.description)).toEqual([`150Z6 r=100Z1`, `200Z6 r=100Z1`]);
  });
});
