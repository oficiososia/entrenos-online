import { describe, expect, it } from "vitest";

import {
  diasDelAtleta,
  horasDelAtleta,
  horasDelBloque,
  origenDeHorasTexto,
  textoDelRango,
  type PertenenciaDiasHoras,
} from "./horas-del-bloque";

describe("horasDelBloque — las del bloque mandan; vacío = hereda la ficha", () => {
  it("el bloque con horas propias gana a la ficha", () => {
    expect(horasDelBloque(12, 8)).toEqual({ horas: 12, minimo: null, maximo: null, origen: "bloque", grupo: null });
  });

  it("el bloque sin horas hereda las de la ficha", () => {
    expect(horasDelBloque(null, 8)).toEqual({ horas: 8, minimo: null, maximo: null, origen: "atleta", grupo: null });
    expect(horasDelBloque(undefined, 8)).toEqual({ horas: 8, minimo: null, maximo: null, origen: "atleta", grupo: null });
  });

  it("nadie las declara: null, sin origen (el motor asume y avisa)", () => {
    expect(horasDelBloque(null, null)).toEqual({ horas: null, minimo: null, maximo: null, origen: null, grupo: null });
  });

  it("el 0 es un valor declarado (bloque de parada) y gana", () => {
    expect(horasDelBloque(0, 8)).toEqual({ horas: 0, minimo: null, maximo: null, origen: "bloque", grupo: null });
  });

  it("un valor roto (negativo, NaN) cuenta como no fijado y no gana", () => {
    expect(horasDelBloque(Number.NaN, 8)).toEqual({ horas: 8, minimo: null, maximo: null, origen: "atleta", grupo: null });
    expect(horasDelBloque(-3, null)).toEqual({ horas: null, minimo: null, maximo: null, origen: null, grupo: null });
  });
});

describe("horasDelBloque / diasDelAtleta — con GRUPO (quienManda: excepción → grupo → ficha)", () => {
  const ELITE = { id: "g1", nombre: "Élite", color: "azul" };
  const enGrupo = (o: Partial<PertenenciaDiasHoras["grupo"]> = {}, excepcion = false): PertenenciaDiasHoras => ({
    grupo: { ...ELITE, available_days: [1, 3, 5, 6], weekly_hours_target: 10, ...o },
    excepciones: { diasHoras: excepcion },
  });

  it("bloque → grupo → ficha: el grupo manda sobre la ficha, el bloque sobre los dos", () => {
    expect(horasDelBloque(null, 8, enGrupo())).toEqual({ horas: 10, minimo: null, maximo: null, origen: "grupo", grupo: ELITE });
    expect(horasDelBloque(14, 8, enGrupo())).toEqual({ horas: 14, minimo: null, maximo: null, origen: "bloque", grupo: ELITE });
  });

  it("con la excepción `dias_horas_propios` manda la ficha, y se dice", () => {
    expect(horasDelBloque(null, 8, enGrupo({}, true))).toEqual({ horas: 8, minimo: null, maximo: null, origen: "excepcion", grupo: ELITE });
    expect(diasDelAtleta([2, 4], enGrupo({}, true))).toEqual({ dias: [2, 4], origen: "excepcion", grupo: ELITE });
  });

  it("un grupo que no fija horas o días cae a la ficha", () => {
    expect(horasDelAtleta(8, enGrupo({ weekly_hours_target: null }))).toEqual({ horas: 8, minimo: null, maximo: null, origen: "atleta", grupo: ELITE });
    expect(diasDelAtleta([2, 4], enGrupo({ available_days: null }))).toEqual({ dias: [2, 4], origen: "atleta", grupo: ELITE });
  });

  it("días del grupo; sin grupo y sin días en la ficha, nadie los dice (el motor asume 7 y avisa)", () => {
    expect(diasDelAtleta([2, 4], enGrupo())).toEqual({ dias: [1, 3, 5, 6], origen: "grupo", grupo: ELITE });
    expect(diasDelAtleta(null, null)).toEqual({ dias: null, origen: null, grupo: null });
    expect(diasDelAtleta([], null)).toEqual({ dias: null, origen: null, grupo: null });
  });
});

