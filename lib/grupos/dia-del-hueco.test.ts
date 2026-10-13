import { describe, expect, it } from "vitest";

import { elegirDiaDelHueco } from "./dia-del-hueco";

/**
 * D8: el hueco que cae en un día que el atleta no entrena va al día que tenga
 * sentido con las reglas de colocación — NO al más cercano.
 */

describe("elegirDiaDelHueco", () => {
  it("si entrena ese día, se queda (no se mueve nada)", () => {
    expect(
      elegirDiaDelHueco({ diaDelGrupo: 2, disciplina: "carrera", zona: "Z5", diasDisponibles: [1, 2, 4], semana: [] }),
    ).toEqual({ estado: "mismo_dia", dia: 2 });
  });

  it("NO al más cercano: el miércoles (vecino) tiene otra dura → va al viernes", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 2, // martes, no entrena
      disciplina: "carrera",
      zona: "Z5",
      diasDisponibles: [3, 5, 6],
      semana: [
        { dia: 3, disciplina: "ciclismo", zona: "Z4" },
        { dia: 6, disciplina: "ciclismo", zona: "Z2" },
      ],
    });
    // miércoles (el más cercano): dos duras el mismo día; viernes: libre, sin
    // duras al lado; sábado: más lejos y ya con bici.
    expect(r).toMatchObject({ estado: "movido", dia: 5 });
    if (r.estado === "movido") {
      expect(r.porque).toMatch(/martes/);
      expect(r.porque).toMatch(/viernes/);
    }
  });

  it("no pone dos duras del mismo sistema a menos de 48 h", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 4,
      disciplina: "carrera",
      zona: "Z4",
      diasDisponibles: [2, 3, 5, 7],
      semana: [{ dia: 2, disciplina: "carrera", zona: "Z5" }],
    });
    // miércoles: carrera dura a 1 día de la del martes; viernes: a 3 días.
    expect(r).toMatchObject({ estado: "movido", dia: 5 });
  });

  it("fuerza no cae con una dura de resistencia", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 1,
      disciplina: "gimnasio",
      zona: null,
      diasDisponibles: [2, 3],
      semana: [{ dia: 2, disciplina: "carrera", zona: "Z5" }],
    });
    expect(r).toMatchObject({ estado: "movido", dia: 3 });
  });

  it("días dobles sí, triples no: evita el día que ya tiene dos", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 7,
      disciplina: "natacion",
      zona: "Z2",
      diasDisponibles: [5, 6],
      semana: [
        { dia: 6, disciplina: "ciclismo", zona: "Z2" },
        { dia: 6, disciplina: "carrera", zona: "Z1" },
      ],
    });
    expect(r).toMatchObject({ estado: "movido", dia: 5 });
  });

  it("la víspera de su carrera no recibe una dura", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 1,
      disciplina: "ciclismo",
      zona: "Z4",
      diasDisponibles: [5, 6],
      semana: [],
      diasBloqueados: [7],
      vispera: 6,
    });
    expect(r).toMatchObject({ estado: "movido", dia: 5 });
  });

  it("con todo empatado, desempata por cercanía al día del grupo", () => {
    const r = elegirDiaDelHueco({ diaDelGrupo: 4, disciplina: "natacion", zona: "Z2", diasDisponibles: [1, 5], semana: [] });
    expect(r).toMatchObject({ estado: "movido", dia: 5 });
  });

  it("sin ningún día libre esa semana: no se pone, y se dice por qué", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 2,
      disciplina: "carrera",
      zona: "Z5",
      diasDisponibles: [1, 3],
      semana: [],
      diasBloqueados: [1, 3],
    });
    expect(r.estado).toBe("sin_dia");
  });

  it("si todos chocan, elige el que menos y pide revisarlo", () => {
    const r = elegirDiaDelHueco({
      diaDelGrupo: 2,
      disciplina: "carrera",
      zona: "Z5",
      diasDisponibles: [3],
      semana: [{ dia: 3, disciplina: "ciclismo", zona: "Z5" }],
    });
    expect(r).toMatchObject({ estado: "movido", dia: 3 });
    if (r.estado === "movido") expect(r.porque).toMatch(/revísalo/);
  });

  it("es determinista", () => {
    const e = {
      diaDelGrupo: 2,
      disciplina: "carrera",
      zona: "Z5",
      diasDisponibles: [1, 3, 5, 6],
      semana: [{ dia: 3, disciplina: "ciclismo", zona: "Z4" }],
    };
    expect(elegirDiaDelHueco(e)).toEqual(elegirDiaDelHueco(e));
  });
});
