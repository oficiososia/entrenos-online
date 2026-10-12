import { describe, expect, it } from "vitest";

import { describirNiveles, nivelesPorDisciplina } from "./niveles-por-disciplina";

describe("nivelesPorDisciplina / describirNiveles — el nivel es el N1-N10 por disciplina", () => {
  it("ordena nado → bici → carrera y acepta la relación como objeto o como array", () => {
    const niveles = nivelesPorDisciplina([
      { disciplines: { code: "carrera" }, athlete_levels: { n: 6 } },
      { disciplines: [{ code: "natacion" }], athlete_levels: [{ n: 5 }] },
      { disciplines: { code: "ciclismo" }, athlete_levels: { n: 7 } },
    ]);
    expect(niveles).toEqual([
      { disciplina: "natacion", n: 5 },
      { disciplina: "ciclismo", n: 7 },
      { disciplina: "carrera", n: 6 },
    ]);
    expect(describirNiveles(niveles)).toBe("Natación N5 · Ciclismo N7 · Carrera N6");
  });

  it("descarta filas incompletas y, sin ninguna, no inventa: null", () => {
    expect(nivelesPorDisciplina([{ disciplines: null, athlete_levels: { n: 3 } }])).toEqual([]);
    expect(nivelesPorDisciplina(null)).toEqual([]);
    expect(describirNiveles([])).toBeNull();
  });
});
