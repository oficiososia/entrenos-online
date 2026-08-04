/**
 * Lógica pura de las alternativas colgadas (lib/library/hanging-alternatives.ts).
 *
 * Lo que se clava aquí es el CONTRATO del modelo "abrir el número":
 *  1. La espina son SOLO los peldaños con índice — una colgada jamás se cuela
 *     como peldaño (ni ordenándose "primero" por null).
 *  2. "Esto es Nx": el cuadre ±5% con la celda hermana respeta unidad, excluye
 *     el propio nivel y elige el nivel que MEJOR cuadra.
 *  3. La promoción con intercambio produce los UPDATEs en el orden que exige
 *     el UNIQUE(block_id, variation_index): el desplazado suelta el índice
 *     ANTES de que el promovido lo tome, y queda colgado DEL promovido.
 *  4. El detector de "migración sin aplicar" distingue el candado NOT NULL
 *     (degradar a propuesta) de un conflicto real (23505 → error de verdad).
 */
import { describe, it, expect } from "vitest";

import {
  splitSpineAndHanging,
  groupHangingByParent,
  findSiblingLevelByVolume,
  planPromotion,
  isHangingModelUnavailableError,
} from "./hanging-alternatives";

/* -------------------------------------------------------------------------- */
/* splitSpineAndHanging                                                        */
/* -------------------------------------------------------------------------- */

