// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COLORES_DE_POSITRON, encuadre } from "@/lib/preparacion-carrera/mapa/base";
import { ATRIBUCION_DEL_MAPA, planoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import type { LatLon } from "@/lib/preparacion-carrera/mapa/trazado";

import { MapaDeLaCarrera } from "./mapa-de-la-carrera";

const IDA: LatLon[] = Array.from({ length: 61 }, (_, i) => [39 + i * 0.0009, 3]);
const base = {
  ...encuadre(IDA, { ladoMinimoM: 1500 })!,
  zoom: 13,
  capas: { agua: "M0 0l10 0 0 10z", verde: "", rios: "", tren: "", vias: { principal: "M0 5l100 0", secundaria: "", local: "" } },
  nombres: [{ x: 500, y: 300, texto: "Alcúdia", rango: 2 as const }],
  colores: COLORES_DE_POSITRON,
};

describe("el mapa del recorrido", () => {
  const plano = planoParaPintar({
    clave: "carrera",
    base,
    trazado: IDA,
    distancia_km: 6,
    vueltas: 1,
    triatlon: false,
    salida: { lat: 39, lon: 3, lugar: "Plaza Mayor" },
    meta: null,
    puestos: [{ km: 3, clases: ["gel"] }],
    lugares: [],
    trazado_de_osm: false,
  });
  const html = renderToStaticMarkup(<MapaDeLaCarrera plano={plano} titulo="Mapa del recorrido a pie" />);

  it("un SVG estático, sin scripts ni imágenes de fuera, con la línea, la salida y su nombre", () => {
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Mapa del recorrido a pie"');
    expect(html).not.toMatch(/<script|<img|https?:\/\/(?!openstreetmap)/);
    expect(html).toContain("SALIDA");
    expect(html).toContain("Plaza Mayor");
    expect(html).toContain("Alcúdia");
    expect(html).toContain("#b08a4a"); // el puesto con geles, del color del perfil
  });

  it("el crédito, impreso y a la vista, con la licencia y su URL", () => {
    expect(html).toContain(ATRIBUCION_DEL_MAPA.replace(/&/g, "&amp;"));
    expect(ATRIBUCION_DEL_MAPA).toMatch(/OpenStreetMap contributors.*ODbL.*openstreetmap\.org\/copyright/);
    expect(ATRIBUCION_DEL_MAPA).toMatch(/OpenFreeMap © OpenMapTiles/);
  });

  it("la leyenda de los puestos se puede quitar (la guía la lleva al pie)", () => {
    expect(html).toContain("con geles");
    expect(renderToStaticMarkup(<MapaDeLaCarrera plano={plano} titulo="x" leyendaDePuestos={false} />)).not.toContain("con geles");
  });
});
