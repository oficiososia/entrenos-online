import { describe, expect, it } from "vitest";

import { ajusteDelNivel, conAjusteDelNivel, leerAjustesPorNivel, limpiarAjuste, mismosAjustes, nivelesAjustados } from "./ajustes-por-nivel";

/** Lo que el entrenador corrige a UN nivel de un hueco del grupo: leerlo, ponerlo y quitarlo. */
describe("ajustes por nivel", () => {
  it("lee lo guardado y tira lo que no se entiende (niveles fuera de 1-10, vacíos, negativos)", () => {
    expect(
      leerAjustesPorNivel({ "3": { workoutId: 301 }, "11": { workoutId: 1 }, x: { duracionS: 1 }, "4": {}, "5": { duracionS: -3, distanciaM: "7000" } }),
    ).toEqual({ "3": { workoutId: 301 }, "5": { distanciaM: 7000 } });
    expect(leerAjustesPorNivel(null)).toBeNull();
    expect(leerAjustesPorNivel([1, 2])).toBeNull();
    expect(leerAjustesPorNivel({ "4": {} })).toBeNull();
  });

  it("con entreno no lleva texto (manda el entreno)", () => {
    expect(limpiarAjuste({ workoutId: 9, titulo: "40' Z1" })).toEqual({ workoutId: 9 });
    expect(limpiarAjuste({ titulo: "  40' Z1 " })).toEqual({ titulo: "40' Z1" });
  });

  it("poner y quitar el de un nivel; sin ninguno, null", () => {
    const a = conAjusteDelNivel(null, 4, { duracionS: 2400 });
    expect(a).toEqual({ "4": { duracionS: 2400 } });
    const b = conAjusteDelNivel(a, 6, { workoutId: 12 });
    expect(nivelesAjustados(b)).toEqual([4, 6]);
    expect(ajusteDelNivel(b, 6)).toEqual({ workoutId: 12 });
    expect(ajusteDelNivel(b, 5)).toBeNull();
    expect(conAjusteDelNivel(conAjusteDelNivel(b, 4, null), 6, {})).toBeNull();
  });

  it("compara sin mirar el orden de las claves", () => {
    expect(mismosAjustes({ "4": { duracionS: 1 }, "6": { workoutId: 2 } }, { "6": { workoutId: 2 }, "4": { duracionS: 1 } })).toBe(true);
    expect(mismosAjustes(null, {})).toBe(true);
    expect(mismosAjustes({ "4": { duracionS: 1 } }, { "4": { duracionS: 2 } })).toBe(false);
  });
});
