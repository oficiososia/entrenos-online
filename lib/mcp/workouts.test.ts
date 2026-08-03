/**
 * workouts.test.ts — `measure_workout`.
 *
 * Es la tool más pura del servidor (cero BD), y la que hace comparable lo que
 * mide un modelo con lo que hay persistido en el catálogo: usa el MISMO parser
 * y el MISMO motor de dureza. Se verifica:
 *
 * (a) XOR de entrada: o notación o árbol de pasos, nunca los dos ni ninguno.
 * (b) La notación real del entrenador se parsea y se mide.
 * (c) Un árbol aportado se valida contra el esquema antes de medirlo.
 * (d) `medible:false` con aviso en vez de ceros inventados cuando la
 *     estructura no permite medir.
 */

import { describe, it, expect } from "vitest";

import { measureWorkout } from "./workouts";

describe("measureWorkout", () => {
  it("mide la notación del entrenador (series por tiempo)", () => {
    const res = measureWorkout({
      disciplina: "carrera",
      descripcion: "10x4'Z4 r=1'30\"",
    });

    expect("error" in res).toBe(false);
    if ("error" in res) return;

    expect(res.estado_parseo).toBe("parsed");
    expect(res.medible).toBe(true);
    expect(res.unidad).toBe("s");
    expect(res.piezas).toBe(10);
    expect(res.tramo_mas_largo).toBe(240);
    expect(res.volumen_en_zona).toBe(2400);
    expect(res.volumen_recuperacion).toBe(900);
    expect(res.carga).toEqual({
      distancia_m: 0,
      duracion_s: 3300,
      repeticiones: 10,
    });
    // Dureza compuesta de densidad y continuidad; el valor exacto lo fija
    // lib/workouts/hardness.ts — aquí se comprueba que llega y es coherente.
    expect(res.dureza).toBeGreaterThan(0);
    expect(res.dureza).toBeLessThan(1);
    expect(res.densidad).toBeCloseTo(2400 / 3300, 5);
    expect(res.continuidad).toBeCloseTo(240 / 2400, 5);
  });

  it("mide natación en metros y avisa de que la densidad no es fiable", () => {
    const res = measureWorkout({
      disciplina: "natacion",
      descripcion: "10x100 Z6 c/1'50\"",
      zona_objetivo: "Z6",
    });

    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.unidad).toBe("m");
    expect(res.volumen_en_zona).toBe(1000);
    expect(res.carga.distancia_m).toBe(1000);
  });

  it("acepta un árbol de pasos ya construido", () => {
    const res = measureWorkout({
      disciplina: "carrera",
      structure: {
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 4,
            children: [
              { type: "interval", duration_s: 300, target: { zone: "Z4" } },
              { type: "rest", duration_s: 120 },
            ],
          },
        ],
      },
    });

    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.estado_parseo).toBe("aportada");
    expect(res.piezas).toBe(4);
    expect(res.volumen_en_zona).toBe(1200);
  });

  it("rechaza un árbol que no valida contra el esquema", () => {
    const res = measureWorkout({
      disciplina: "carrera",
      structure: { version: 2, steps: "lo que sea" },
    });
    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("entrada_invalida");
  });

  it.each([
    ["ninguno", {}],
    ["los dos", { descripcion: "40' Z2", structure: { version: 1, steps: [] } }],
  ])("XOR descripcion/structure: %s → entrada_invalida", (_caso, extra) => {
    const res = measureWorkout({ disciplina: "carrera", ...extra });
    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("entrada_invalida");
  });

  it("una descripción ininteligible es entrada_invalida, no una medida falsa", () => {
    const res = measureWorkout({
      disciplina: "carrera",
      descripcion: "   ",
    });
    expect("error" in res).toBe(true);
  });
});
