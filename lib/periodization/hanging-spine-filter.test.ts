/**
 * REGRESIÓN del modelo de alternativas colgadas (migración 20260804193000)
 * sobre la selección de peldaños del motor:
 *
 * Una COLGADA (variationIndex null) jamás participa en la escalera — ni en el
 * paso por índice ni en el paso por dureza — aunque sea la fila más dura o la
 * más fácil de la celda. La espina del coach es la única que el plan pisa.
 *
 * `sortedRungs` (select-rung-by-hardness.ts) ya filtraba `variationIndex !=
 * null` de antes; este test lo convierte en CONTRATO para que nadie lo quite
 * al refactorizar ahora que esas filas existen de verdad.
 */
import { describe, it, expect } from "vitest";

import {
  stepLadderByIndex,
  selectRungByHardness,
  type RungLike,
} from "./select-rung-by-hardness";

interface TestRung extends RungLike {
  workoutId: number;
}

/** Espina de 4 peldaños medidos + una colgada MÁS DURA que todos. */
const SPINE: TestRung[] = [
  { workoutId: 1, variationIndex: 1, hardness: 0.1 },
  { workoutId: 2, variationIndex: 2, hardness: 0.3 },
  { workoutId: 3, variationIndex: 3, hardness: 0.5 },
  { workoutId: 4, variationIndex: 4, hardness: 0.7 },
];
const COLGADA: TestRung = { workoutId: 99, variationIndex: null, hardness: 0.95 };
const CELL = [COLGADA, ...SPINE]; // la colgada llega PRIMERA a propósito

describe("colgadas fuera de la selección del plan", () => {
  it("paso por ÍNDICE: el estreno arranca en el peldaño 1, no en la colgada", () => {
    const step = stepLadderByIndex(CELL, null, false);
    expect(step).not.toBeNull();
    expect(step!.rung.workoutId).toBe(1);
    expect(step!.weekVariationIndex).toBe(1);
  });

  it("paso por ÍNDICE: subir desde el tope se queda en la espina, nunca salta a la colgada", () => {
    const step = stepLadderByIndex(CELL, 4, false);
    expect(step!.rung.workoutId).toBe(4);
  });

  it("paso por DUREZA: la colgada no cuenta como peldaño medido ni se entrega", () => {
    const sel = selectRungByHardness({
      rungs: CELL,
      deload: false,
      phase: "peak", // ventana completa: si la colgada entrara, sería candidata
      loadWeeksInBlock: 4,
      previousVariationIndex: 4,
      previousTargetHardness: 0.7,
    });
    expect(sel).not.toBeNull();
    // Solo los 4 de la espina están medidos a ojos del motor.
    expect(sel!.measuredRungs).toBe(4);
    // Y lo entregado es SIEMPRE espina, aunque el objetivo suba.
    expect(sel!.rung.workoutId).not.toBe(99);
    expect(SPINE.map((r) => r.workoutId)).toContain(sel!.rung.workoutId);
  });

  it("paso por DUREZA: una celda cuya única fila medida es la colgada cae a índice ('sin-dureza')", () => {
    const cell: TestRung[] = [
      { workoutId: 1, variationIndex: 1, hardness: null },
      { workoutId: 2, variationIndex: 2, hardness: null },
      { workoutId: 3, variationIndex: 3, hardness: null },
      COLGADA, // la única con dureza — pero no es espina
    ];
    const sel = selectRungByHardness({
      rungs: cell,
      deload: false,
      phase: "base",
      loadWeeksInBlock: 3,
      previousVariationIndex: null,
      previousTargetHardness: null,
    });
    expect(sel).not.toBeNull();
    expect(sel!.mode).toBe("index");
    expect(sel!.reason).toBe("sin-dureza");
    expect(sel!.rung.workoutId).toBe(1);
  });
});
