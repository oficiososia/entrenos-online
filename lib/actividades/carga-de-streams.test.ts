import { describe, expect, it } from "vitest";

import { costeRelativoDePendiente, ifDeLaSerie, serieDeIntensidad } from "./carga-de-streams";
import type { StreamsCompactos } from "./streams";

const st = (series: Partial<StreamsCompactos>, n: number): StreamsCompactos => ({
  bucket_s: 1,
  sampled_at_s: Array.from({ length: n }, (_, i) => i),
  ...series,
});

describe("serieDeIntensidad + ifDeLaSerie — la NP, el NGP y el pulso, nuestros", () => {
  it("potencia constante: la NP es esa potencia", () => {
    const s = serieDeIntensidad(st({ watts: Array(600).fill(200) }, 600), "power", 250)!;
    expect(ifDeLaSerie(s)).toBeCloseTo(0.8, 3);
  });

  it("la NP pesa los picos: 50 % a 300 W y 50 % a 100 W (bloques de 5 min) sale por encima de la media", () => {
    const w = Array.from({ length: 3600 }, (_, i) => (Math.floor(i / 300) % 2 === 0 ? 300 : 100));
    const s = serieDeIntensidad(st({ watts: w }, 3600), "power", 200)!;
    const np = ifDeLaSerie(s)! * 200;
    expect(np).toBeGreaterThan(220); // media 200 W
    expect(np).toBeLessThan(260);
  });

  it("los huecos de potencia cuentan como rueda libre (0 W), como la NP", () => {
    const w = [...Array(300).fill(200), ...Array(300).fill(null)];
    const conHueco = ifDeLaSerie(serieDeIntensidad(st({ watts: w as number[] }, 600), "power", 200)!)!;
    expect(conHueco).toBeLessThan(1);
  });

  it("ritmo en llano: la velocidad de umbral da IF 1; parado no cuenta", () => {
    const umbral = 1000 / 240; // 4:00/km
    const vel = [...Array(600).fill(umbral), ...Array(300).fill(0)];
    const s = serieDeIntensidad(st({ velocity_smooth: vel }, 900), "pace", umbral)!;
    expect(s.fracciones).toHaveLength(600);
    expect(ifDeLaSerie(s)).toBeCloseTo(1, 3);
  });

  it("cuesta arriba, la misma velocidad es más intensidad (Minetti 2002)", () => {
    const v = 3;
    const llano = ifDeLaSerie(serieDeIntensidad(st({ velocity_smooth: Array(600).fill(v), grade_smooth: Array(600).fill(0) }, 600), "pace", 4)!)!;
    const subida = ifDeLaSerie(serieDeIntensidad(st({ velocity_smooth: Array(600).fill(v), grade_smooth: Array(600).fill(5) }, 600), "pace", 4)!)!;
    expect(llano).toBeCloseTo(0.75, 3);
    expect(subida).toBeGreaterThan(llano * 1.2);
    expect(costeRelativoDePendiente(0)).toBe(1);
    expect(costeRelativoDePendiente(0.9)).toBe(costeRelativoDePendiente(0.45));
  });

  it("pulso: la raíz de la media del cuadrado de FC/FCu", () => {
    const hr = [...Array(300).fill(170), ...Array(300).fill(0)];
    const s = serieDeIntensidad(st({ heartrate: hr }, 600), "hr", 170)!;
    expect(s.fracciones).toHaveLength(300); // 0 lpm no es una muestra
    expect(ifDeLaSerie(s)).toBeCloseTo(1, 6);
  });

  it("sin la serie, sin umbral o sin streams: null", () => {
    expect(serieDeIntensidad(null, "power", 250)).toBeNull();
    expect(serieDeIntensidad(st({ heartrate: [150] }, 1), "power", 250)).toBeNull();
    expect(serieDeIntensidad(st({ watts: [200] }, 1), "power", null)).toBeNull();
    expect(serieDeIntensidad(st({ watts: [0, 0] }, 2), "power", 250)).toBeNull();
  });
});
