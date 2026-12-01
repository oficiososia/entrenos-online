/**
 * Las citas de «Fuentes» (`citasDeLaFuente`, `referenciasDeLasReglas`): cada una con
 * autor y año, o no sale (juicio 30-nov: el PDF de Carla listaba «PMID 2046 · PMID 2479…»).
 */
import { describe, expect, it } from "vitest";

import { citasDeLaFuente, referenciasDeLasReglas } from "./informe";

describe("citasDeLaFuente", () => {
  it("saca autor y año, no los PMID ni los DOI", () => {
    expect(citasDeLaFuente("Cox 2010 (PMID 20466803, DOI 10.1152/japplphysiol.00950.2009) y Miall 2018 (PMID 28508559)")).toEqual(["Cox 2010", "Miall 2018"]);
  });

  it("entidades y nombres compuestos valen; un número suelto o un año a medias, no", () => {
    expect(citasDeLaFuente("IOC REDs 2023; ACSM 2016; González-Mohíno 2018")).toEqual(["IOC REDs 2023", "ACSM 2016", "González-Mohíno 2018"]);
    expect(citasDeLaFuente("Tabla 12345; Página 2020-21; PMC 2019; Lote 1850")).toEqual([]);
  });
});

describe("referenciasDeLasReglas", () => {
  it("todas son «Autor año» y ninguna es un identificador", () => {
    const refs = referenciasDeLasReglas();
    expect(refs.length).toBeGreaterThan(10);
    for (const r of refs) expect(r).toMatch(/^[A-Z][\p{L}-]+(?: REDs)? (?:19|20)\d{2}$/u);
    expect(refs.some((r) => /^(PMID|DOI|PMC)/.test(r))).toBe(false);
    expect(refs).toContain("Cox 2010");
  });
});
