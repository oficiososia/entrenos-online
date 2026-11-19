// @vitest-environment node
import { describe, expect, it } from "vitest";

import { trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { compararPasos, resumenDeLaMedida, segmentoDeUnTrozo, tiempoPorDistancia, trazaDeReferencia, type PasoComparado } from "./precision";
import { camino, curva, salidaPor } from "./salida-inventada";

// Una salida de ~9 km revirada, con la velocidad cambiando y el ruido de un GPS bueno (1 m).
const CAMINO = [...camino([[-1500, -400], [0, 0]]), ...curva(0, 6000, (x) => 220 * Math.sin(x / 350)), ...camino([[6000, 220 * Math.sin(6000 / 350)], [7200, 600]])];
const OPCIONES = { velocidad: (t: number) => 6 + 3 * Math.sin(t / 40), altitud: (m: number) => 900 + m * 0.05, ruidoM: 1 };
const SERIE = salidaPor(CAMINO, OPCIONES);
const RESUMIDA = trazaResumidaDeLaSerie(SERIE)!;
const REFERENCIA = trazaDeReferencia(SERIE)!;

describe("trazaDeReferencia", () => {
  it("cada muestra de la serie, un vértice, con su tiempo y su distancia", () => {
    expect(REFERENCIA.t_s).toHaveLength(SERIE.t.length);
    expect(REFERENCIA.t_s.length).toBeGreaterThan(RESUMIDA.t_s.length * 4);
    expect(REFERENCIA.d_m.at(-1)).toBe(SERIE.distancia!.at(-1));
    expect(REFERENCIA.mov_s.at(-1)).toBe(SERIE.t.at(-1));
  });
  it("sin GPS o sin distancia no hay referencia", () => {
    expect(trazaDeReferencia({ ...SERIE, lat: null, lng: null })).toBeNull();
    expect(trazaDeReferencia({ ...SERIE, distancia: null })).toBeNull();
    expect(trazaDeReferencia(null)).toBeNull();
  });
});

describe("tiempoPorDistancia", () => {
  it("lo que la serie tarda entre dos distancias; una parada en un extremo queda fuera", () => {
    const serie = { ...SERIE, t: [0, 10, 20, 120, 130], distancia: [0, 100, 200, 200, 300], lat: null, lng: null, altitud: null, fc: null, vatios: null, cadencia: null };
    expect(tiempoPorDistancia(serie, 50, 150)).toBe(10);
    // De los 200 m (donde paró 100 s) a los 300: arranca cuando sale.
    expect(tiempoPorDistancia(serie, 200, 300)).toBe(10);
    // Hasta los 200: acaba cuando llega.
    expect(tiempoPorDistancia(serie, 100, 200)).toBe(10);
    // Cruzando la parada, la cuenta.
    expect(tiempoPorDistancia(serie, 100, 300)).toBe(120);
    expect(tiempoPorDistancia({ ...serie, distancia: null }, 0, 100)).toBeNull();
    expect(tiempoPorDistancia(serie, 200, 100)).toBeNull();
  });
});

describe("segmentoDeUnTrozo", () => {
  it("un trozo de la traza, con sus extremos interpolados y si es una subida", () => {
    const s = segmentoDeUnTrozo(RESUMIDA, "bici", 2000, 3500)!;
    expect(s.puntos.length).toBeGreaterThan(10);
    expect(s.tipo).toBe("subida");
    expect(s.subidaM).toBeGreaterThan(60);
    expect(s.caja[0]).toBeLessThanOrEqual(s.caja[2]);
  });
  it("menos de 200 m o fuera de la traza, nada", () => {
    expect(segmentoDeUnTrozo(RESUMIDA, "bici", 2000, 2150)).toBeNull();
    expect(segmentoDeUnTrozo(RESUMIDA, "bici", 2000, 999_999)).toBeNull();
  });
});

describe("compararPasos", () => {
  it("la propia actividad: un paso, y su tiempo a 1 s o menos del de la serie", () => {
    for (const [desde, hasta] of [[1000, 1800], [2000, 3500], [4200, 6900]]) {
      const segmento = segmentoDeUnTrozo(RESUMIDA, "bici", desde, hasta)!;
      const c = compararPasos(segmento, RESUMIDA, REFERENCIA);
      expect(c.enLaResumida).toBe(1);
      expect(c.enLaReferencia).toBe(1);
      expect(Math.abs(c.pasos[0].diferenciaS!)).toBeLessThanOrEqual(1);
      // Y contra la serie por distancia.
      expect(Math.abs(c.pasos[0].resumidaS - tiempoPorDistancia(SERIE, desde, hasta)!)).toBeLessThanOrEqual(1);
    }
  });

  it("otra salida por el mismo sitio: el paso de su traza resumida, contra el de su serie", () => {
    const segmento = segmentoDeUnTrozo(RESUMIDA, "bici", 2000, 3500)!;
    const otra = salidaPor(CAMINO, { ...OPCIONES, velocidad: (t) => 7 + 2 * Math.cos(t / 30), semilla: 99 });
    const c = compararPasos(segmento, trazaResumidaDeLaSerie(otra)!, trazaDeReferencia(otra));
    expect(c.enLaResumida).toBe(1);
    expect(c.enLaReferencia).toBe(1);
    expect(Math.abs(c.pasos[0].diferenciaS!)).toBeLessThanOrEqual(1.5);
  });

  it("sin referencia, los pasos quedan sin comparar", () => {
    const c = compararPasos(segmentoDeUnTrozo(RESUMIDA, "bici", 2000, 3500)!, RESUMIDA, null);
    expect(c.pasos[0]).toMatchObject({ referenciaS: null, diferenciaS: null });
    expect(c.enLaReferencia).toBe(0);
  });
});

describe("resumenDeLaMedida", () => {
  const paso = (diferenciaS: number | null, calidad: PasoComparado["calidad"] = "ok"): PasoComparado => ({ indice: 1, resumidaS: 300, referenciaS: diferenciaS == null ? null : 300 - diferenciaS, diferenciaS, calidad });
  it("el error contra la serie y la parte de cada calidad", () => {
    const r = resumenDeLaMedida([paso(0.2), paso(-0.4), paso(0.6), paso(-2.5, "gps_dudoso"), paso(null, "con_pausa")]);
    expect(r).toEqual({ pasos: 5, comparados: 4, errorMedioS: 0.9, errorMedianoS: 0.4, errorP90S: 2.5, errorMaximoS: 2.5, aUnSegundo: 0.75, dudosos: 0.2, conPausa: 0.2 });
  });
  it("sin pasos", () => {
    expect(resumenDeLaMedida([])).toEqual({ pasos: 0, comparados: 0, errorMedioS: null, errorMedianoS: null, errorP90S: null, errorMaximoS: null, aUnSegundo: null, dudosos: 0, conPausa: 0 });
  });
});
