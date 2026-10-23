import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: vi.fn(), useSearchParams: vi.fn() }));

import { hrefDePestana } from "./athlete-detail-tabs";

const ATLETA = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

describe("hrefDePestana — la ficha lleva directa a la temporada", () => {
  it("«Temporada» abre su mapa y su calendario (no una lista de planes)", () => {
    expect(hrefDePestana(ATLETA, "temporada")).toBe(`/athletes/${ATLETA}/temporada`);
  });

  it("«Análisis y carga» abre su ruta; las demás son `?tab=` de la ficha", () => {
    expect(hrefDePestana(ATLETA, "analysis")).toBe(`/athletes/${ATLETA}/analysis`);
    expect(hrefDePestana(ATLETA, "carreras")).toBe(`/athletes/${ATLETA}?tab=carreras`);
    expect(hrefDePestana(ATLETA, "zones")).toBe(`/athletes/${ATLETA}?tab=zones`);
  });
});
