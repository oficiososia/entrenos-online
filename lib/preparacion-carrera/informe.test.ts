/**
 * Las citas de «Fuentes» (`citasDeLaFuente`, `referenciasDeLasReglas`): cada una con
 * autor y año, o no sale (juicio 30-nov: el PDF de Carla listaba «PMID 2046 · PMID 2479…»).
 */
import { describe, expect, it } from "vitest";

import { citasDeLaFuente, climaTipicoDelInforme, referenciasDeLasReglas } from "./informe";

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

describe("climaTipicoDelInforme: lo típico es el de la FECHA de la carrera", () => {
  const tipico = (mes: string | null) => ({ mes, aire_max_c: 17, aire_min_c: 7, aire_medio_c: 12, agua_c: null, viento_kmh: 11, humedad_pct: 78, nota: null });
  const fuentes = { clima_tipico: "https://open-meteo.com/en/docs/historical-weather-api" };

  it("el del mes de la carrera entra, con su fuente", () => {
    expect(climaTipicoDelInforme({ fecha: "2026-12-13", clima_tipico: tipico("diciembre"), fuentes })).toMatchObject({ origen: "tipico", aire_max_c: 17, fuente: fuentes.clima_tipico });
    expect(climaTipicoDelInforme({ fecha: null, clima_tipico: tipico("febrero"), fuentes })?.origen).toBe("tipico");
    expect(climaTipicoDelInforme({ fecha: "2026-12-13", clima_tipico: tipico(null), fuentes })?.origen).toBe("tipico");
  });

  it("si la carrera se movió de mes (Sevilla: de febrero al 13-dic), el de la fecha vieja NO vale: sin clima, nunca el de otra estación", () => {
    expect(climaTipicoDelInforme({ fecha: "2026-12-13", clima_tipico: tipico("febrero"), fuentes })).toBeNull();
    expect(climaTipicoDelInforme({ fecha: "2026-12-13", clima_tipico: tipico("Diciembre"), fuentes })?.origen).toBe("tipico");
  });
});
