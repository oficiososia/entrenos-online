import { describe, expect, it, vi } from "vitest";

import { OVERPASS_USER_AGENT } from "../entorno";
import { preguntaAOverpass } from "../overpass-por-lotes";

import { casaElNombre, consultaDeLaRelacion, consultaDeRutas, elegirRelacion, lineaDeLaRelacion } from "./osm-rutas";

describe("la ruta de OSM", () => {
  it("las consultas: relaciones de ruta del tramo alrededor de la sede, solo etiquetas; luego la geometría de una", () => {
    const q = consultaDeRutas("carrera", 39.47, -0.376);
    expect(q).toContain('relation["type"="route"]["route"~"^(running|foot|fitness_trail|hiking)$"](around:15000,39.470000,-0.376000)');
    expect(q).toContain("out tags;");
    expect(consultaDeRutas("bici", 39.47, -0.376)).toContain("^(bicycle)$");
    expect(consultaDeLaRelacion(123)).toContain("relation(123);\nout geom;");
    expect(() => consultaDeRutas("carrera", 99, 0)).toThrow();
  });

  it("el nombre casa si lleva TODAS las palabras buscadas, sin tildes, y la misma distancia (media o no)", () => {
    expect(casaElNombre("Marató de València", ["Marató de València 2026"])).toBeGreaterThan(0);
    expect(casaElNombre("Maratón de Valencia", ["Medio Maratón de Valencia"])).toBe(0);
    expect(casaElNombre("Medio Maratón de Valencia", ["Maratón de Valencia"])).toBe(0);
    expect(casaElNombre("Maratón de Sevilla", ["Ruta del Guadalquivir"])).toBe(0);
  });

  it("elige la relación que más casa; ninguna si ninguna casa (no se inventa)", () => {
    const respuesta = {
      elements: [
        { type: "relation", id: 1, tags: { name: "Ruta del Turia" } },
        { type: "relation", id: 2, tags: { name: "Maratón Valencia" } },
        { type: "relation", id: 3, tags: { name: "Maratón Valencia Trinidad Alfonso" } },
      ],
    };
    expect(elegirRelacion(respuesta, ["Maratón Valencia Trinidad Alfonso", "Maratón Valencia"])!.id).toBe(3);
    expect(elegirRelacion(respuesta, ["Maratón de Sevilla"])).toBeNull();
  });

  it("la línea: sus vías en orden, dadas la vuelta si hace falta, sin altitud", () => {
    const via = (...lons: number[]) => ({ type: "way", role: "", geometry: lons.map((lon) => ({ lat: 40, lon })) });
    const l = lineaDeLaRelacion({ elements: [{ type: "relation", members: [via(0.01, 0), via(0.02, 0.01), { type: "node", role: "start" }, via(0.02, 0.03)] }] })!;
    expect(l.puntos.map((p) => p.lon)).toEqual([0, 0.01, 0.02, 0.03]);
    expect(l.puntos.every((p) => p.ele === null)).toBe(true);
    expect(l.huecos).toBe(0);
    expect(lineaDeLaRelacion({ elements: [] })).toBeNull();
  });
});

describe("Overpass por lotes", () => {
  it("lleva el User-Agent del catálogo y para al primer 429", async () => {
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      void url;
      void init;
      return new Response(JSON.stringify({ elements: [] }));
    });
    await preguntaAOverpass({ fetch: f as unknown as typeof fetch })("[out:json];");
    expect((f.mock.calls[0]![1]!.headers as Record<string, string>)["User-Agent"]).toBe(OVERPASS_USER_AGENT);
    const mal = vi.fn(async () => new Response("", { status: 429 }));
    await expect(preguntaAOverpass({ fetch: mal as unknown as typeof fetch })("x")).rejects.toThrow(/429/);
  });
});
