import { describe, expect, it } from "vitest";

import { alternarZonaDeFoco, textoDeZonasDeFoco, zonaDeFoco, zonaDeFocoAColumna, zonasDeFoco } from "./zonas-de-foco";

describe("la zona de foco: una o varias", () => {
  it("lee cualquier forma (una, lista, texto de la columna) como lista limpia y ordenada", () => {
    expect(zonasDeFoco("Z5")).toEqual(["Z5"]);
    expect(zonasDeFoco(["Z7", "Z5", "Z7"])).toEqual(["Z5", "Z7"]);
    expect(zonasDeFoco("Z7,Z5")).toEqual(["Z5", "Z7"]);
    expect(zonasDeFoco("Z5,Z9, Z2")).toEqual(["Z2", "Z5"]);
    expect(zonasDeFoco(null)).toEqual([]);
    expect(zonasDeFoco(undefined)).toEqual([]);
    expect(zonasDeFoco([])).toEqual([]);
    expect(zonasDeFoco(5)).toEqual([]);
  });

  it("se guarda como siempre si es una (texto) y como lista si son varias", () => {
    expect(zonaDeFoco(["Z5"])).toBe("Z5");
    expect(zonaDeFoco("Z5")).toBe("Z5");
    expect(zonaDeFoco(["Z7", "Z5"])).toEqual(["Z5", "Z7"]);
    expect(zonaDeFoco([])).toBeNull();
    expect(zonaDeFoco(null)).toBeNull();
  });

  it("tocar una zona la añade o la quita", () => {
    expect(alternarZonaDeFoco(null, "Z5")).toBe("Z5");
    expect(alternarZonaDeFoco("Z5", "Z7")).toEqual(["Z5", "Z7"]);
    expect(alternarZonaDeFoco(["Z5", "Z7"], "Z3")).toEqual(["Z3", "Z5", "Z7"]);
    expect(alternarZonaDeFoco(["Z5", "Z7"], "Z5")).toBe("Z7");
    expect(alternarZonaDeFoco("Z7", "Z7")).toBeNull();
  });

  it("se lee «Z5 + Z7» y se guarda en la columna «Z5,Z7»", () => {
    expect(textoDeZonasDeFoco(["Z7", "Z5"])).toBe("Z5 + Z7");
    expect(textoDeZonasDeFoco("Z4")).toBe("Z4");
    expect(textoDeZonasDeFoco(null)).toBeNull();
    expect(zonaDeFocoAColumna(["Z5", "Z7"])).toBe("Z5,Z7");
    expect(zonaDeFocoAColumna("Z5")).toBe("Z5");
    expect(zonaDeFocoAColumna([])).toBeNull();
  });
});
