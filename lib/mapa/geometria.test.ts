// ESPEJO de entrenos-atleta/lib/mapa/geometria.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { cajaDe, coleccionDelMapa, lineaDelMapa, mismaCaja, puntoDelMapa, trazosDeReserva, unirCajas, type PuntoDelMapa } from "./geometria";

const RUTA: PuntoDelMapa[] = [
  [40.6, -3.71],
  [40.7, -3.8],
  [40.65, -3.9],
];

describe("la caja", () => {
  it("es [[oeste, sur], [este, norte]] y se salta lo que no es un punto", () => {
    expect(cajaDe(RUTA)).toEqual([[-3.9, 40.6], [-3.71, 40.7]]);
    expect(cajaDe([...RUTA, [Number.NaN, 0]])).toEqual([[-3.9, 40.6], [-3.71, 40.7]]);
    expect(cajaDe([])).toBeNull();
  });

  it("unir cajas da la que las contiene; sin ninguna, null", () => {
    expect(unirCajas([cajaDe(RUTA), null, [[-4, 40.62], [-3.95, 40.9]]])).toEqual([[-4, 40.6], [-3.71, 40.9]]);
    expect(unirCajas([null, undefined])).toBeNull();
  });

  it("mismaCaja compara por valor", () => {
    expect(mismaCaja(cajaDe(RUTA), cajaDe([...RUTA]))).toBe(true);
    expect(mismaCaja(cajaDe(RUTA), [[-3.9, 40.6], [-3.71, 40.71]])).toBe(false);
    expect(mismaCaja(null, null)).toBe(true);
    expect(mismaCaja(cajaDe(RUTA), null)).toBe(false);
  });
});

describe("al GeoJSON de MapLibre", () => {
  it("da la vuelta a las coordenadas: la app guarda [lat, lng] y GeoJSON quiere [lng, lat]", () => {
    const linea = lineaDelMapa(RUTA, { d: "ciclismo" });
    expect(linea.geometry.coordinates[0]).toEqual([-3.71, 40.6]);
    expect(linea.properties).toEqual({ d: "ciclismo" });
    expect(puntoDelMapa(RUTA[1]).geometry.coordinates).toEqual([-3.8, 40.7]);
    expect(coleccionDelMapa([linea]).features).toHaveLength(1);
  });
});

describe("el dibujo de reserva (sin WebGL2)", () => {
  it("mete las líneas en el lienzo, con su margen y el norte arriba", () => {
    const caja = cajaDe(RUTA)!;
    const [d] = trazosDeReserva(lineaDelMapa(RUTA), caja, 400, 300, 12)!;
    const numeros = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const xs = numeros.filter((_, i) => i % 2 === 0);
    const ys = numeros.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(12);
    expect(Math.max(...xs)).toBeLessThanOrEqual(388);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(12);
    expect(Math.max(...ys)).toBeLessThanOrEqual(288);
    // El punto más al norte (40,7) queda más arriba que el primero (40,6).
    expect(ys[1]).toBeLessThan(ys[0]);
    expect(d.startsWith("M")).toBe(true);
  });

  it("sin líneas no hay dibujo", () => {
    expect(trazosDeReserva(coleccionDelMapa([puntoDelMapa(RUTA[0])]), cajaDe(RUTA)!, 400, 300)).toBeNull();
  });
});
