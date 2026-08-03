import { describe, expect, it } from "vitest";

import { workoutDisplayTitle } from "@/lib/workouts/workout-title";

describe("workoutDisplayTitle", () => {
  it("compone disciplina · objetivo · descripción", () => {
    expect(
      workoutDisplayTitle({
        disciplineCode: "ciclismo",
        objectiveName: "Desarrollo",
        description: "8x(60\"Z6 r’:60\"Z1 + 40\"Z7) R’:3’Z1",
      }),
    ).toBe("Ciclismo · Desarrollo · 8x(60\"Z6 r’:60\"Z1 + 40\"Z7) R’:3’Z1");
  });

  it("distingue dos entrenos del mismo bloque (el problema que resuelve)", () => {
    const a = workoutDisplayTitle({
      disciplineCode: "ciclismo",
      objectiveName: "Desarrollo",
      description: "76' continuo Z1",
    });
    const b = workoutDisplayTitle({
      disciplineCode: "ciclismo",
      objectiveName: "Desarrollo",
      description: "151' continuo Z2",
    });
    expect(a).not.toBe(b);
  });

  it("colapsa descripciones multilínea a una sola línea", () => {
    expect(
      workoutDisplayTitle({
        disciplineCode: "carrera",
        objectiveName: null,
        description: "Calentamiento 10'\n\n4x1000 Z4\n  r: 2'",
      }),
    ).toBe("Carrera · Calentamiento 10' 4x1000 Z4 r: 2'");
  });

  it("recorta por el último espacio y marca el corte", () => {
    const title = workoutDisplayTitle({
      disciplineCode: "natacion",
      objectiveName: "Técnica",
      description:
        "400 crol suave + 8x50 punto muerto con palas + 6x100 progresivos + 200 espalda",
    });
    expect(title).toBe(
      "Natación · Técnica · 400 crol suave + 8x50 punto muerto con palas + 6x100…",
    );
    // No parte una palabra por la mitad.
    expect(title).not.toContain("progres…");
  });

  it("corta en seco una serie larguísima sin espacios", () => {
    const title = workoutDisplayTitle({
      disciplineCode: "natacion",
      objectiveName: null,
      description:
        "4x(100+200+300+400+500+600+700+800+900+1000+1100+1200+1300+1400)Z3",
    });
    expect(title?.endsWith("…")).toBe(true);
    expect(title!.length).toBeLessThanOrEqual("Natación · ".length + 61);
  });

  it("funciona sin objetivo y sin disciplina", () => {
    expect(
      workoutDisplayTitle({
        disciplineCode: "",
        objectiveName: null,
        description: "3 x 8 (20) ~65% 1RM. R:1m30",
      }),
    ).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
  });

  it("sigue funcionando sin descripción (solo objetivo)", () => {
    expect(
      workoutDisplayTitle({
        disciplineCode: "carrera",
        objectiveName: "Mantenimiento",
        description: null,
      }),
    ).toBe("Carrera · Mantenimiento");
  });

  it("devuelve null cuando no hay nada con lo que titular", () => {
    expect(
      workoutDisplayTitle({
        disciplineCode: "carrera",
        objectiveName: null,
        description: "   ",
      }),
    ).toBeNull();
  });
});
