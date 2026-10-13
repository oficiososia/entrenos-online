import { describe, expect, it } from "vitest";

import { huecoComoSesion, nivelDeReferencia } from "./sugeridor-del-grupo";

describe("el nivel de referencia del grupo (con el que sugiere el «＋»)", () => {
  it("la mediana de sus atletas; sin ninguno, el 6 del motor", () => {
    expect(nivelDeReferencia([4, 7, 5])).toBe(5);
    expect(nivelDeReferencia([4, 7])).toBe(6);
    expect(nivelDeReferencia([])).toBe(6);
  });
});

describe("un hueco como sesión puesta (lo que el sugeridor ya sabe leer)", () => {
  it("su fecha sale de la semana y el día; la fuerza en texto libre se reconoce", () => {
    const base = {
      id: "h1",
      microcycleId: "s1",
      weekStart: "2026-10-19",
      dia: 3,
      orden: 0,
      hora: null,
      zona: null,
      familyId: null,
      peldano: null,
      nivelRef: null,
      fijado: true,
      notas: null,
      revision: 1,
      borrado: false,
    };
    expect(huecoComoSesion({ ...base, disciplina: "gimnasio", workoutId: null, titulo: "Fuerza A" }, null)).toMatchObject({
      fecha: "2026-10-21",
      esFuerza: true,
      titulo: "Fuerza A",
    });
    expect(huecoComoSesion({ ...base, disciplina: "carrera", workoutId: 7, titulo: null, zona: "Z5" }, "Series")).toMatchObject({
      esFuerza: false,
      workoutId: 7,
      titulo: "Series",
    });
  });
});
