import { describe, expect, it } from "vitest";

import { esContextoDePuerto, violacionesDeLeyDura } from "@/lib/workouts/ley-dura";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";

function ley(texto: string, d: DisciplineCode, zona: string, contexto?: string) {
  const p = parseWorkoutDescription(texto, d);
  if (!p.structure) throw new Error(`no se lee: ${texto}`);
  return violacionesDeLeyDura(p.structure, d, zona, { contextoDePuerto: esContextoDePuerto(contexto) });
}

describe("ley dura", () => {
  it("sus entrenos la cumplen", () => {
    expect(ley("16x1’ PZ4 en llano R’:1’PZ1", "ciclismo", "Z4")).toEqual([]);
    expect(ley("2x16' Z4 en llano r=4' Z1", "ciclismo", "Z4")).toEqual([]);
    expect(ley("10x2’Z4 r=1’30\"Z1", "carrera", "Z4")).toEqual([]);
    expect(ley("2x(5x300Z5 r=1’)r=5’Z1", "natacion", "Z5")).toEqual([]);
  });

  it("30 repeticiones o más: fuera", () => {
    expect(ley("30x1' Z4 r=1' Z1", "ciclismo", "Z4").join()).toMatch(/30 repeticiones/);
  });

  it("un tramo de bici·Z4 en llano por encima de su 20' cae; con puerto, no", () => {
    expect(ley("2x25' Z4 r=5' Z1", "ciclismo", "Z4").join()).toMatch(/tramo continuo de 25' en Z4/);
    expect(ley("2x25' Z4 r=5' Z1", "ciclismo", "Z4", "subiendo puerto")).toEqual([]);
  });

  it("piezas seguidas sin descanso cuentan como UN tramo", () => {
    expect(ley("6x8' PZ4", "ciclismo", "Z4").join()).toMatch(/tramo continuo de 48'/);
  });

  it("en el agua: múltiplos de 25", () => {
    expect(ley("4x110Z5 r=1'", "natacion", "Z5").join()).toMatch(/110 m no es múltiplo de 25/);
  });

  it("n = 1 con recuperación detrás: fuera", () => {
    expect(ley("1x10' Z4 r=2' Z1", "ciclismo", "Z4").join()).toMatch(/1x con recuperación/);
  });
});
