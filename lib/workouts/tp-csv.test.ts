import { describe, expect, it } from "vitest";

import { parseCsv } from "./tp-csv";

describe("parseCsv — el lector de CSV de TrainingPeaks", () => {
  it("separa por comas y trocea por líneas", () => {
    expect(parseCsv("a,b,c\n1,2,3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("una coma dentro de comillas no separa", () => {
    expect(parseCsv(`Title,Desc\n"Rodaje, suave","5x(1', 2')"`)).toEqual([
      ["Title", "Desc"],
      ["Rodaje, suave", "5x(1', 2')"],
    ]);
  });

  it("un salto de línea dentro de comillas es del campo, no de la fila", () => {
    expect(parseCsv('Title,Desc\nNado,"200 libre\n4x50\n100 suave"\nBici,"60\'"')).toEqual([
      ["Title", "Desc"],
      ["Nado", "200 libre\n4x50\n100 suave"],
      ["Bici", "60'"],
    ]);
  });

  it("las comillas dobladas dentro de comillas son una comilla", () => {
    expect(parseCsv('a,b\n"dijo ""vamos""",x')).toEqual([
      ["a", "b"],
      ['dijo "vamos"', "x"],
    ]);
  });

  it("CRLF: ni el \\r se queda en la última celda ni se parte la fila", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("CRLF dentro de comillas: el texto del campo se conserva TAL CUAL (su texto no se toca)", () => {
    expect(parseCsv('a,b\r\n"uno\r\ndos",x\r\n')).toEqual([
      ["a", "b"],
      ["uno\r\ndos", "x"],
    ]);
  });

  it("un BOM al principio no se pega a la primera cabecera", () => {
    const filas = parseCsv("﻿Title,WorkoutType\nX,Bike");
    expect(filas[0]).toEqual(["Title", "WorkoutType"]);
  });

  it("las celdas vacías cuentan: una fila con huecos conserva sus columnas", () => {
    expect(parseCsv("a,b,c\n1,,3\n,,\n")).toEqual([
      ["a", "b", "c"],
      ["1", "", "3"],
    ]);
  });

  it("las filas en blanco se descartan", () => {
    expect(parseCsv("a,b\n\n1,2\n\n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("sin salto de línea final, la última fila sale igual", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("por defecto el tabulador también separa (el pegado desde una hoja)", () => {
    expect(parseCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("con { separadores: ',' } un tabulador suelto NO separa (el workouts.csv real)", () => {
    expect(parseCsv("Title,Desc\nNado\tmaster,x", { separadores: "," })).toEqual([
      ["Title", "Desc"],
      ["Nado\tmaster", "x"],
    ]);
  });

  it("texto vacío: ninguna fila", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("\n\r\n")).toEqual([]);
  });
});
