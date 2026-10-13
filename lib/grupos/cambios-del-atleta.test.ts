import { describe, expect, it } from "vitest";

import { estadoFrenteAlGrupo, fraseDeCambio, fundirCambio, nombreDeEntreno, tipoDeCambio } from "./cambios-del-atleta";

const SERIES_MARTES = { fecha: "2026-10-20", titulo: null, workoutId: 702, disciplina: "carrera", zona: "Z5" };
const RODAJE_MARTES = { fecha: "2026-10-20", titulo: null, workoutId: 261, disciplina: "carrera", zona: "Z2" };
const SERIES_JUEVES = { ...SERIES_MARTES, fecha: "2026-10-22" };

describe("la frase de un cambio individual — que se vea", () => {
  it("cambiado: lo que tenía el grupo → lo que tiene ahora", () => {
    expect(fraseDeCambio("Luis", { tipo: "cambiado", antes: SERIES_MARTES, despues: RODAJE_MARTES })).toBe(
      "Cambiado para Luis: el grupo tenía Carrera Z5 el martes → ahora Carrera Z2 el martes",
    );
  });
  it("movido: mismo entreno, otro día", () => {
    expect(fraseDeCambio("Luis", { tipo: "movido", antes: SERIES_MARTES, despues: SERIES_JUEVES })).toBe(
      "Movido para Luis: el grupo tenía Carrera Z5 el martes → ahora el jueves",
    );
  });
  it("quitado (lápida)", () => {
    expect(fraseDeCambio("Luis", { tipo: "quitado", antes: SERIES_MARTES, despues: null })).toBe(
      "Quitado para Luis: el grupo tenía Carrera Z5 el martes",
    );
  });
  it("con título, usa su título", () => {
    expect(nombreDeEntreno({ fecha: "2026-10-20", titulo: "Series 6×1000", workoutId: 1 })).toBe("Series 6×1000");
  });
});

describe("registrar sin perder lo que tenía el grupo", () => {
  it("cada gesto, su tipo", () => {
    expect(tipoDeCambio("editar")).toBe("cambiado");
    expect(tipoDeCambio("mover")).toBe("movido");
    expect(tipoDeCambio("quitar")).toBe("quitado");
  });

  it("mover y luego editar: queda «cambiado» y el ANTES sigue siendo lo del grupo", () => {
    const primero = fundirCambio(null, {
      tipo: "movido",
      antes: SERIES_MARTES,
      despues: SERIES_JUEVES,
      assignmentId: "a1",
      revisionVista: 1,
    });
    const segundo = fundirCambio(primero, {
      tipo: "cambiado",
      antes: SERIES_JUEVES, // lo que el camino de edición veía: ya movido
      despues: { ...RODAJE_MARTES, fecha: "2026-10-22" },
      assignmentId: "a1",
      revisionVista: 1,
    });
    expect(segundo.tipo).toBe("cambiado");
    expect(segundo.antes).toEqual(SERIES_MARTES);
  });

  it("quitar después de cambiar: lápida, sin fila", () => {
    const c = fundirCambio(
      { tipo: "cambiado", antes: SERIES_MARTES, despues: RODAJE_MARTES, assignmentId: "a1", revisionVista: 1 },
      { tipo: "quitado", antes: RODAJE_MARTES, despues: null, assignmentId: null, revisionVista: 2 },
    );
    expect(c).toMatchObject({ tipo: "quitado", despues: null, assignmentId: null, revisionVista: 2 });
    expect(c.antes).toEqual(SERIES_MARTES);
  });
});

describe("estadoFrenteAlGrupo", () => {
  it("sin override: del grupo; con override al día: cambiado; el grupo cambió después: conflicto", () => {
    expect(estadoFrenteAlGrupo(null, 3)).toBe("del_grupo");
    expect(estadoFrenteAlGrupo({ revisionVista: 3 }, 3)).toBe("cambiado");
    expect(estadoFrenteAlGrupo({ revisionVista: 2 }, 3)).toBe("conflicto");
  });
});
