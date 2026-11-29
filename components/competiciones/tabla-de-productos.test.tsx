import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CATALOGO_CON_VARIANTES } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";

import { TablaDeProductos } from "./tabla-de-productos";

/*
 * La tabla completa del entrenador (`/competiciones/productos`): por marca →
 * producto → sabor, densa, con el dibujo de cada variante, sus cifras, la
 * fuente con su fecha y las notas que solo ve él. Sin textos explicativos.
 */
describe("TablaDeProductos", () => {
  const conInactivo = [...CATALOGO_CON_VARIANTES, { ...CATALOGO_CON_VARIANTES[0]!, id: "x", marca: "Zeta", activo: false }];
  const html = renderToStaticMarkup(<TablaDeProductos productos={conInactivo} />);

  it("por marca (agrupada) → producto (agrupado) → sabor, en orden", () => {
    expect(html).toMatch(/<th scope="rowgroup" rowSpan="2"[^>]*>Crown Sport Nutrition<\/th><td rowSpan="2"[^>]*>Energy Gel<\/td>/i);
    expect(html.indexOf(">cola<")).toBeLessThan(html.indexOf(">naranja, limón<"));
    expect(html.indexOf("Crown Sport Nutrition")).toBeLessThan(html.indexOf(">Enervit<"));
    expect(html).toContain(">limón, naranja, sandía<");
  });

  it("cada variante con su dibujo en el color de su sabor y todas sus cifras", () => {
    expect(html.match(/data-dibujo=/g)).toHaveLength(conInactivo.length);
    expect(html).toContain('fill="#5b3a29"');
    expect(html).toContain(">40 mg<");
    expect(html).toContain(">de la sal<");
    expect(html).toContain(">60 ml<");
  });

  it("verificado o no, la fuente con su sitio, tipo y fecha, las notas del entrenador y lo inactivo", () => {
    expect(html).toContain("sin verificar");
    expect(html).toContain('href="https://ejemplo.org/ficha"');
    expect(html).toContain(">ejemplo.org</a><span class=\"block text-muted-foreground\">fabricante · <span");
    expect(html).toContain("29-11-2026");
    expect(html).toContain("La ficha UK y la ES no dan el mismo sodio.");
    expect(html).toContain(" · inactivo");
  });

  it("sin textos explicativos: solo la tabla", () => {
    expect(html.startsWith('<div class="overflow-x-auto')).toBe(true);
    expect(html).not.toMatch(/<p[ >]/);
  });
});
