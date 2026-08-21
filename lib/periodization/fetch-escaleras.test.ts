import { describe, expect, it } from "vitest";

import { agruparEscaleras } from "./fetch-escaleras";

/**
 * El reparto de filas crudas en escaleras. Lo que se protege aquí es que una
 * COPIA PROPIA del coach no se cuele como peldaño: vive en el MISMO bloque con
 * `variation_index = max+1`, así que sin esta separación una celda de un solo
 * peldaño más una copia se leería como "2 peldaños" — y taparía exactamente el
 * hueco que la vista existe para enseñar.
 */

function fila(over: Partial<Parameters<typeof agruparEscaleras>[0][number]> = {}) {
  return {
    id: 1,
    block_id: 10,
    variation_index: 1,
    hardness: 0.2,
    description: "10x400",
    source: null,
    parent_workout_id: null,
    ...over,
  };
}

describe("agruparEscaleras", () => {
  it("agrupa por block_id y ordena por variation_index", () => {
    const mapa = agruparEscaleras([
      fila({ id: 3, block_id: 10, variation_index: 5 }),
      fila({ id: 1, block_id: 10, variation_index: 1 }),
      fila({ id: 9, block_id: 20, variation_index: 2 }),
    ]);
    expect([...mapa.keys()].sort()).toEqual([10, 20]);
    expect(mapa.get(10)!.peldanos.map((p) => p.workoutId)).toEqual([1, 3]);
  });

  it("las copias propias del coach NO cuentan como peldaños", () => {
    const mapa = agruparEscaleras([
      fila({ id: 1, variation_index: 1 }),
      fila({ id: 99, variation_index: 2, source: "coach_authored", parent_workout_id: 1 }),
    ]);
    const celda = mapa.get(10)!;
    expect(celda.peldanos).toHaveLength(1);
    expect(celda.copias).toEqual([{ workoutId: 99, parentWorkoutId: 1 }]);
  });

  it("tolera el valor heredado 'coach' del linaje viejo", () => {
    const mapa = agruparEscaleras([
      fila({ id: 1, variation_index: 1 }),
      fila({ id: 98, variation_index: 2, source: "coach", parent_workout_id: 1 }),
    ]);
    expect(mapa.get(10)!.peldanos).toHaveLength(1);
  });

  it("una variación de biblioteca SÍ es un peldaño (no lleva parent_workout_id)", () => {
    const mapa = agruparEscaleras([
      fila({ id: 1, variation_index: 1 }),
      fila({ id: 2, variation_index: 2, source: "llm_variation" }),
    ]);
    expect(mapa.get(10)!.peldanos).toHaveLength(2);
  });

  it("una fila sin variation_index no entra en la escalera", () => {
    const mapa = agruparEscaleras([fila({ id: 1, variation_index: null })]);
    expect(mapa.size).toBe(0);
  });
});
