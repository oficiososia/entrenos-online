import { describe, expect, it } from "vitest";

import {
  buildLibraryContextSection,
  type LibraryCellContext,
  type LibraryChatContext,
  type LibraryGridContext,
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

/* ========================================================================== */
/* LA REJILLA — `/library/blocks/[blockId]`                                    */
/* ========================================================================== */

/**
 * SU REJILLA DE CARRERA, la del §4 de la rejilla derivada: carrera·Z4·
 * progresión·N10, con dos de sus peldaños y sus derivadas tal como las pinta la
 * pantalla, y uno de máquina.
 */
const grid: LibraryGridContext = {
  blockId: 320,
  discipline: "carrera",
  zone: "Z4",
  objectiveCode: "desarrollo_progresion",
  objectiveName: "Progresión",
  level: 10,
  name: "Progresión",
  peldanos: 4,
  plazasLibres: 6,
  topeEspina: 10,
  filas: [
    {
      peldano: 1,
      texto: "6x4’Z4 r=2’Z1",
      maquina: false,
      menos_vol: { texto: "6x3’30Z4 r=2’Z1", ref: "N8·#1" },
      menos_dens: { texto: "7x3’30Z4 r=2’Z1" },
      mas_dens: { texto: "5x5’Z4 r=2’Z1", ref: "#2" },
      mas_vol: { texto: "6x5’Z4 r=2’Z1" },
    },
    { peldano: 4, texto: "3x10’Z4 r=3’Z1", maquina: true },
  ],
};

describe("buildLibraryContextSection — rejilla abierta (grid)", () => {
  it("lleva la coordenada y sus peldaños con sus derivadas al prompt", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("REJILLA ABIERTA");
    expect(out).toContain("carrera · Z4 · Progresión (code: desarrollo_progresion) · N10");
    expect(out).toContain("bloque #320");
    expect(out).toContain("−vol · −dens · tuyo · +dens · +vol");
    expect(out).toContain(
      "#1 «6x4’Z4 r=2’Z1»: −vol 6x3’30Z4 r=2’Z1 (= N8·#1) · −dens 7x3’30Z4 r=2’Z1 (nueva) · +dens 5x5’Z4 r=2’Z1 (= #2) · +vol 6x5’Z4 r=2’Z1 (nueva)",
    );
  });

  it("marca el peldaño de máquina, y una columna vacía no se nombra", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("#4 [máquina] «3x10’Z4 r=3’Z1»");
    expect(out).not.toContain("#4 [máquina] «3x10’Z4 r=3’Z1»:");
  });

  it("dice cuántos peldaños hay y cuántos sitios quedan", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("4 peldaños de 10");
    expect(out).toContain("quedan 6 sitios libres");
  });

  it("le dice que guardar una pasa por abrir_escribir_entreno, y que él no escribe", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("abrir_escribir_entreno");
    expect(out).toContain("Tú no escribes en la rejilla");
    expect(out).not.toContain("grow_cell_matrix");
  });

  it("sin plazas libres AVISA de que una nueva solo entra sustituyendo", () => {
    const out = buildLibraryContextSection({
      ...base,
      discipline: "carrera",
      grid: { ...grid, peldanos: 10, plazasLibres: 0 },
    });
    expect(out).toContain("ya tiene sus 10 peldaños");
    expect(out).toContain("SUSTITUYENDO");
  });

  it("sirve la coordenada aunque no haya rejilla, y dice por qué", () => {
    const out = buildLibraryContextSection({
      ...base,
      discipline: "carrera",
      grid: { ...grid, filas: [], motivoSinRejilla: "este nivel no tiene ningún peldaño todavía" },
    });
    expect(out).toContain("REJILLA ABIERTA");
    expect(out).toContain("este nivel no tiene ningún peldaño todavía");
  });

  it("ignora una rejilla sin coordenada completa (viene del cliente)", () => {
    for (const roto of [
      { ...grid, blockId: 0 },
      { ...grid, zone: "" },
      { ...grid, objectiveCode: "" },
      { ...grid, level: 11 },
      { ...grid, discipline: "triatlon" as never },
    ]) {
      expect(buildLibraryContextSection({ ...base, grid: roto })).not.toContain("REJILLA ABIERTA");
    }
  });

  it("SUSTITUYE al blockDetailId mudo cuando los dos están presentes", () => {
    const out = buildLibraryContextSection({
      ...base,
      discipline: "carrera",
      blockDetailId: "320",
      grid,
    });
    expect(out).toContain("REJILLA ABIERTA");
    expect(out).not.toContain("Está abierto el detalle del bloque");
  });

  it("sin rejilla parseable, el blockDetailId sigue saliendo como antes", () => {
    const out = buildLibraryContextSection({ ...base, blockDetailId: "320" });
    expect(out).toContain("Está abierto el detalle del bloque #320");
  });

  it("va ANTES que la celda y que el entreno en conversación", () => {
    const out = buildLibraryContextSection({ ...base, grid, cell, about });
    expect(out.indexOf("REJILLA ABIERTA")).toBeLessThan(out.indexOf("CELDA ABIERTA"));
    expect(out.indexOf("CELDA ABIERTA")).toBeLessThan(out.indexOf("ENTRENO EN CONVERSACIÓN"));
  });
});