describe("horasDelAtleta — referencia, mínimo y máximo se resuelven JUNTOS (16-oct)", () => {
  const ADARRAGA = { id: "g1", nombre: "Adarraga", color: "azul" };
  // La ficha de Miguel el 16-oct: 9,5 h entre 6 y 13; el grupo, 15 h.
  const MIGUEL = { weekly_hours_target: 9.5, min_weekly_hours: 6, max_weekly_hours: 13 };
  const grupo = (o: Partial<PertenenciaDiasHoras["grupo"]> = {}, excepcion = false): PertenenciaDiasHoras => ({
    grupo: { ...ADARRAGA, available_days: null, weekly_hours_target: 15, ...o },
    excepciones: { diasHoras: excepcion },
  });

  it("sin grupo: los tres de la ficha", () => {
    expect(horasDelAtleta(MIGUEL, null)).toEqual({ horas: 9.5, minimo: 6, maximo: 13, origen: "atleta", grupo: null });
  });

  it("manda el grupo: sus tres, y su rango vacío NO se rellena con el de la ficha («15 h/sem, máximo 13 h»)", () => {
    expect(horasDelAtleta(MIGUEL, grupo())).toEqual({ horas: 15, minimo: null, maximo: null, origen: "grupo", grupo: ADARRAGA });
    expect(horasDelAtleta(MIGUEL, grupo({ min_weekly_hours: 12, max_weekly_hours: 17 }))).toEqual({
      horas: 15,
      minimo: 12,
      maximo: 17,
      origen: "grupo",
      grupo: ADARRAGA,
    });
  });

  it("sin la migración (la lectura no trae el rango del grupo): el grupo manda igual, sin mínimo ni máximo", () => {
    const sinRango = { grupo: { ...ADARRAGA, available_days: null, weekly_hours_target: 15 }, excepciones: { diasHoras: false } };
    expect(horasDelAtleta(MIGUEL, sinRango)).toMatchObject({ horas: 15, minimo: null, maximo: null, origen: "grupo" });
  });

  it("excepción del atleta: los tres de SU ficha, aunque el grupo tenga rango", () => {
    expect(horasDelAtleta(MIGUEL, grupo({ min_weekly_hours: 12, max_weekly_hours: 17 }, true))).toEqual({
      horas: 9.5,
      minimo: 6,
      maximo: 13,
      origen: "excepcion",
      grupo: ADARRAGA,
    });
  });

  it("un grupo que no fija nada cae a la ficha entera", () => {
    expect(horasDelAtleta(MIGUEL, grupo({ weekly_hours_target: null }))).toEqual({
      horas: 9.5,
      minimo: 6,
      maximo: 13,
      origen: "atleta",
      grupo: ADARRAGA,
    });
  });

  it("el bloque solo cambia la referencia: el rango sigue siendo el de quien manda", () => {
    expect(horasDelBloque(18, MIGUEL, grupo({ min_weekly_hours: 12, max_weekly_hours: 17 }))).toEqual({
      horas: 18,
      minimo: 12,
      maximo: 17,
      origen: "bloque",
      grupo: ADARRAGA,
    });
    expect(horasDelBloque(11, MIGUEL, null)).toMatchObject({ horas: 11, minimo: 6, maximo: 13, origen: "bloque" });
  });

  it("un número suelto es solo la referencia (no se inventa el rango de la ficha)", () => {
    expect(horasDelAtleta(9.5, null)).toEqual({ horas: 9.5, minimo: null, maximo: null, origen: "atleta", grupo: null });
  });

  it("textos: el rango y quién decide", () => {
    expect(textoDelRango(6, 13)).toBe("6–13 h");
    expect(textoDelRango(7.5, null)).toBe("desde 7,5 h");
    expect(textoDelRango(null, 13)).toBe("hasta 13 h");
    expect(textoDelRango(null, null)).toBe("—");
    expect(origenDeHorasTexto(horasDelAtleta(MIGUEL, grupo()))).toBe("grupo Adarraga");
    expect(origenDeHorasTexto(horasDelAtleta(MIGUEL, grupo({}, true)))).toBe("excepción del atleta");
    expect(origenDeHorasTexto(horasDelAtleta(MIGUEL, null))).toBe("atleta");
  });
});
