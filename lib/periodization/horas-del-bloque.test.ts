import { describe, expect, it } from "vitest";

import { horasDelBloque } from "./horas-del-bloque";

describe("horasDelBloque — las del bloque mandan; vacío = hereda la ficha", () => {
  it("el bloque con horas propias gana a la ficha", () => {
    expect(horasDelBloque(12, 8)).toEqual({ horas: 12, origen: "bloque" });
  });

  it("el bloque sin horas hereda las de la ficha", () => {
    expect(horasDelBloque(null, 8)).toEqual({ horas: 8, origen: "atleta" });
    expect(horasDelBloque(undefined, 8)).toEqual({ horas: 8, origen: "atleta" });
  });

  it("nadie las declara: null, sin origen (el motor asume y avisa)", () => {
    expect(horasDelBloque(null, null)).toEqual({ horas: null, origen: null });
  });

  it("un valor roto (0, negativo, NaN) cuenta como no fijado y no gana", () => {
    expect(horasDelBloque(0, 8)).toEqual({ horas: 8, origen: "atleta" });
    expect(horasDelBloque(Number.NaN, 8)).toEqual({ horas: 8, origen: "atleta" });
    expect(horasDelBloque(-3, null)).toEqual({ horas: null, origen: null });
  });
});
