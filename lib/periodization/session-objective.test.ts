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
