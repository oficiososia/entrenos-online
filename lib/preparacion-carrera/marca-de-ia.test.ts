import { describe, expect, it } from "vitest";

import { conMarcaDeIa, marcaDeIa, metadatosDeIa, metasDeIa, seccionesDeLaIa } from "./marca-de-ia";
import type { SeccionDelInforme } from "./modelo";

/** LA MARCA LEGIBLE POR MÁQUINA (RIA art. 50.2): en lo guardado (origen) y en lo exportado (meta). */
const s = (clave: SeccionDelInforme["clave"], origen: "ia" | "reglas" | "entrenador", texto = "Algo.", visible = true) => ({ clave, origen, texto, visible });

describe("marca de la IA", () => {
  it("solo cuentan las secciones visibles con texto de la IA", () => {
    expect(seccionesDeLaIa([s("resumen", "ia"), s("prueba", "reglas"), s("tiempo", "ia", " "), s("gestion", "ia", "X", false)])).toEqual(["resumen"]);
    expect(marcaDeIa([s("resumen", "ia")])).toEqual({ ai_generated: "partial", proveedor: "Anthropic Claude", secciones: ["resumen"] });
    expect(marcaDeIa([s("prueba", "reglas")])).toEqual({ ai_generated: "none", proveedor: null, secciones: [] });
  });

  it("el documento lleva los <meta> tras <head> si hay IA; si no, igual", () => {
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>X</title></head><body></body></html>`;
    const con = conMarcaDeIa(html, [s("resumen", "ia")]);
    expect(con).toContain(`<head><meta name="ai-generated" content="partial; Anthropic Claude"><meta name="keywords" content="Contiene texto generado por IA"><meta charset`);
    expect(conMarcaDeIa(html, [s("resumen", "reglas")])).toBe(html);
    expect(metasDeIa(null)).toBe("");
  });

  it("también con las claves ya sacadas (la guía guarda `secciones_ia`): las mismas metas", () => {
    const html = `<!doctype html><html><head><title>X</title></head><body></body></html>`;
    expect(conMarcaDeIa(html, ["prueba"])).toBe(conMarcaDeIa(html, [s("prueba", "ia")]));
    expect(conMarcaDeIa(html, [])).toBe(html);
    expect(metasDeIa(undefined)).toBe("");
  });

  it("los mismos <meta> como pares (las páginas de Nexo, `generateMetadata` con `other`)", () => {
    expect(metadatosDeIa([s("resumen", "ia")])).toEqual({ "ai-generated": "partial; Anthropic Claude", keywords: "Contiene texto generado por IA" });
    expect(metadatosDeIa([s("resumen", "reglas"), s("gestion", "ia", "X", false)])).toBeNull();
    expect(metadatosDeIa(null)).toBeNull();
  });
});
