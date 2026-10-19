import { describe, it, expect } from "vitest";
import { deriveSessionObjective } from "./session-objective";

describe("deriveSessionObjective — base (Z1/Z2)", () => {
  it("Z1 no-largo = recuperación", () => {
    const o = deriveSessionObjective({ discipline: "carrera", zone: "Z1", phase: "base", levelN: 6 });
    expect(o.objectiveCode).toBe("recuperacion");
    expect(o.isLong).toBe(false);
  });

  it("Z2 no-largo = base aeróbica", () => {
    const o = deriveSessionObjective({ discipline: "ciclismo", zone: "Z2", phase: "base", levelN: 6 });
    expect(o.objectiveCode).toBe("base_aerobica");
  });

  it("la LARGA puede ser Z1 → salida_larga (corrección del entrenador)", () => {
    const o = deriveSessionObjective({ discipline: "ciclismo", zone: "Z1", phase: "base", levelN: 6, isLong: true });
    expect(o.objectiveCode).toBe("salida_larga");
    expect(o.zone).toBe("Z1");
    expect(o.label).toBe("Salida larga");
  });

  it("la LARGA en Z2 también → salida_larga", () => {
    const o = deriveSessionObjective({ discipline: "carrera", zone: "Z2", phase: "base", levelN: 6, isLong: true });
    expect(o.objectiveCode).toBe("salida_larga");
    expect(o.label).toBe("Rodaje largo");
  });

  it("la etiqueta de la larga se adapta a la disciplina", () => {
    expect(deriveSessionObjective({ discipline: "natacion", zone: "Z2", levelN: 5, isLong: true }).label).toBe("Nado largo continuo");
    expect(deriveSessionObjective({ discipline: "ciclismo", zone: "Z1", levelN: 5, isLong: true }).label).toBe("Salida larga");
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z2", levelN: 5, isLong: true }).label).toBe("Rodaje largo");
  });
});

describe("deriveSessionObjective — calidad (Z3-Z8) por fase", () => {
  it("base → Progresión (construir capacidad)", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z3", phase: "base", levelN: 6 }).objectiveCode).toBe("desarrollo_progresion");
  });
  it("build → Desarrollo", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z5", phase: "build", levelN: 6 }).objectiveCode).toBe("desarrollo_generico");
  });
  it("pico → Habilidad de mantener (ritmo de carrera)", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z6", phase: "peak", levelN: 6 }).objectiveCode).toBe("desarrollo_habilidad");
  });
  it("taper → Activar (afinar)", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z5", phase: "taper", levelN: 6 }).objectiveCode).toBe("desarrollo_activar");
  });
  it("semana REC aligera la calidad a Activar aunque la fase sea build", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z5", phase: "build", microcycleType: "REC", levelN: 6 }).objectiveCode).toBe("desarrollo_activar");
  });
  it("propaga el nivel del atleta", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z5", phase: "build", levelN: 8 }).levelN).toBe(8);
  });
});

describe("deriveSessionObjective — con la mini semana (F6: tipo y carácter)", () => {
  it("larga → salida larga en CUALQUIER disciplina, natación incluida (H1)", () => {
    const o = deriveSessionObjective({ discipline: "natacion", zone: "Z2", phase: "build", levelN: 5, tipo: "larga" });
    expect(o).toMatchObject({ objectiveCode: "salida_larga", isLong: true, baseFunction: "salida_larga", label: "Nado largo continuo" });
  });

  it("el tipo manda sobre el marcador inferido: una suave no es la larga aunque llegue marcada", () => {
    const o = deriveSessionObjective({ discipline: "ciclismo", zone: "Z2", levelN: 5, isLong: true, tipo: "suave" });
    expect(o).toMatchObject({ objectiveCode: "base_aerobica", isLong: false });
  });

  it("técnica → la función técnica (que hasta hoy nunca se producía, H12)", () => {
    const o = deriveSessionObjective({ discipline: "natacion", zone: "Z1", levelN: 5, tipo: "tecnica" });
    expect(o).toMatchObject({ objectiveCode: "tecnica", baseFunction: "tecnica", isLong: false });
  });

  it("series: el carácter de la sesión manda sobre la fase del bloque (§4.2)", () => {
    const base = deriveSessionObjective({ discipline: "ciclismo", zone: "Z4", phase: "build", levelN: 5, tipo: "series", caracter: "base" });
    const esp = deriveSessionObjective({ discipline: "ciclismo", zone: "Z4", phase: "base", levelN: 5, tipo: "series", caracter: "especifico" });
    expect(base.objectiveCode).toBe("desarrollo_progresion");
    expect(esp.objectiveCode).toBe("desarrollo_generico");
  });

  it("sin carácter, la fase del bloque; y la descarga sigue aligerando a Activar (decisión 6)", () => {
    expect(deriveSessionObjective({ discipline: "carrera", zone: "Z5", phase: "peak", levelN: 5, tipo: "series" }).objectiveCode).toBe(
      "desarrollo_habilidad",
    );
    expect(
      deriveSessionObjective({ discipline: "carrera", zone: "Z5", phase: "base", levelN: 5, tipo: "series", caracter: "base", microcycleType: "REC" })
        .objectiveCode,
    ).toBe("desarrollo_activar");
  });

  it("una larga que él puso por encima de Z2 sigue siendo SU larga, con objetivo de calidad", () => {
    const o = deriveSessionObjective({ discipline: "ciclismo", zone: "Z3", phase: "base", levelN: 5, tipo: "larga" });
    expect(o).toMatchObject({ isLong: true, objectiveCode: "desarrollo_progresion", baseFunction: null });
  });
});
