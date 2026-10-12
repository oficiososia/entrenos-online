import { describe, expect, it } from "vitest";

import { diasDelAtleta, horasDelAtleta, horasDelBloque, type PertenenciaDiasHoras } from "./horas-del-bloque";

describe("horasDelBloque — las del bloque mandan; vacío = hereda la ficha", () => {
  it("el bloque con horas propias gana a la ficha", () => {
    expect(horasDelBloque(12, 8)).toEqual({ horas: 12, origen: "bloque", grupo: null });
  });

  it("el bloque sin horas hereda las de la ficha", () => {
    expect(horasDelBloque(null, 8)).toEqual({ horas: 8, origen: "atleta", grupo: null });
    expect(horasDelBloque(undefined, 8)).toEqual({ horas: 8, origen: "atleta", grupo: null });
  });

  it("nadie las declara: null, sin origen (el motor asume y avisa)", () => {
    expect(horasDelBloque(null, null)).toEqual({ horas: null, origen: null, grupo: null });
  });

  it("el 0 es un valor declarado (bloque de parada) y gana", () => {
    expect(horasDelBloque(0, 8)).toEqual({ horas: 0, origen: "bloque", grupo: null });
  });

  it("un valor roto (negativo, NaN) cuenta como no fijado y no gana", () => {
    expect(horasDelBloque(Number.NaN, 8)).toEqual({ horas: 8, origen: "atleta", grupo: null });
    expect(horasDelBloque(-3, null)).toEqual({ horas: null, origen: null, grupo: null });
  });
});

describe("horasDelBloque / diasDelAtleta — con GRUPO (quienManda: excepción → grupo → ficha)", () => {
  const ELITE = { id: "g1", nombre: "Élite", color: "azul" };
  const enGrupo = (o: Partial<PertenenciaDiasHoras["grupo"]> = {}, excepcion = false): PertenenciaDiasHoras => ({
    grupo: { ...ELITE, available_days: [1, 3, 5, 6], weekly_hours_target: 10, ...o },
    excepciones: { diasHoras: excepcion },
  });

  it("bloque → grupo → ficha: el grupo manda sobre la ficha, el bloque sobre los dos", () => {
    expect(horasDelBloque(null, 8, enGrupo())).toEqual({ horas: 10, origen: "grupo", grupo: ELITE });
    expect(horasDelBloque(14, 8, enGrupo())).toEqual({ horas: 14, origen: "bloque", grupo: ELITE });
  });

  it("con la excepción `dias_horas_propios` manda la ficha, y se dice", () => {
    expect(horasDelBloque(null, 8, enGrupo({}, true))).toEqual({ horas: 8, origen: "excepcion", grupo: ELITE });
    expect(diasDelAtleta([2, 4], enGrupo({}, true))).toEqual({ dias: [2, 4], origen: "excepcion", grupo: ELITE });
  });

  it("un grupo que no fija horas o días cae a la ficha", () => {
    expect(horasDelAtleta(8, enGrupo({ weekly_hours_target: null }))).toEqual({ horas: 8, origen: "atleta", grupo: ELITE });
    expect(diasDelAtleta([2, 4], enGrupo({ available_days: null }))).toEqual({ dias: [2, 4], origen: "atleta", grupo: ELITE });
  });

  it("días del grupo; sin grupo y sin días en la ficha, nadie los dice (el motor asume 7 y avisa)", () => {
    expect(diasDelAtleta([2, 4], enGrupo())).toEqual({ dias: [1, 3, 5, 6], origen: "grupo", grupo: ELITE });
    expect(diasDelAtleta(null, null)).toEqual({ dias: null, origen: null, grupo: null });
    expect(diasDelAtleta([], null)).toEqual({ dias: null, origen: null, grupo: null });
  });
});
