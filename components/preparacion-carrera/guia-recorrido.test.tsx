import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { perfilesDeLaGuia, type PerfilDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";
import type { AltimetriaDelTramo } from "@/lib/preparacion-carrera/perfil/altimetria";

import { ejeDeAltitud, PerfilDelRecorrido, RANGO_MINIMO_DEL_PERFIL_M } from "./guia-carrera";

const credito: PerfilDeLaGuia["credito"] = { desnivel: "organizacion", altitudes: "linea", linea: "organizacion", dem: false, url: "https://org.es/42k", nota: null };
const llano = (total: number): PerfilDeLaGuia => ({
  tramo: "carrera",
  puntos: Array.from({ length: 101 }, (_, i) => ({ km: (i * total) / 100, ele: 8 + Math.sin(i / 8) * 3 })),
  distancia_km: total,
  subida_m: 21,
  bajada_m: 20,
  min_m: 2,
  max_m: 18,
  credito,
});
const puestos = (total: number) => ({
  tramo: "carrera" as const,
  distancia_km: total,
  sin_km: [],
  puestos: [5, 10, 15, 20, 25, 30, 35, 40].map((km) => ({ km, clases: km % 10 === 0 ? (["agua", "gel"] as const) : (["agua"] as const), da: ["agua"] })),
});

/** Las etiquetas de km del eje (los `<text class="regla-km">`). */
const etiquetasDeKm = (html: string) => [...html.matchAll(/class="regla-km(?: fuerte)?"[^>]*>([^<]+)</g)].map((m) => m[1]);

describe("el perfil en la hoja del recorrido", () => {
  it("la meta («42,2») no se pinta encima del «40»: la marca pegada a la meta se quita", () => {
    const html = renderToStaticMarkup(<PerfilDelRecorrido perfil={llano(42.195)} avituallamientos={puestos(42.195) as never} distancia_km={42.195} />);
    const e = etiquetasDeKm(html);
    expect(e.at(-1)).toBe("42,2");
    expect(e).not.toContain("40");
    expect(e).toContain("35");
  });

  it("una bici de 180 km no lleva 36 etiquetas: el paso se agranda", () => {
    const html = renderToStaticMarkup(<PerfilDelRecorrido perfil={{ ...llano(180), tramo: "bici" }} avituallamientos={null} distancia_km={180} />);
    expect(etiquetasDeKm(html).length).toBeLessThanOrEqual(10);
  });

  it("un recorrido llano no parece una sierra: el eje de altitud abarca al menos el rango mínimo", () => {
    const llanoDe16 = ejeDeAltitud(2, 18);
    expect(llanoDe16.hi - llanoDe16.lo).toBeGreaterThanOrEqual(RANGO_MINIMO_DEL_PERFIL_M);
    const conCuestas = ejeDeAltitud(440, 640);
    expect(conCuestas.hi - conCuestas.lo).toBeCloseTo(230);
    expect(conCuestas.marcas).toEqual([450, 500, 550, 600, 650]);
  });

  it("en la costa (la línea no baja de −5 m) el eje empieza en 0 y una altitud de −2 m se enseña 0 m", () => {
    const costa = ejeDeAltitud(-2, 12);
    expect(costa.lo).toBe(0);
    expect(costa.hi).toBeGreaterThanOrEqual(RANGO_MINIMO_DEL_PERFIL_M);
    expect(costa.marcas[0]).toBe(0);
    expect(ejeDeAltitud(-30, 10).lo).toBeLessThan(-30);
    const html = renderToStaticMarkup(<PerfilDelRecorrido perfil={{ ...llano(21.1), min_m: -2 }} avituallamientos={null} distancia_km={21.1} />);
    expect(html).toContain(">0 m<");
    expect(html).not.toContain("-2 m");
  });

  it("los puestos van sobre la línea, las cuatro cifras y el crédito con su fuente", () => {
    const html = renderToStaticMarkup(<PerfilDelRecorrido perfil={llano(42.195)} avituallamientos={puestos(42.195) as never} distancia_km={42.195} />);
    expect(html.match(/<circle/g)).toHaveLength(8);
    expect(html).toContain("+21 m");
    expect(html).toContain("−20 m");
    expect(html).toContain('href="https://org.es/42k"');
    expect(html).toContain("Desnivel: la organización");
    expect(html).toMatch(/Perfil y altitudes: (<!-- -->)?track oficial/);
    // Sin la etiqueta «gel» encima del punto: lo dice la leyenda.
    expect(html).not.toContain(">gel<");
  });

  it("solo cifras (sin línea): las cifras y la regla, sin gráfica de altitud", () => {
    const html = renderToStaticMarkup(<PerfilDelRecorrido perfil={{ ...llano(42.195), puntos: [], distancia_km: null, credito: { ...credito, linea: null } }} avituallamientos={puestos(42.195) as never} distancia_km={42.195} />);
    expect(html).not.toContain("perfil-eje");
    expect(html).toContain('class="regla"');
    expect(html).toContain("Sin perfil publicado");
  });

  it("de OSM: lo dice (© OpenStreetMap) y el DEM", () => {
    const html = renderToStaticMarkup(<PerfilDelRecorrido perfil={{ ...llano(21.1), credito: { ...credito, desnivel: "calculado", linea: "osm", dem: true } }} avituallamientos={null} distancia_km={21.1} />);
    expect(html).toContain("trazado © OpenStreetMap + elevación EU-DEM (Copernicus)");
    expect(html).toContain("Desnivel: calculado del perfil");
  });
});

describe("qué perfiles lleva la guía", () => {
  const tramo = (fuente: "oficial" | "calculado_dem"): AltimetriaDelTramo => ({
    distancia_km: 10,
    puntos: [
      [0, 1],
      [10, 2],
    ],
    subida_m: 5,
    bajada_m: 4,
    min_m: 1,
    max_m: 2,
    vueltas: 1,
    calculado: null,
    contraste: null,
    procedencia: { fuente, track_fuente: "osm_relacion", track_url: null, cifras_url: null, cita: null, dem: "x", recogido_at: "2026-11-29", nota: null },
  });

  it("triatlón: bici y carrera, en ese orden; asfalto: solo la carrera", () => {
    const a = { carrera: tramo("oficial"), bici: tramo("calculado_dem") };
    expect(perfilesDeLaGuia({ ruta: null, altimetria: a }, true).perfiles.map((p) => p.tramo)).toEqual(["bici", "carrera"]);
    const solo = perfilesDeLaGuia({ ruta: null, altimetria: a }, false).perfiles;
    expect(solo.map((p) => [p.tramo, p.credito.desnivel, p.credito.altitudes, p.credito.linea])).toEqual([["carrera", "organizacion", "linea", "osm"]]);
  });

  it("un GPX oficial pasado a mano manda sobre lo del catálogo", () => {
    const ruta = Array.from({ length: 400 }, (_, i) => ({ lat: 37 + i * 0.0001, lon: -6, ele: 10 + 20 * Math.sin(i / 40) }));
    const r = perfilesDeLaGuia({ ruta, altimetria: { carrera: tramo("oficial") } }, false);
    expect(r.perfiles).toHaveLength(1);
    expect(r.perfiles[0]!.credito.desnivel).toBe("calculado");
    expect(r.linea!.length).toBeGreaterThan(10);
  });
});
