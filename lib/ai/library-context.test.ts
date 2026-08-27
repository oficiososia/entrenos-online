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
 * SU REJILLA DE CARRERA, la del defecto del 2026-08-27: carrera·Z7·desarrollo·
 * N10, con las tres columnas que él tenía en pantalla (10'30", 12', 13') y una
 * casilla suya en cada fila.
 */
const grid: LibraryGridContext = {
  blockId: 320,
  discipline: "carrera",
  zone: "Z7",
  objectiveCode: "desarrollo_activar",
  objectiveName: "Activar y recuperar",
  level: 10,
  name: "Activar y recuperar",
  unidad: "s",
  peldanos: 4,
  plazasLibres: 6,
  topeEspina: 10,
  columnas: [
    { col: 1, volumen: 630, dosis: "10'30\"", esBase: true },
    { col: 2, volumen: 720, dosis: "12'" },
    { col: 3, volumen: 780, dosis: "13'", topeDeNivel: true },
  ],
  filas: [
    { fila: 1, continuidad: 0.5, descansoRelativo: 0.25, reparto: "uniforme" },
    { fila: 2, continuidad: 0.25, descansoRelativo: 0.5, reparto: "uniforme" },
  ],
  casillas: [
    {
      fila: 1,
      col: 1,
      notacion: "2x5'15\"Z7",
      volumen: 630,
      suya: true,
      peldano: 1,
      texto: "2x5’15”Z7 r=1’Z1",
    },
    { fila: 1, col: 2, notacion: "2x6'Z7", volumen: 720, suya: false },
    { fila: 2, col: 3, notacion: "4x3'15\"Z7", volumen: 780, suya: false },
  ],
  huecos: [{ fila: 2, col: 1, motivo: "pediría trozos de 2'37\" y el más corto de esta celda es 3'", esTope: true }],
};

describe("buildLibraryContextSection — rejilla abierta (grid)", () => {
  it("lleva coordenada, columnas con su dosis, filas y casillas al prompt", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("REJILLA ABIERTA");
    expect(out).toContain("carrera · Z7 · Activar y recuperar (code: desarrollo_activar) · N10");
    expect(out).toContain("bloque #320");
    // Sus tres columnas, con la dosis escrita como él la lee.
    expect(out).toContain("c1=10'30\"");
    expect(out).toContain("c2=12'");
    expect(out).toContain("c3=13'");
    expect(out).toContain("tope del nivel");
    expect(out).toContain("f1=2 trozos");
  });

  it("marca qué casilla es un peldaño SUYO y trae su texto tal como lo escribió", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("f1c1: 2x5'15\"Z7 ← SU peldaño 1");
    expect(out).toContain("2x5’15”Z7 r=1’Z1");
    // Una casilla que la rejilla propone pero él no tiene NO se marca como suya.
    expect(out).toContain("f1c2: 2x6'Z7");
    expect(out).not.toContain("f1c2: 2x6'Z7 ← SU");
  });

  it("dice cuántos peldaños hay, cuántos sitios quedan y dónde están los huecos", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("4 peldaños de 10");
    expect(out).toContain("quedan 6 sitios libres");
    expect(out).toContain("HUECOS");
    expect(out).toContain("f2c1 (tope)");
  });

  it("le dice que la columna nueva la pide con grow_cell_matrix y ese block_id", () => {
    const out = buildLibraryContextSection({ ...base, discipline: "carrera", grid });
    expect(out).toContain("grow_cell_matrix con block_id=320");
    expect(out).toContain("confirm=false");
  });

  it("sin plazas libres AVISA de que la rejilla no puede crecer", () => {
    const out = buildLibraryContextSection({
      ...base,
      discipline: "carrera",
      grid: { ...grid, peldanos: 10, plazasLibres: 0 },
    });
    expect(out).toContain("NO PUEDE CRECER");
    expect(out).toContain("ya tiene sus 10 peldaños");
  });

  it("sirve la coordenada aunque no haya rejilla medible, y dice por qué", () => {
    const out = buildLibraryContextSection({
      ...base,
      discipline: "carrera",
      grid: {
        ...grid,
        columnas: [],
        filas: [],
        casillas: [],
        huecos: [],
        motivoSinRejilla: "no se ha podido medir el volumen en zona de la semilla",
      },
    });
    expect(out).toContain("REJILLA ABIERTA");
    expect(out).toContain("no se ha podido medir el volumen en zona de la semilla");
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
