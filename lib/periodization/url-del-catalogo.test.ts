/**
 * La URL del catálogo: el nivel de CADA disciplina viaja siempre, también con
 * «Todas» (el fallo: «Catálogo a su nivel» enseñaba otros niveles con el chip
 * «Todas»), y la ruta lo lee igual.
 */
import { describe, expect, it } from "vitest";

import { nivelesDeLaUrl, urlDelCatalogo } from "./url-del-catalogo";

const NIVELES = { natacion: 8, ciclismo: 6, carrera: 7 };

function params(url: string): URLSearchParams {
  return new URL(url, "http://x").searchParams;
}

describe("urlDelCatalogo", () => {
  it("con «Todas», manda el nivel de cada disciplina", () => {
    const p = params(urlDelCatalogo({ disciplina: "all", niveles: NIVELES, limite: 20 }));
    expect(p.get("discipline")).toBe("all");
    expect(p.get("niveles")).toBe("carrera:7,ciclismo:6,natacion:8");
    expect(nivelesDeLaUrl(p)).toEqual(NIVELES);
  });

  it("con una disciplina, también los manda todos (el servidor usa el suyo)", () => {
    const p = params(urlDelCatalogo({ disciplina: "natacion", niveles: NIVELES, limite: 20, q: " continuo ", zona: "Z2", etiquetas: ["tempo", "cuesta"] }));
    expect(p.get("discipline")).toBe("natacion");
    expect(nivelesDeLaUrl(p).natacion).toBe(8);
    expect(p.get("q")).toBe("continuo");
    expect(p.get("zone")).toBe("Z2");
    expect(p.get("tags")).toBe("tempo,cuesta");
    expect(p.get("limit")).toBe("20");
  });

  it("sin niveles, sin texto ni zona: nada de eso en la URL", () => {
    const p = params(urlDelCatalogo({ disciplina: "all", niveles: {}, limite: 60, zona: "all" }));
    expect(p.has("niveles")).toBe(false);
    expect(p.has("q")).toBe(false);
    expect(p.has("zone")).toBe(false);
    expect(p.has("objective")).toBe(false);
  });

  it("el tipo del selector del hueco viaja como `objective`", () => {
    const p = params(urlDelCatalogo({ disciplina: "carrera", niveles: NIVELES, limite: 20, zona: "Z5", objetivo: "mantenimiento" }));
    expect(p.get("objective")).toBe("mantenimiento");
    expect(p.get("zone")).toBe("Z5");
  });
});

describe("nivelesDeLaUrl", () => {
  it("lee el `level` de las llamadas antiguas con una disciplina", () => {
    expect(nivelesDeLaUrl(new URLSearchParams("discipline=ciclismo&level=5"))).toEqual({ ciclismo: 5 });
  });

  it("ignora un `level` suelto con «Todas» y basura en `niveles`", () => {
    expect(nivelesDeLaUrl(new URLSearchParams("discipline=all&level=5&niveles=natacion:x,carrera:4"))).toEqual({ carrera: 4 });
  });
});
