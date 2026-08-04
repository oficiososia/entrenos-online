import { describe, expect, it } from "vitest";

import {
  buildLibraryContextSection,
  type LibraryChatContext,
} from "@/lib/ai/library-context";

const base: LibraryChatContext = {
  view: "block",
  discipline: "natacion",
};

describe("buildLibraryContextSection", () => {
  it("devuelve cadena vacía con contexto inválido", () => {
    expect(buildLibraryContextSection(null)).toBe("");
    expect(buildLibraryContextSection({})).toBe("");
    expect(buildLibraryContextSection({ view: "block" })).toBe("");
  });

  it("incluye vista y disciplina del contexto válido", () => {
    const out = buildLibraryContextSection(base);
    expect(out).toContain("CONTEXTO DE LA BIBLIOTECA");
    expect(out).toContain("code: natacion");
  });

  it("incluye la búsqueda activa cuando hay query", () => {
    const out = buildLibraryContextSection({ ...base, query: "umbral" });
    expect(out).toContain('Búsqueda activa: "umbral"');
  });

  it("emite la instrucción de mejora con el workout_id cuando improveWorkoutId está presente", () => {
    const out = buildLibraryContextSection({ ...base, improveWorkoutId: 4321 });
    expect(out).toContain("#4321");
    expect(out).toContain("vary_swim_block");
    // El id concreto debe aparecer como argumento sugerido para la tool.
    expect(out).toContain("(4321)");
  });

  it("NO emite la instrucción de mejora si improveWorkoutId no es un entero válido", () => {
    const out = buildLibraryContextSection({
      ...base,
      improveWorkoutId: Number.NaN,
    });
    expect(out).not.toContain("MEJORARLO");
  });
});

/* -------------------------------------------------------------------------- */
/* Entreno en conversación (?about=<workoutId>)                                */
/* -------------------------------------------------------------------------- */

const about = {
  workoutId: 987,
  blockId: 144,
  discipline: "natacion" as const,
  zone: "Z4",
  objectiveCode: "umbral",
  objectiveName: "Umbral",
  level: 8,
  rung: 3,
  rungCount: 10,
  text: "4x400 Z4 r=1'",
  hardness: 0.6234,
  density: 0.5,
  continuity: 0.71,
};

describe("buildLibraryContextSection — entreno en conversación", () => {
  it("lleva texto, coordenada, peldaño y métricas al prompt", () => {
    const out = buildLibraryContextSection({ ...base, about });

    expect(out).toContain("ENTRENO EN CONVERSACIÓN");
    expect(out).toContain("#987");
    expect(out).toContain("bloque #144");
    // Coordenada completa.
    expect(out).toContain("natación");
    expect(out).toContain("Z4");
    expect(out).toContain("Umbral (code: umbral)");
    expect(out).toContain("N8");
    expect(out).toContain("peldaño 3 de 10");
    // El texto del entreno, literal.
    expect(out).toContain("4x400 Z4 r=1'");
    // Métricas medidas, a 2 decimales.
    expect(out).toContain("dureza 0.62");
    expect(out).toContain("densidad 0.50");
    expect(out).toContain("continuidad 0.71");
  });

  it("le dice qué id pasar a las tools de variación y de generación", () => {
    const out = buildLibraryContextSection({ ...base, about });
    expect(out).toContain("workout_id=987");
    expect(out).toContain("based_on_workout_id=987");
    expect(out).toContain("vary_swim_block");
  });

  it("degrada con coordenada incompleta pero sigue emitiendo la sección", () => {
    const out = buildLibraryContextSection({
      ...base,
      about: { workoutId: 5, text: "10x100" },
    });
    expect(out).toContain("ENTRENO EN CONVERSACIÓN");
    expect(out).toContain("#5");
    expect(out).toContain("10x100");
    // Sin métricas no se inventa una línea de métricas.
    expect(out).not.toContain("Métricas medidas");
  });

  it("ignora un `about` sin id o sin texto (viene del cliente)", () => {
    expect(
      buildLibraryContextSection({ ...base, about: { text: "10x100" } }),
    ).not.toContain("ENTRENO EN CONVERSACIÓN");
    expect(
      buildLibraryContextSection({ ...base, about: { workoutId: 5, text: "  " } }),
    ).not.toContain("ENTRENO EN CONVERSACIÓN");
    expect(
      buildLibraryContextSection({ ...base, about: { workoutId: -3, text: "x" } }),
    ).not.toContain("ENTRENO EN CONVERSACIÓN");
    expect(
      buildLibraryContextSection({ ...base, about: "987" }),
    ).not.toContain("ENTRENO EN CONVERSACIÓN");
  });

  it("recorta un texto desmesurado en vez de meterlo entero en el prompt", () => {
    const out = buildLibraryContextSection({
      ...base,
      about: { workoutId: 1, text: "x".repeat(5000) },
    });
    expect(out).toContain("…");
    expect(out.length).toBeLessThan(3000);
  });

  it("convive con improve sin pisarlo", () => {
    const out = buildLibraryContextSection({
      ...base,
      improveWorkoutId: 4321,
      about,
    });
    expect(out).toContain("ENTRENO EN CONVERSACIÓN");
    expect(out).toContain("MEJORARLO");
    // El entreno en conversación va ANTES: es el referente de "esto".
    expect(out.indexOf("ENTRENO EN CONVERSACIÓN")).toBeLessThan(
      out.indexOf("MEJORARLO"),
    );
  });
});
