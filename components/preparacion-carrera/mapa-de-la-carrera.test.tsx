// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COLORES_DE_POSITRON, encuadre } from "@/lib/preparacion-carrera/mapa/base";
import { ATRIBUCION_DEL_MAPA, planoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import type { LatLon } from "@/lib/preparacion-carrera/mapa/trazado";
import { planDeRitmo } from "@/lib/preparacion-carrera/plan-de-ritmo";
import { PARAMETROS_POR_DEFECTO } from "@/lib/preparacion-carrera/reglas";

import { COLOR_DEL_TRAMO, COLOR_DEL_TRAZO, colorDelTrazo, trazoDelRecorrido } from "./grafica-del-ritmo";
import { MapaDeLaCarrera } from "./mapa-de-la-carrera";

const IDA: LatLon[] = Array.from({ length: 61 }, (_, i) => [39 + i * 0.0009, 3]);
const base = {
  ...encuadre(IDA, { ladoMinimoM: 1500 })!,
  zoom: 13,
  capas: { agua: "M0 0l10 0 0 10z", verde: "", rios: "", tren: "", vias: { principal: "M0 5l100 0", secundaria: "", local: "" } },
  nombres: [{ x: 400, y: 300, texto: "Alcúdia", rango: 2 as const }],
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
    expect(ATRIBUCION_DEL_MAPA).toMatch(/colaboradores de OpenStreetMap.*ODbL.*openstreetmap\.org\/copyright/);
    expect(ATRIBUCION_DEL_MAPA).toMatch(/OpenFreeMap © OpenMapTiles/);
  });

  it("la leyenda de los puestos se puede quitar (la guía la lleva al pie)", () => {
    expect(html).toContain("con geles");
    expect(renderToStaticMarkup(<MapaDeLaCarrera plano={plano} titulo="x" leyendaDePuestos={false} />)).not.toContain("con geles");
  });

  it("con el plan de ritmo (la guía y el A4): la línea por tramos con sus colores, sus cortes, su etiqueta y la leyenda de la gráfica", () => {
    // Sube del km 2 al 3 y baja del 3 al 4: tres o más tramos.
    const plan = planDeRitmo({ perfil: Array.from({ length: 25 }, (_, i) => [i / 4, i / 4 > 2 && i / 4 <= 3 ? (i / 4 - 2) * 40 : i / 4 > 3 && i / 4 <= 4 ? 40 - (i / 4 - 3) * 40 : 0] as [number, number]), distancia_km: 6, objetivo_s: 1800, banda_s: 0 }, PARAMETROS_POR_DEFECTO);
    expect(plan.tramos.length).toBeGreaterThanOrEqual(3);
    const con = renderToStaticMarkup(<MapaDeLaCarrera plano={plano} titulo="Mapa" ritmo={{ plan, generica: true }} />);
    expect(con.match(/data-pieza="tramo"/g)).toHaveLength(plan.tramos.length);
    expect(con.match(/data-pieza="tramo-etiqueta"/g)).toHaveLength(plan.tramos.length);
    expect(con.match(/data-pieza="corte"/g)).toHaveLength(plan.tramos.length - 1);
    expect(con).toContain(COLOR_DEL_TRAMO.subida.trazo);
    expect(con).toContain(COLOR_DEL_TRAMO.bajada.trazo);
    expect(con).toContain("tramo que sube");
    expect(con).toMatch(/[+−±]\d+ %/);
    // Sin el plan, o en otro mapa que el de la carrera a pie, como siempre.
    expect(html).not.toContain('data-pieza="tramo"');
    expect(renderToStaticMarkup(<MapaDeLaCarrera plano={{ ...plano, clave: "bici" }} titulo="Mapa" ritmo={{ plan, generica: true }} />)).not.toContain('data-pieza="tramo"');
  });

  it("en un llano con viento (Sevilla, 4-dic: «la línea va toda en negro»), el trazo de cada tramo lleva el color de SU viento y la leyenda dice el flojo, no la pendiente", () => {
    // La forma del plan de Sevilla: todos llanos y el viento distinto por tramo (de cara, a favor, de lado, flojo).
    const vientos = ["lado", "cara", "lado", "favor", "lado", "flojo", "lado", "favor"] as const;
    const plan = {
      aplica: true,
      distancia_km: 6,
      objetivo_s: 1800,
      banda_s: 0,
      viento: "prevision" as const,
      llano: true,
      modelo: "x",
      perfil: [],
      tramos: vientos.map((v, i) => ({ desde_km: (i * 6) / 8, hasta_km: ((i + 1) * 6) / 8, tipo: "llano" as const, pendiente_pct: 0, s_km: 300 + i, viento: v, viento_kmh: 9, de_cara_kmh: v === "cara" ? 7 : v === "favor" ? -7 : 0, hora: null })),
    };
    expect(trazoDelRecorrido(plan.tramos)).toBe("viento");
    const con = renderToStaticMarkup(<MapaDeLaCarrera plano={plano} titulo="Mapa" ritmo={{ plan: plan as never, generica: true }} />);
    const trazos = [...con.matchAll(/data-pieza="tramo" d="[^"]*" stroke="([^"]+)"/g)].map((m) => m[1]);
    expect(trazos).toEqual(plan.tramos.map((t) => colorDelTrazo(t, "viento")));
    expect(trazos).toEqual(vientos.map((v) => COLOR_DEL_TRAZO.viento[v]));
    // Cara, a favor y de lado, los tres colores de la leyenda; el flojo, en tinta; nunca el negro de la pendiente llana en todos.
    expect(new Set(trazos).size).toBe(4);
    expect(con).toContain("viento de cara");
    expect(con).toContain("flojo");
    expect(con).not.toContain("tramo que sube");
    // En la guía con viento, cada etiqueta lleva UNA cifra, la del viento (juez 4-dic, I5): sin el % del ritmo.
    const etiquetas = [...con.matchAll(/data-pieza="tramo-etiqueta"[\s\S]*?<\/g>/g)].map((m) => m[0].replace(/<[^>]+>/g, ""));
    expect(etiquetas.length).toBeGreaterThan(0);
    for (const e of etiquetas) expect(e).not.toContain("%");
    // Sin viento que marque, manda la pendiente (como antes).
    const sinViento = { ...plan, tramos: plan.tramos.map((t) => ({ ...t, viento: null })) };
    expect(trazoDelRecorrido(sinViento.tramos)).toBe("pendiente");
    // Y si todo es llano y sin viento, los tramos no aportan (6-dic: «±0 %» no dice nada): ni bandas ni etiquetas.
    const llano = renderToStaticMarkup(<MapaDeLaCarrera plano={plano} titulo="Mapa" ritmo={{ plan: sinViento as never, generica: true }} />);
    expect(llano).not.toContain('data-pieza="tramo"');
    expect(llano).not.toContain("±0 %");
  });
});