describe("splitSpineAndHanging — la espina es solo lo indexado", () => {
  it("una colgada (índice null) no entra en la espina aunque llegue primera", () => {
    const rows = [
      { id: 99, variation_index: null, parent_workout_id: 2 }, // colgada, primera en el array
      { id: 3, variation_index: 3, parent_workout_id: null },
      { id: 1, variation_index: 1, parent_workout_id: null },
      { id: 2, variation_index: 2, parent_workout_id: null },
    ];
    const { spine, hanging } = splitSpineAndHanging(rows);
    expect(spine.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(hanging.map((r) => r.id)).toEqual([99]);
  });

  it("la espina queda ordenada por índice (desempate por id)", () => {
    const rows = [
      { id: 20, variation_index: 2, parent_workout_id: null },
      { id: 10, variation_index: 1, parent_workout_id: null },
      { id: 21, variation_index: 2, parent_workout_id: null },
    ];
    const { spine } = splitSpineAndHanging(rows);
    expect(spine.map((r) => r.id)).toEqual([10, 20, 21]);
  });

  it("una fila rota (índice null SIN semilla) se descarta: ni espina ni colgada", () => {
    const rows = [
      { id: 1, variation_index: 1, parent_workout_id: null },
      { id: 66, variation_index: null, parent_workout_id: null }, // imposible con el CHECK, defensivo
    ];
    const { spine, hanging } = splitSpineAndHanging(rows);
    expect(spine.map((r) => r.id)).toEqual([1]);
    expect(hanging).toEqual([]);
  });

  it("agrupa colgadas por su peldaño semilla", () => {
    const rows = [
      { id: 91, variation_index: null, parent_workout_id: 1 },
      { id: 92, variation_index: null, parent_workout_id: 3 },
      { id: 93, variation_index: null, parent_workout_id: 1 },
    ];
    const byParent = groupHangingByParent(rows);
    expect(byParent.get(1)?.map((r) => r.id)).toEqual([91, 93]);
    expect(byParent.get(3)?.map((r) => r.id)).toEqual([92]);
    expect(byParent.has(2)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* findSiblingLevelByVolume                                                    */
/* -------------------------------------------------------------------------- */

describe("findSiblingLevelByVolume — el aviso 'esto es Nx'", () => {
  const siblings = [
    { block_id: 80, level_n: 8, zone_volume_seconds: null, zone_volume_meters: 19000 },
    { block_id: 90, level_n: 9, zone_volume_seconds: null, zone_volume_meters: 21500 },
    { block_id: 100, level_n: 10, zone_volume_seconds: null, zone_volume_meters: 24000 },
  ];

  it("la colgada de 21.600 m del mock cuadra con N9 (21.500 ±5%)", () => {
    const match = findSiblingLevelByVolume({ amount: 21600, unit: "m" }, siblings, 8);
    expect(match).not.toBeNull();
    expect(match!.level_n).toBe(9);
    expect(match!.block_id).toBe(90);
  });

  it("excluye el propio nivel aunque sea el que mejor cuadra", () => {
    const match = findSiblingLevelByVolume({ amount: 19000, unit: "m" }, siblings, 8);
    expect(match).toBeNull(); // 19.000 solo cuadra con N8, que es el nivel actual
  });

  it("fuera de tolerancia (±5%) no hay aviso", () => {
    const match = findSiblingLevelByVolume({ amount: 20400, unit: "m" }, siblings, 8);
    // 20.400 está a 5,4% de 21.500 y a 7,4% de 19.000 → nada cuadra.
    expect(match).toBeNull();
  });

  it("la unidad manda: medida en segundos no se compara con metros", () => {
    const match = findSiblingLevelByVolume({ amount: 21500, unit: "s" }, siblings, 8);
    expect(match).toBeNull(); // las hermanas solo tienen zone_volume_meters
  });

  it("con varios niveles en tolerancia gana el de menor desvío relativo", () => {
    const tight = [
      { block_id: 90, level_n: 9, zone_volume_seconds: null, zone_volume_meters: 21000 },
      { block_id: 100, level_n: 10, zone_volume_seconds: null, zone_volume_meters: 21600 },
    ];
    const match = findSiblingLevelByVolume({ amount: 21600, unit: "m" }, tight, 8);
    expect(match!.level_n).toBe(10); // clavado (0%) frente a 2,9%
  });
});

/* -------------------------------------------------------------------------- */
/* planPromotion                                                               */
/* -------------------------------------------------------------------------- */

describe("planPromotion — hueco libre o intercambio", () => {
  const spine = [
    { id: 1, variation_index: 1 },
    { id: 2, variation_index: 2 },
    { id: 3, variation_index: 3 },
  ];

  it("a hueco libre: un solo UPDATE, sin desplazado", () => {
    const plan = planPromotion({ hangingWorkoutId: 99, targetIndex: 7, spine });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.displaced_workout_id).toBeNull();
    expect(plan.steps).toEqual([
      { workout_id: 99, set: { variation_index: 7 } },
    ]);
  });

  it("a hueco ocupado: INTERCAMBIO en el orden que exige el UNIQUE", () => {
    const plan = planPromotion({ hangingWorkoutId: 99, targetIndex: 2, spine });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.displaced_workout_id).toBe(2);
    // 1º el desplazado suelta el índice y pasa a colgada DEL promovido;
    // 2º el promovido toma el índice. Al revés, el UNIQUE lo rechaza.
    expect(plan.steps).toEqual([
      { workout_id: 2, set: { variation_index: null, parent_workout_id: 99 } },
      { workout_id: 99, set: { variation_index: 2 } },
    ]);
  });

  it("índice fuera de 1..10 (o no entero) → error legible", () => {
    for (const bad of [0, 11, 2.5, NaN]) {
      const plan = planPromotion({ hangingWorkoutId: 99, targetIndex: bad, spine });
      expect(plan.ok).toBe(false);
    }
  });

  it("promocionar algo que YA es espina → error (no hay nada que promocionar)", () => {
    const plan = planPromotion({ hangingWorkoutId: 2, targetIndex: 5, spine });
    expect(plan.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* isHangingModelUnavailableError                                              */
/* -------------------------------------------------------------------------- */

describe("isHangingModelUnavailableError — degradar solo cuando ES la migración", () => {
  it("23502 sobre variation_index (candado NOT NULL) → true", () => {
    expect(
      isHangingModelUnavailableError({
        code: "23502",
        message: 'null value in column "variation_index" of relation "workouts" violates not-null constraint',
      }),
    ).toBe(true);
  });

  it("23502 sobre OTRA columna → false (ese error es real)", () => {
    expect(
      isHangingModelUnavailableError({
        code: "23502",
        message: 'null value in column "description" violates not-null constraint',
      }),
    ).toBe(false);
  });

  it("23514 de un CHECK sobre variation → true", () => {
    expect(
      isHangingModelUnavailableError({
        code: "23514",
        message: 'new row violates check constraint "workouts_variation_index_check"',
      }),
    ).toBe(true);
  });

  it("42703/42P01 defensivos → true", () => {
    expect(isHangingModelUnavailableError({ code: "42703", message: "x" })).toBe(true);
    expect(isHangingModelUnavailableError({ code: "42P01", message: "x" })).toBe(true);
  });

  it("23505 (conflicto de UNIQUE) → false: es un conflicto real, no falta de migración", () => {
    expect(
      isHangingModelUnavailableError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "workouts_block_id_variation_index_key"',
      }),
    ).toBe(false);
  });

  it("null/undefined → false", () => {
    expect(isHangingModelUnavailableError(null)).toBe(false);
    expect(isHangingModelUnavailableError(undefined)).toBe(false);
  });
});
