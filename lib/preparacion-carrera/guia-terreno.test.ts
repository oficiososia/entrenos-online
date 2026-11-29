import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { catalogoDesdeJson } from "./catalogo-desde-json";
import { claseDeLaPalabra, claseDeLasCifras, esLlana, terrenoDeLaCarrera, textoDelTerreno, UMBRALES_DEL_TERRENO } from "./guia-terreno";
import type { AltimetriaDelTramo } from "./perfil/altimetria";

/*
 * EL TERRENO, TRAMO A TRAMO (QA 29-nov): IRONMAN 70.3 Mallorca se daba por
 * «llano» porque la carrera a pie es «Flat», con +800 m en la bici. Con los
 * ficheros reales del catálogo: Mallorca (bici con desnivel, carrera llana) y
 * la maratón de Valencia (llana, «circuito plano» en sus notas).
 */

const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
const fila = (fichero: string, clave: string, edicion: number) => {
  const r = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, fichero), "utf8")), edicion, fichero);
  return r.filas.find((f) => f.clave === clave)!;
};

describe("terrenoDeLaCarrera: cada tramo por sus cifras", () => {
  it("IRONMAN 70.3 Mallorca: la bici (+800 m en 90 km) tiene desnivel, la carrera a pie es llana, y la carrera NO es llana", () => {
    const m = fila("triatlones-2027.json", "im703-mallorca", 2027);
    const t = terrenoDeLaCarrera({ recorrido: m.recorrido, triatlon: true, notas: m.notas.join(" ") });
    expect(t.map((x) => [x.tramo, x.clase, x.por])).toEqual([
      ["bici", "con_desnivel", "cifras"],
      ["carrera", "llano", "palabra"],
    ]);
    expect(textoDelTerreno(t[0]!)).toBe("+800 m · con desnivel");
    expect(textoDelTerreno(t[1]!)).toBe("Llano, según la organización");
    expect(esLlana(t)).toBe(false);
  });

  it("maratón de Valencia: llana por sus notas («circuito plano»), aunque digan que no hay cifra de desnivel", () => {
    const v = fila("valencia-2026.json", "maraton-valencia", 2026);
    const t = terrenoDeLaCarrera({ recorrido: v.recorrido, triatlon: false, km_de_la_carrera: 42.195, notas: v.notas.join(" ") });
    expect(t).toHaveLength(1);
    expect(t[0]!.clase).toBe("llano");
    expect(esLlana(t)).toBe(true);
  });

  it("las cifras mandan sobre la palabra: un «Flat» con 400 m en 90 km de bici no es llano", () => {
    const t = terrenoDeLaCarrera({
      recorrido: { bici: { distancia_m: 90_000, perfil: "Flat", desnivel_positivo_m: 400 }, carrera: { distancia_m: 21_100, perfil: "Flat" } },
      triatlon: true,
    });
    expect(t[0]!.clase).toBe("ondulado");
    expect(esLlana(t)).toBe(false);
  });

  it("la altimetría del catálogo manda sobre el D+ publicado y vale para la carrera a pie", () => {
    const alt = { subida_m: 380, distancia_km: 42.2 } as AltimetriaDelTramo;
    const t = terrenoDeLaCarrera({ recorrido: { carrera: { desnivel_positivo_m: 40 } }, triatlon: false, km_de_la_carrera: 42.195, altimetria: { carrera: alt } });
    expect(t[0]!.subida_m).toBe(380);
    expect(t[0]!.clase).toBe("ondulado");
  });

  it("un tramo sin datos no se da por llano: en triatlón hace falta saber los dos", () => {
    const t = terrenoDeLaCarrera({ recorrido: { bici: { distancia_m: 90_000 }, carrera: { distancia_m: 21_100, perfil: "Flat" } }, triatlon: true });
    expect(t[0]!.clase).toBeNull();
    expect(esLlana(t)).toBe(false);
    expect(textoDelTerreno(t[0]!)).toBeNull();
  });

  it("el GPX oficial pasado a mano es el de la carrera a pie (fuera de triatlón)", () => {
    const t = terrenoDeLaCarrera({ recorrido: {}, triatlon: false, medido: { subida_m: 60, distancia_km: 42 } });
    expect(t[0]!.clase).toBe("llano");
    expect(t[0]!.por).toBe("cifras");
  });
});

describe("los umbrales, por disciplina", () => {
  it("bici: 300 m en 90 km aún es llano; 720 m ya es con desnivel", () => {
    expect(claseDeLasCifras("bici", 300, 90)).toBe("llano");
    expect(claseDeLasCifras("bici", 301, 90)).toBe("ondulado");
    expect(claseDeLasCifras("bici", UMBRALES_DEL_TERRENO.bici.desnivel * 90, 90)).toBe("con_desnivel");
  });

  it("carrera a pie: 4 m/km es llano; 10 m/km, con desnivel", () => {
    expect(claseDeLasCifras("carrera", 168, 42.195)).toBe("llano");
    expect(claseDeLasCifras("carrera", 250, 42.195)).toBe("ondulado");
    expect(claseDeLasCifras("carrera", 422, 42.195)).toBe("con_desnivel");
  });

  it("la palabra: lo que habla de subir manda sobre «flat»; lo que no se entiende no es nada", () => {
    expect(claseDeLaPalabra("Hilly")).toBe("con_desnivel");
    expect(claseDeLaPalabra("Rolling")).toBe("ondulado");
    expect(claseDeLaPalabra("Flat")).toBe("llano");
    expect(claseDeLaPalabra("Flat with one climb")).toBe("con_desnivel");
    expect(claseDeLaPalabra("Llano")).toBe("llano");
    expect(claseDeLaPalabra("Scenic")).toBeNull();
    expect(claseDeLaPalabra(null)).toBeNull();
  });
});
