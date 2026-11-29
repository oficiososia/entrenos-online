import { describe, expect, it } from "vitest";

import { COLORES_DE_POSITRON, encuadre, mapaBaseDe, teselasDe } from "./base";
import { coloresDelEstilo, dibujarBase, nombreDelSitio, recortarAnillo, recortarLinea, trazoDe } from "./dibujar-base";
import type { CapaMvt } from "./mvt";

describe("dibujar la base", () => {
  it("recortes: una línea que sale y entra da dos trozos; un anillo queda dentro", () => {
    const trozos = recortarLinea(
      [
        [0, 5],
        [20, 5],
        [20, 15],
        [5, 15],
      ],
      0,
      0,
      10,
      20,
    );
    expect(trozos).toEqual([
      [
        [0, 5],
        [10, 5],
      ],
      [
        [10, 15],
        [5, 15],
      ],
    ]);
    const r = recortarAnillo(
      [
        [-5, -5],
        [15, -5],
        [15, 15],
        [-5, 15],
      ],
      0,
      0,
      10,
      10,
    );
    expect(r.every(([x, y]) => x >= 0 && x <= 10 && y >= 0 && y <= 10)).toBe(true);
    expect(r).toHaveLength(4);
  });

  it("el trazo es relativo, entero y solo con M, l y z", () => {
    expect(
      trazoDe(
        [
          [10, 20],
          [13, 24],
          [8, 30],
        ],
        true,
      ),
    ).toBe("M10 20l3 4 -5 6z");
  });

  it("de teselas a la base: agua, vías por clase, sin piscinas ni túneles, nombres en castellano", () => {
    const e = encuadre(
      [
        [39.4566, -0.3558],
        [39.4558, -0.3526],
      ],
      { ladoMinimoM: 1600 },
    )!;
    const [t] = teselasDe(e.caja, 14);
    const ext = 4096;
    // Una tesela cuyos elementos cruzan todo el encuadre.
    const capas: Record<string, CapaMvt> = {
      water: {
        extent: ext,
        elementos: [
          { tipo: 3, propiedades: { class: "lake" }, geometria: [[[0, 0], [ext, 0], [ext, ext], [0, ext], [0, 0]]] },
          { tipo: 3, propiedades: { class: "swimming_pool" }, geometria: [[[0, 0], [10, 0], [10, 10], [0, 0]]] },
        ],
      },
      transportation: {
        extent: ext,
        elementos: [
          { tipo: 2, propiedades: { class: "primary" }, geometria: [[[0, ext / 2], [ext, ext / 2]]] },
          { tipo: 2, propiedades: { class: "primary", brunnel: "tunnel" }, geometria: [[[0, 0], [ext, ext]]] },
          { tipo: 2, propiedades: { class: "path" }, geometria: [[[0, 0], [ext, ext]]] },
        ],
      },
      place: { extent: ext, elementos: [{ tipo: 1, propiedades: { class: "suburb", name: "Russafa", "name:es": "Ruzafa", rank: 10 }, geometria: [[[ext / 2, ext / 2]]] }] },
    };
    const b = dibujarBase({ ...e, zoom: 14, teselas: [{ ...t!, capas }], colores: COLORES_DE_POSITRON });
    expect(b.capas.agua).toMatch(/^M-?\d+ -?\d+l.*z$/);
    expect(b.capas.vias.principal).toMatch(/^M/);
    expect(b.capas.vias.principal.match(/M/g)).toHaveLength(1);
    expect(b.capas.vias.local).toBe("");
    // Lo dibujado se vuelve a leer igual.
    expect(mapaBaseDe({ version: 1, recogido_at: "x", teselas: "x", mapas: { salida_meta: b } })!.mapas.salida_meta).toEqual(b);
    expect(nombreDelSitio({ name: "València", "name:es": "Valencia" })).toBe("Valencia");
    expect(nombreDelSitio({ name: "A\nB<c>" })).toBe("A B c");
  });

  it("los colores salen del estilo si son texto; si son expresiones, los de Positron", () => {
    const c = coloresDelEstilo({ layers: [{ id: "water", paint: { "fill-color": "rgb(1, 2, 3)" } }, { id: "background", paint: { "background-color": ["interpolate"] } }] }, COLORES_DE_POSITRON);
    expect(c.agua).toBe("rgb(1,2,3)");
    expect(c.fondo).toBe(COLORES_DE_POSITRON.fondo);
  });
});
