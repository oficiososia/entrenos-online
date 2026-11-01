import { describe, expect, it } from "vitest";

import { leerTssEscrito } from "./parse-tss";

describe("leerTssEscrito", () => {
  it("el vacío quita la corrección", () => {
    expect(leerTssEscrito("")).toEqual({ tipo: "vacio" });
    expect(leerTssEscrito("   ")).toEqual({ tipo: "vacio" });
  });

  it("acepta coma y punto decimales", () => {
    expect(leerTssEscrito("50,5")).toEqual({ tipo: "numero", valor: 50.5 });
    expect(leerTssEscrito("50.5")).toEqual({ tipo: "numero", valor: 50.5 });
    expect(leerTssEscrito("0")).toEqual({ tipo: "numero", valor: 0 });
  });

  it("distingue lo que no es un número de lo que se sale del rango", () => {
    expect(leerTssEscrito("abc")).toEqual({ tipo: "invalido", motivo: "no_numero" });
    expect(leerTssEscrito("-5")).toEqual({ tipo: "invalido", motivo: "no_numero" });
    expect(leerTssEscrito("5,5,5")).toEqual({ tipo: "invalido", motivo: "no_numero" });
    expect(leerTssEscrito("2001")).toEqual({ tipo: "invalido", motivo: "fuera_de_rango" });
  });
});
