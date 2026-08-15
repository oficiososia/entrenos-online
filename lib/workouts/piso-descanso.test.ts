import { describe, it, expect } from "vitest";

import { readComposition } from "@/lib/workouts/composition";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  partesBajoPiso,
  pisoDescansoDeCelda,
  salidasBajoPiso,
} from "@/lib/workouts/piso-descanso";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

function comp(texto: string, zona: string) {
  const p = parseWorkoutDescription(texto, "natacion");
  expect(p.status).toBe("parsed");
  expect(isValidStructure(p.structure)).toBe(true);
  const c = readComposition(p.structure as WorkoutStructure, zona);
  expect(c).not.toBeNull();
  return c!;
}

/**
 * LA MITAD CIEGA DEL PISO, cerrada. El caso es literal del escéptico del
 * 2026-08-15: `10x100Z3 c/55"` pasaba con cero violaciones y cero avisos, con
 * descanso real NEGATIVO — el piso solo miraba `r=` y el prompt del generador
 * autoriza expresamente escribir toda la matriz con `c/`.
 */
describe("salidasBajoPiso — la salida ya no es invisible", () => {
  it("caza el caso del escéptico: `10x100Z3 c/55\"` con ritmo conocido", () => {
    // A 90 s/100, nadar 100 m cuesta 90 s: una salida de 55" deja −35 s de
    // descanso. Antes: cero avisos. Ahora: violación con la cuenta dentro.
    const r = salidasBajoPiso(comp(`10x100Z3 c/55"`, "Z3"), "natacion", "Z3", 90);
    expect(r.violaciones).toHaveLength(1);
    expect(r.violaciones[0]!.check.verdict).toBe("below_floor");
    expect(r.violaciones[0]!.check.restS).toBeLessThan(0);
    expect(r.sinRitmo).toBe(false);
  });

  it("SIN ritmo no aprueba: declara que no pudo comprobar", () => {
    // `unknown` nunca es `ok` — un guardarraíl que aprueba por defecto es peor
    // que ninguno (doctrina de session-validity, y de este repo entero).
    const r = salidasBajoPiso(comp(`10x100Z3 c/55"`, "Z3"), "natacion", "Z3", null);
    expect(r.violaciones).toHaveLength(0);
    expect(r.sinRitmo).toBe(true);
  });

  it("una salida holgada pasa limpia, con ritmo", () => {
    // c/2'30" = 150 s − 90 s de nado = 60 s de descanso: muy por encima del piso.
    const r = salidasBajoPiso(comp(`10x100Z3 c/2'30"`, "Z3"), "natacion", "Z3", 90);
    expect(r.violaciones).toHaveLength(0);
    expect(r.sinRitmo).toBe(false);
  });

  it("un entreno sin salidas no dice nada — ni violación ni sinRitmo", () => {
    const r = salidasBajoPiso(comp(`10x100Z3 r=20"`, "Z3"), "natacion", "Z3", null);
    expect(r.violaciones).toHaveLength(0);
    expect(r.sinRitmo).toBe(false);
  });

  it("fuera de natación no hay piso y no se inventa uno", () => {
    // El piso es de natación; para bici/carrera no hay número investigado.
    expect(pisoDescansoDeCelda("ciclismo", "Z4")).toBeNull();
    const r = salidasBajoPiso(comp(`10x100Z3 c/55"`, "Z3"), "ciclismo", "Z3", 90);
    expect(r.violaciones).toHaveLength(0);
    expect(r.sinRitmo).toBe(false);
  });
});

describe("las dos notaciones, juntas", () => {
  it("`r=` y `c/` se comprueban cada una por su camino", () => {
    // Parte 1 con recupero por debajo del piso de Z3 (10"), parte 2 con salida
    // imposible. Las dos tienen que salir, cada una por su detector.
    const c = comp(`4x100Z3 r=8" · R=100Z1 · 4x100Z3 c/55"`, "Z3");
    const piso = pisoDescansoDeCelda("natacion", "Z3")!;
    expect(partesBajoPiso(c, piso).length).toBeGreaterThanOrEqual(1);
    const salidas = salidasBajoPiso(c, "natacion", "Z3", 90);
    expect(salidas.violaciones.length).toBeGreaterThanOrEqual(1);
  });
});
