import { describe, expect, it } from "vitest";

import { correoDeD7, correoDeEntrega, type DatosDelCorreo } from "./correo";
import { correoDeEntregaParaVer, htmlDelCorreo } from "./correo-html";

const D: DatosDelCorreo = {
  para: "persona@ejemplo.es",
  carrera: "Maratón <Valencia>",
  responsable: "Club de Prueba",
  contacto: "hola@ejemplo.es",
  paginaUrl: "https://nexo.test/preparar/maraton-valencia",
  privacidadUrl: "https://nexo.test/privacidad#preparar-carrera",
  enlacePersonalUrl: "https://nexo.test/preparar/mis-datos/abc",
};

describe("htmlDelCorreo: el mismo correo de correo.ts, en HTML", () => {
  const c = correoDeEntrega(D, "https://nexo.test/preparar/informe/abc", "29 de noviembre", "https://nexo.test/preparar/mis-datos/abc");
  const html = htmlDelCorreo(c, { responsable: "Club de Prueba" });

  it("la marca arriba (entrenador y Nexo) y el enlace principal de botón con el rótulo de TEXTOS", () => {
    expect(html).toContain("Club de Prueba");
    expect(html).toContain("· Nexo");
    expect(html).toMatch(/<a href="https:\/\/nexo\.test\/preparar\/informe\/abc"[^>]*>Abrir mi informe<\/a>/);
  });

  it("todas las frases del texto están (no es otro cuerpo) y el pie legal va aparte", () => {
    for (const l of c.texto.split("\n").filter((x) => x.trim() && x !== "—")) {
      for (const trozo of l.split(/https?:\/\/\S+/)) {
        const t = trozo.replace(/^[.\s]+|[:?\s]+$/g, "");
        if (t) expect(html).toContain(t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
      }
    }
    expect(html).toContain("Gestiona tus datos");
    expect(html).toContain('href="https://nexo.test/privacidad#preparar-carrera"');
  });

  it("escapa lo de fuera", () => {
    expect(html).not.toContain("<Valencia>");
    expect(html).toContain("&lt;Valencia&gt;");
  });

  it("la D-7 lleva su botón «Abrir»", () => {
    expect(htmlDelCorreo(correoDeD7(D, "https://nexo.test/i/abc", false), { responsable: "X" })).toMatch(/>Abrir<\/a>/);
  });
});

describe("correoDeEntregaParaVer: el de una petición, en la revisión", () => {
  it("con el asunto de TEXTOS §2.2, sin cifras y lo que no se sabe entre llaves", () => {
    const c = correoDeEntregaParaVer({ base: "https://nexo.test/", carrera: { nombre: "Maratón de Valencia", clave: "maraton-valencia" }, responsable: "Club de Prueba", fechaD7: null });
    expect(c.asunto).toBe("Tu informe para Maratón de Valencia");
    expect(c.para).toBe("{su correo}");
    expect(c.de).toContain("Club de Prueba");
    expect(c.html).toContain("https://nexo.test/preparar/informe/{enlace}");
    expect(c.html).not.toMatch(/g\/h|\/km|ml\/h/);
  });
});
