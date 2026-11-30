// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { logisticaDesdeJson } from "@/lib/preparacion-carrera/logistica";
import { PARAMETROS_POR_DEFECTO } from "@/lib/preparacion-carrera/reglas";
import { ritmoPorDesnivel } from "@/lib/preparacion-carrera/ritmo-por-desnivel";

import { LogisticaDelInforme } from "./logistica-del-informe";
import { fmtRitmo, fmtTiempo, PerfilPorTramos } from "./perfil-por-tramos";

const perfil = (km: number, f: (k: number) => number): Array<[number, number]> => Array.from({ length: km * 4 + 1 }, (_, i) => [i / 4, f(i / 4)] as [number, number]);

describe("el perfil con sus tramos de ritmo", () => {
  it("llano: lo dice, un ritmo y el total", () => {
    const p = perfil(42, () => 5);
    const ritmo = ritmoPorDesnivel({ perfil: p, distancia_km: 42.195, ritmo: { aplica: true, tiempo_s: { rapido: 14267, lento: 14908 } } }, PARAMETROS_POR_DEFECTO);
    const html = renderToStaticMarkup(<PerfilPorTramos perfil={p} distancia_km={42.195} ritmo={ritmo} />);
    expect(html).toContain("Llano: ritmo constante.");
    expect(html).toContain("5:38–5:53");
    expect(html).toContain("3:57:47–4:08:28");
    expect(html).toContain("10.1152/japplphysiol.01177.2001");
  });

  it("con desnivel: una fila por tramo y el total, que es el tiempo de R7", () => {
    const p = perfil(10, (k) => (k <= 5 ? k * 30 : 150 - (k - 5) * 30));
    const ritmo = ritmoPorDesnivel({ perfil: p, distancia_km: 10, ritmo: { aplica: true, tiempo_s: { rapido: 3000, lento: 3100 } } }, PARAMETROS_POR_DEFECTO);
    const html = renderToStaticMarkup(<PerfilPorTramos perfil={p} distancia_km={10} ritmo={ritmo} puestos={[{ km: 5, clases: ["agua"] }]} />);
    expect(html).toContain("1 · sube");
    expect(html).toContain("2 · baja");
    expect(html).toContain(`>${fmtTiempo(3000)}–${fmtTiempo(3100)}<`);
    expect(fmtRitmo(338)).toBe("5:38");
  });

  it("sin ritmo, nada", () => {
    const ritmo = ritmoPorDesnivel({ perfil: [], distancia_km: 10, ritmo: { aplica: true, tiempo_s: { rapido: 1, lento: 2 } } }, PARAMETROS_POR_DEFECTO);
    expect(renderToStaticMarkup(<PerfilPorTramos perfil={[]} distancia_km={10} ritmo={ritmo} />)).toBe("");
  });
});

describe("la logística ampliada", () => {
  it("los hechos con su fuente, las oleadas y los puntos de encuentro; sin nada de eso, nada", () => {
    const url = "https://www.ejemplo.org/guia";
    const l = logisticaDesdeJson({
      cajones: { abre: "07:15", url, oleadas: [{ n: 1, hora: "08:15", marca_desde: null, marca_hasta: "2:49:59" }] },
      encuentro: { url, puntos: [{ nombre: "A", lugar: "Rotonda" }] },
      llegada: { hechos: [{ tema: "transporte", texto: "Metro línea 10 desde las 06:00.", url }] },
      tras_la_meta: { hechos: [{ tema: "medalla", texto: "Medalla y avituallamiento.", url }, { tema: "nada", texto: "x", url }] },
    }).logistica;
    const html = renderToStaticMarkup(<LogisticaDelInforme carrera={{ logistica: l, hora_salida: "08:15" }} entorno={null} />);
    expect(html).toContain("Llegar a la salida");
    expect(html).toContain("Metro línea 10 desde las 06:00.");
    expect(html).toContain("(ejemplo.org)");
    expect(html).toContain("los cajones abren a las 07:15");
    expect(html).toContain("hasta 2:49:59");
    expect(html).toContain("Rotonda");
    expect(html).not.toContain(">x ");
    // Un solo pintor (juicio 29-nov #2): la consigna sola ya es logística útil y sale en su tabla.
    const soloConsigna = renderToStaticMarkup(<LogisticaDelInforme carrera={{ logistica: logisticaDesdeJson({ consigna: { lugar: "Carpas" } }).logistica, hora_salida: null }} entorno={null} />);
    expect(soloConsigna).toContain("Consigna");
    expect(soloConsigna).toContain("Carpas");
    expect(renderToStaticMarkup(<LogisticaDelInforme carrera={{ logistica: null, hora_salida: "08:15" }} entorno={null} />)).toBe("");
  });
});
