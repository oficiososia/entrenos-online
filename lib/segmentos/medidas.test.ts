import { describe, expect, it } from "vitest";

import type { TrazaResumida } from "@/lib/actividades/traza-resumida";

import { instanteALaDistancia, instanteEnLaTraza, medidasDelTrozo, vamDe } from "./medidas";

/** Una traza escrita a mano: 10 m/s, 200 W, 150 ppm y 90 rpm, con una parada de 100 s a los 300 m. */
const TRAZA: TrazaResumida = {
  version: 1,
  polilinea: "",
  //        0    10    20    30   (parada)   40    50
  t_s: [0, 10, 20, 30, 130, 140, 150],
  d_m: [0, 100, 200, 300, 300, 400, 500],
  mov_s: [0, 10, 20, 30, 30, 40, 50],
  trabajo_j: [0, 2000, 4000, 6000, 6000, 8000, 10000],
  np4: [0, 1.6e6, 3.2e6, 4.8e6, 4.8e6, 6.4e6, 8e6],
  latidos: [0, 25, 50, 75, 75, 100, 125],
  ciclos: [0, 15, 30, 45, 45, 60, 75],
  caja: [0, 0, 0, 0],
};

describe("instanteEnLaTraza", () => {
  it("interpola cada acumulado dentro del lado", () => {
    const i = instanteEnLaTraza(TRAZA, 1, 0.5);
    expect(i).toMatchObject({ t_s: 15, d_m: 150, mov_s: 15, trabajo_j: 3000, latidos: 37.5, ciclos: 22.5 });
  });
  it("los canales que la traza no trae quedan vacíos", () => {
    const i = instanteEnLaTraza({ ...TRAZA, trabajo_j: undefined, np4: undefined, latidos: undefined, ciclos: undefined }, 1, 0.5);
    expect(i).toMatchObject({ t_s: 15, trabajo_j: null, np4: null, latidos: null, ciclos: null });
  });
  it("fuera de la traza se queda en sus extremos", () => {
    expect(instanteEnLaTraza(TRAZA, 99, 0.3).t_s).toBe(150);
    expect(instanteEnLaTraza(TRAZA, -4, 0).t_s).toBe(0);
  });
});

describe("instanteALaDistancia", () => {
  it("entre dos vértices, interpolado", () => {
    expect(instanteALaDistancia(TRAZA, 150, "sale").t_s).toBe(15);
    expect(instanteALaDistancia(TRAZA, 150, "llega").t_s).toBe(15);
  });
  it("en una parada: `llega` es cuando paró y `sale`, cuando arrancó", () => {
    expect(instanteALaDistancia(TRAZA, 300, "llega").t_s).toBe(30);
    expect(instanteALaDistancia(TRAZA, 300, "sale").t_s).toBe(130);
  });
  it("antes del principio y después del final, los extremos", () => {
    expect(instanteALaDistancia(TRAZA, -10, "sale").t_s).toBe(0);
    expect(instanteALaDistancia(TRAZA, 9999, "llega").t_s).toBe(150);
    expect(instanteALaDistancia(TRAZA, 0, "llega").t_s).toBe(0);
    expect(instanteALaDistancia(TRAZA, 500, "sale").t_s).toBe(150);
  });
});

describe("medidasDelTrozo", () => {
  it("las medias salen de dos restas, con el tiempo GRABANDO de divisor", () => {
    // De los 100 a los 400 m: 130 s de reloj, 30 grabando.
    const m = medidasDelTrozo(instanteALaDistancia(TRAZA, 100, "sale"), instanteALaDistancia(TRAZA, 400, "llega"))!;
    expect(m).toEqual({ duracion_s: 130, pausa_s: 100, distancia_m: 300, potencia_w: 200, np_w: 200, fc_media: 150, cadencia: 90, velocidad_ms: 2.308 });
  });
  it("la parada en un extremo queda fuera", () => {
    const m = medidasDelTrozo(instanteALaDistancia(TRAZA, 300, "sale"), instanteALaDistancia(TRAZA, 500, "llega"))!;
    expect(m.duracion_s).toBe(20);
    expect(m.pausa_s).toBe(0);
  });
  it("la potencia normalizada, solo desde un minuto", () => {
    const m = medidasDelTrozo(instanteALaDistancia(TRAZA, 0, "sale"), instanteALaDistancia(TRAZA, 300, "llega"))!;
    expect(m.duracion_s).toBe(30);
    expect(m.potencia_w).toBe(200);
    expect(m.np_w).toBeNull();
  });
  it("un trozo que no dura o no avanza no se mide", () => {
    const a = instanteEnLaTraza(TRAZA, 1, 0);
    expect(medidasDelTrozo(a, a)).toBeNull();
    expect(medidasDelTrozo(instanteEnLaTraza(TRAZA, 3, 0), instanteEnLaTraza(TRAZA, 3, 1))).toBeNull();
  });
});

describe("vamDe", () => {
  it("metros por hora", () => {
    expect(vamDe(490, 1264)).toBe(1396);
    expect(vamDe(0, 600)).toBeNull();
    expect(vamDe(100, 0)).toBeNull();
  });
});
