/**
 * Las respuestas del entrenador del 26-oct-2026 a las dudas de «Alternativas»
 * de natación, con SUS palabras: «vml es virajes muy largos, la X es de
 * estilos, las remadas pueden ser varios, sub ond es subacuático ondulatorio y
 * sí cuenta para apnea». El porqué está en el código que cita
 * (`vocabulario-natacion.ts`, `parser.ts`, `lib/grupos/alternativas-del-hueco.ts`).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";
import { traduceSigla } from "@/lib/workouts/vocabulario-natacion";

function hojas(steps: readonly Step[]): Step[] {
  return steps.flatMap((s) => (s.children ? hojas(s.children) : [s]));
}

describe("«vml es virajes muy largos»", () => {
  it("VML es un ejercicio suyo que se nada", () => {
    expect(traduceSigla("VML")).toEqual({ sigla: "VML", etiqueta: "virajes muy largos", clase: "ejercicio" });
  });
});

describe("«la X es de estilos»", () => {
  it("X en el glosario, solo en mayúscula (la x de «8x50» es la de las repeticiones)", () => {
    expect(traduceSigla("X")).toEqual({ sigla: "X", etiqueta: "estilos", clase: "estilo" });
    expect(traduceSigla("x")).toBeNull();
  });
  it("«25X-25Z1»: 25 a estilos y 25 en Z1 (el lector ya lo leía)", () => {
    const h = hojas(parseWorkoutDescription(`8x50/10" 25X-25Z1`, "natacion").structure!.steps);
    expect(h.filter((s) => s.type === "interval").map((s) => [s.distance_m, s.stroke ?? null, s.target?.zone ?? null])).toEqual([
      [25, "estilos", null],
      [25, null, "Z1"],
    ]);
  });
});

describe("«las remadas pueden ser varios»", () => {
  it("REM se lee con o sin material", () => {
    const h = hojas(parseWorkoutDescription(`8x100/10" br pa tubo (25 REM-25Z1)`, "natacion").structure!.steps);
    expect(h.some((s) => s.type === "interval" && s.equipment?.includes("palas"))).toBe(true);
    expect(traduceSigla("REM")?.etiqueta).toBe("remada");
  });
});
