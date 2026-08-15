import { describe, expect, it } from "vitest";

import {
  buildLibraryContextSection,
  type LibraryCellContext,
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

/* -------------------------------------------------------------------------- */
/* Celda abierta (/library/celda/[disc]/[zone]/[obj])                          */
/* -------------------------------------------------------------------------- */

const cell: LibraryCellContext = {
  discipline: "natacion",
  zone: "Z4",
  objectiveCode: "desarrollo_activar",
  objectiveName: "Activar y recuperar",
  name: "Series de activación",
  levels: [
    { level: 1, text: null, rungCount: 0 },
    { level: 10, text: '16x100 Z4 r=15"', rungCount: 5, workoutId: 555 },
  ],
};

describe("buildLibraryContextSection — celda abierta (cell)", () => {
  it("lleva coordenada, nombre y los niveles (con vacíos) al prompt", () => {
    const out = buildLibraryContextSection({ ...base, cell });

    expect(out).toContain("CELDA ABIERTA");
    expect(out).toContain("natación");
    expect(out).toContain("Z4");
    expect(out).toContain("Activar y recuperar (code: desarrollo_activar)");
    expect(out).toContain("Series de activación");
    expect(out).toContain("N1: vacío");
    expect(out).toContain('N10: «16x100 Z4 r=15"» (5 peldaños) [workout_id=555]');
  });

  it("dice que use el workout_id de la celda sin inventarlo, y que asuma N10 si no da el nivel", () => {
    const out = buildLibraryContextSection({ ...base, cell });
    expect(out).toContain("nunca lo inventes");
    expect(out).toContain("asume N10");
  });

  it("ignora una celda sin niveles parseables", () => {
    const out = buildLibraryContextSection({ ...base, cell: { ...cell, levels: [] } });
    expect(out).not.toContain("CELDA ABIERTA");
  });

  it("ignora una celda con disciplina, zona u objectiveCode inválidos (viene del cliente)", () => {
    expect(
      buildLibraryContextSection({ ...base, cell: { ...cell, discipline: "esqui" } }),
    ).not.toContain("CELDA ABIERTA");
    expect(
      buildLibraryContextSection({ ...base, cell: { ...cell, zone: "" } }),
    ).not.toContain("CELDA ABIERTA");
    expect(
      buildLibraryContextSection({ ...base, cell: { ...cell, objectiveCode: "" } }),
    ).not.toContain("CELDA ABIERTA");
  });

  it("descarta niveles fuera de rango (1..10) pero conserva los válidos", () => {
    const out = buildLibraryContextSection({
      ...base,
      cell: {
        ...cell,
        levels: [...cell.levels, { level: 11, text: "no debería salir", rungCount: 1 }],
      },
    });
    expect(out).toContain("CELDA ABIERTA");
    expect(out).not.toContain("no debería salir");
  });

  it("va ANTES que el entreno en conversación (about) cuando ambos están presentes", () => {
    const out = buildLibraryContextSection({ ...base, cell, about });
    expect(out).toContain("CELDA ABIERTA");
    expect(out).toContain("ENTRENO EN CONVERSACIÓN");
    expect(out.indexOf("CELDA ABIERTA")).toBeLessThan(
      out.indexOf("ENTRENO EN CONVERSACIÓN"),
    );
  });
});
