/**
 * Una sesión de piscina real, escrita por el entrenador, que «Hoy» del atleta
 * maquetaba mal (28-oct-2026). Dos causas, las dos en el lector:
 *
 *  1 · `4x150/15" 50Z1-25BZ`: `splitSpaceGluedBlocks` partía la línea (el
 *      `50Z1` parece abrir bloque) y `swimRepBreakdownFits` solo la volvía a
 *      pegar si el desglose sumaba EXACTO los 150; 75 que caben ×2 no pasaban,
 *      así que la regla dictada de `parseSwimBreakdown` nunca llegaba a verlo.
 *  2 · `4x150/15" 25 sensaciones - 25 Z1`: «sensaciones» no estaba en su
 *      vocabulario (`SWIM_MARK_PATTERNS`, `vocabulario-natacion.ts`).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

const nado = (t: string) => parseWorkoutDescription(t, "natacion");
const metros = (t: string) => summarizeWorkload(nado(t).structure!).total_distance_m;

describe("1 · el desglose pegado que cabe un número exacto de veces se lee dentro de la repetición", () => {
  it('`4x150/15" 50Z1-25BZ` = 4 × [(50 Z1 + 25 braza) ×2 + 15″], leída entera', () => {
    const t = '4x150/15" 50Z1-25BZ';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.executionNotes ?? "").toBe("");
    const rep = r.structure!.steps[0]!;
    expect(rep).toMatchObject({ type: "repeat", reps: 4 });
    expect(rep.children).toEqual([
      { type: "interval", distance_m: 50, target: { zone: "Z1" } },
      { type: "interval", distance_m: 25, stroke: "braza" },
      { type: "interval", distance_m: 50, target: { zone: "Z1" } },
      { type: "interval", distance_m: 25, stroke: "braza" },
      { type: "rest", duration_s: 15 },
    ]);
    expect(metros(t)).toBe(600);
  });

  it("con otras siglas detrás del guion y con espacio también", () => {
    for (const t of ['4x150/15" 50Z1-25ESP', '4x150/15" 50Z1-25 BZ', '4x150/15" 50Z1-25 DESC']) {
      expect(nado(t).status, t).toBe("parsed");
      expect(nado(t).executionNotes ?? "", t).toBe("");
      expect(metros(t), t).toBe(600);
    }
  });

  it("lo que ya se leía sigue igual: la suma exacta y el desglose escrito entero", () => {
    expect(nado('4x100/15" 50Z1-50BZ').status).toBe("parsed");
    expect(metros('4x100/15" 50Z1-50BZ')).toBe(400);
    expect(nado('4x150/15" 50Z1-25BZ-50Z1-25BZ').status).toBe("parsed");
    expect(metros('4x150/15" 50Z1-25BZ-50Z1-25BZ')).toBe(600);
  });

  it("un desglose que NO cabe exacto no se pega: la cabecera mide sola, como siempre", () => {
    // 50 + 20 = 70 no cabe en 150 ni lo completa: no se inventa nada.
    const r = nado('4x150/15" 50Z1-20BZ');
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 4 });
    expect(r.structure!.steps[0]!.children![0]).toMatchObject({ type: "interval", distance_m: 150 });
  });
});

describe("2 · «sensaciones» es su palabra: se queda literal en la nota del trozo", () => {
  it('`4x150/15" 25 sensaciones - 25 Z1` = 4 × [(25 sensaciones + 25 Z1) ×3 + 15″], leída entera', () => {
    const t = '4x150/15" 25 sensaciones - 25 Z1';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.executionNotes ?? "").toBe("");
    const rep = r.structure!.steps[0]!;
    expect(rep).toMatchObject({ type: "repeat", reps: 4 });
    const trabajo = rep.children!.filter((s) => s.type === "interval");
    expect(trabajo).toHaveLength(6);
    expect(trabajo.filter((_, i) => i % 2 === 0).every((s) => s.distance_m === 25 && s.note === "sensaciones")).toBe(true);
    expect(trabajo.filter((_, i) => i % 2 === 1).every((s) => s.distance_m === 25 && s.target?.zone === "Z1")).toBe(true);
    expect(rep.children!.at(-1)).toEqual({ type: "rest", duration_s: 15 });
    expect(metros(t)).toBe(600);
  });

  it("en singular y con tilde también", () => {
    expect(nado('4x50/15" 25 sensación - 25 Z1').status).toBe("parsed");
    expect(nado('4x50/15" 25 SENSACION - 25 Z1').status).toBe("parsed");
  });
});

describe("las otras cuatro líneas de la misma sesión, que ya salían bien, siguen igual", () => {
  it.each([
    ['8x50/10" 25PMD-25prog', 400],
    ['4x150/15" AL VML', 600],
    ['8x25/10" Prog 1-4', 200],
    ['8x50/10" 25X-25Z1', 400],
  ] as const)("%s", (t, m) => {
    expect(nado(t).status).toBe("parsed");
    expect(metros(t)).toBe(m);
  });
});
