import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TIPOS_DE_PRODUCTO } from "@/lib/preparacion-carrera/productos";

import { DibujoDelProducto } from "./dibujo-del-producto";

/*
 * NUESTRO dibujo (no la foto de la marca): uno por tipo, en el color del
 * sabor, con la marca en texto solo si cabe; decorativo salvo con título.
 */
describe("DibujoDelProducto", () => {
  it("un dibujo por tipo, en el color que se le da, sin ninguna imagen de fuera", () => {
    for (const tipo of TIPOS_DE_PRODUCTO) {
      const html = renderToStaticMarkup(<DibujoDelProducto tipo={tipo} color="#f28c28" />);
      expect(html).toContain(`data-dibujo="${tipo}"`);
      expect(html).toContain('fill="#f28c28"');
      expect(html).not.toMatch(/<image|href=|<img/);
      expect(html).toContain('aria-hidden="true"');
    }
  });

  it("la marca en texto desde 40 px (cortada a 12); más pequeño, sin texto", () => {
    expect(renderToStaticMarkup(<DibujoDelProducto tipo="gel" color="#5b3a29" marca="Crown Sport Nutrition" tamano={48} />)).toContain(">Crown Sport<");
    expect(renderToStaticMarkup(<DibujoDelProducto tipo="gel" color="#5b3a29" marca="Enervit" tamano={32} />)).not.toContain("<text");
  });

  it("con título, una imagen con nombre", () => {
    const html = renderToStaticMarkup(<DibujoDelProducto tipo="bebida" color="#9aa3ad" titulo="Bebida" tamano={20} />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Bebida"');
    expect(html).toContain('width="20"');
  });
});
