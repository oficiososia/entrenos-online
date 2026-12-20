import { describe, expect, it } from "vitest";

import { filtroDelMapa, hayFiltro, hrefDelFiltro, SIN_FILTRO } from "@/lib/library/filtro-del-mapa";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";

describe("filtroDelMapa", () => {
  it("lee zona, objetivo y revisar de la dirección", () => {
    const obj = SCAFFOLD_OBJECTIVES[0]!.code;
    expect(filtroDelMapa({ zona: "z4", objetivo: obj, revisar: "1" })).toEqual({ zona: "Z4", objetivo: obj, revisar: true });
  });
  it("lo que no es del scaffold se ignora", () => {
    expect(filtroDelMapa({ zona: "Z9", objetivo: "inventado", revisar: "si" })).toEqual(SIN_FILTRO);
    expect(hayFiltro(SIN_FILTRO)).toBe(false);
  });
});

describe("hrefDelFiltro", () => {
  it("pone y quita sin tocar lo demás", () => {
    expect(hrefDelFiltro("type=block&disc=carrera", { zona: "Z2" })).toBe("/library?type=block&disc=carrera&zona=Z2");
    expect(hrefDelFiltro("type=block&zona=Z2&revisar=1", { zona: null, revisar: false })).toBe("/library?type=block");
    expect(hrefDelFiltro("", { revisar: false })).toBe("/library");
  });
});
