import { describe, expect, it } from "vitest";

import { codificarTrazado, decodificarTrazado, douglasPeucker, metrosEntre, PUNTOS_DEL_TRAZADO, puntoEnElKm, simplificarTrazado, type LatLon } from "./trazado";

/** Una línea recta de ~11 km hacia el norte con un punto cada ~11 m y un poco de ruido lateral. */
const RECTA: LatLon[] = Array.from({ length: 1000 }, (_, i) => [39 + i * 0.0001, 3 + (i % 2 ? 0.00001 : 0)]);

describe("el trazado del mapa", () => {
  it("la polilínea codificada ida y vuelta (el ejemplo de la especificación)", () => {
    const puntos: LatLon[] = [
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ];
    expect(codificarTrazado(puntos)).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(decodificarTrazado("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual(puntos);
    expect(decodificarTrazado("_p~iF~ps|U_")).toBeNull();
    expect(decodificarTrazado("<script>")).toBeNull();
  });

  it("Douglas-Peucker quita el ruido de una recta y deja los extremos", () => {
    const s = douglasPeucker(RECTA, 8);
    expect(s[0]).toEqual(RECTA[0]);
    expect(s.at(-1)).toEqual(RECTA.at(-1));
    expect(s.length).toBeLessThan(5);
  });

  it("una línea larga y retorcida cabe en el tope", () => {
    const zigzag: LatLon[] = Array.from({ length: 5000 }, (_, i) => [39 + i * 0.0002, 3 + Math.sin(i / 7) * 0.003]);
    const s = simplificarTrazado(zigzag);
    expect(s.length).toBeLessThanOrEqual(PUNTOS_DEL_TRAZADO);
    expect(s.length).toBeGreaterThan(50);
    expect(codificarTrazado(s).length).toBeLessThan(3000);
  });

  it("el km cae donde toca, con la línea llevada a la distancia oficial", () => {
    const largo = metrosEntre(RECTA[0]!, RECTA.at(-1)!) / 1000;
    const r = puntoEnElKm(RECTA, 5, 10)!;
    // La mitad de la vuelta oficial cae en la mitad de la línea, mida lo que mida.
    expect(metrosEntre(RECTA[0]!, r.punto) / 1000).toBeCloseTo(largo / 2, 1);
    expect(puntoEnElKm(RECTA, 11, 10)).toBeNull();
    expect(puntoEnElKm(RECTA, 0, 10)!.punto[0]).toBeCloseTo(39, 6);
  });
});
