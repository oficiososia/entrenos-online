import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { alinearEstructuraAPiscina, distanciasDeLaEstructura, violacionesDeLaPiscina } from "./piscina";

const estructura = (texto: string) => parseWorkoutDescription(texto, "natacion").structure!;

describe("la piscina de 50 sobre una estructura", () => {
  it("lleva a 50 todo lo que no lo es, repeticiones anidadas incluidas, sin bajar de un largo", () => {
    const e = estructura("4x25Z1 + 8x75Z2 r=15 + 6x125Z4 r=20 + 25Z1");
    const { steps, movidas } = alinearEstructuraAPiscina(e.steps, 50);
    const d = distanciasDeLaEstructura(steps);
    expect(d.every((x) => x % 50 === 0), d.join(",")).toBe(true);
    expect(Math.min(...d)).toBeGreaterThanOrEqual(50);
    expect(movidas.length).toBeGreaterThan(0);
  });

  it("no toca la estructura de origen (devuelve pasos nuevos)", () => {
    const e = estructura("4x25Z1");
    const antes = JSON.stringify(e.steps);
    alinearEstructuraAPiscina(e.steps, 50);
    expect(JSON.stringify(e.steps)).toBe(antes);
  });

  it("con piscina de 25 (o sin ella) no mueve nada", () => {
    const e = estructura("4x25Z1 + 8x75Z2 r=15");
    expect(alinearEstructuraAPiscina(e.steps, 25).movidas).toEqual([]);
    expect(alinearEstructuraAPiscina(e.steps, null).movidas).toEqual([]);
  });

  it("violacionesDeLaPiscina: dice las que no son de 50 y solo con piscina de 50", () => {
    const e = estructura("4x25Z1 + 8x100Z4 r=20");
    expect(violacionesDeLaPiscina(e, 50).join(" ")).toMatch(/25/);
    expect(violacionesDeLaPiscina(e, 25)).toEqual([]);
    const alineada = { ...e, steps: alinearEstructuraAPiscina(e.steps, 50).steps };
    expect(violacionesDeLaPiscina(alineada, 50)).toEqual([]);
  });
});
