import { describe, expect, it } from "vitest";

import { detectarSubidas, UMBRALES_DE_SUBIDA, type UmbralesDeSubida } from "./subidas";

const BICI = UMBRALES_DE_SUBIDA.bici;
const CARRERA = UMBRALES_DE_SUBIDA.carrera;

/** Un ruido que se repite (sin `Math.random`: el test da siempre lo mismo). */
function ruido(semilla: number): () => number {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}

/**
 * Un perfil hecho de trozos `[largo en m, pendiente en %]`, con un vértice cada
 * `cada` metros (como la traza resumida: uno cada ~10 s) y, si se pide, ruido
 * en la altitud.
 */
function perfil(trozos: ReadonlyArray<readonly [number, number]>, opciones: { cada?: number; ruidoM?: number; desde?: number } = {}) {
  const cada = opciones.cada ?? 40;
  const azar = ruido(7);
  const d: number[] = [];
  const alt: number[] = [];
  let x = 0;
  let h = opciones.desde ?? 600;
  d.push(0);
  alt.push(h);
  for (const [largo, pct] of trozos) {
    for (let hecho = 0; hecho < largo; ) {
      const paso = Math.min(cada, largo - hecho);
      hecho += paso;
      x += paso;
      h += (paso * pct) / 100;
      d.push(x);
      alt.push(h + (opciones.ruidoM ? azar() * 2 * opciones.ruidoM : 0));
    }
  }
  return { d, alt };
}

const cerca = (valor: number, de: number, margen: number) => expect(Math.abs(valor - de)).toBeLessThanOrEqual(margen);

describe("detectarSubidas", () => {
  it("un puerto detrás de cinco kilómetros de llano: una subida, sin el llano de delante ni el de detrás", () => {
    const p = perfil([[5000, 0], [2000, 7], [3000, 0]]);
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(1);
    const [s] = subidas;
    cerca(s.desdeM, 5000, 120);
    cerca(s.hastaM, 7000, 120);
    cerca(s.subidaM, 140, 12);
    cerca(s.pendientePct, 7, 0.6);
    expect(s.largoM).toBe(s.hastaM - s.desdeM);
  });

  it("con el temblor de la altitud del reloj (±1 m) sale la misma", () => {
    const p = perfil([[5000, 0], [2000, 7], [3000, 0]], { ruidoM: 1 });
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(1);
    cerca(subidas[0].desdeM, 5000, 200);
    cerca(subidas[0].hastaM, 7000, 200);
  });

  it("entre dos falsos llanos que suben poco y con temblor, el puerto sale igual (y no un 2 % de diez kilómetros)", () => {
    const p = perfil([[5000, 0.3], [2000, 7], [3000, 0.5]], { ruidoM: 1 });
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(1);
    cerca(subidas[0].desdeM, 5000, 200);
    cerca(subidas[0].hastaM, 7000, 200);
    expect(subidas[0].pendientePct).toBeGreaterThan(6);
  });

  it("una aproximación tendida de cinco kilómetros al 2 % no se lleva por delante el kilómetro al 7 %", () => {
    const p = perfil([[1000, 0], [5000, 2], [1000, 7], [1000, 0]]);
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(1);
    cerca(subidas[0].desdeM, 6000, 150);
    cerca(subidas[0].hastaM, 7000, 150);
  });

  it("dos cuestas unidas por un llano largo SIN bajada son dos", () => {
    const p = perfil([[1000, 0], [2000, 7], [12000, 0.2], [1500, 6], [1000, 0]]);
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(2);
    cerca(subidas[0].desdeM, 1000, 150);
    cerca(subidas[0].hastaM, 3000, 150);
    cerca(subidas[1].desdeM, 15000, 150);
    cerca(subidas[1].hastaM, 16500, 150);
  });

  it("toda subida que sale cumple la pendiente mínima de su deporte", () => {
    const p = perfil([[800, 1], [900, 5], [700, 2.5], [1200, 4], [600, -3], [400, 9], [2000, 1]], { ruidoM: 0.8 });
    for (const [u, min] of [[BICI, 3], [CARRERA, 4]] as const) {
      const subidas = detectarSubidas(p.d, p.alt, u);
      expect(subidas.length).toBeGreaterThan(0);
      for (const s of subidas) expect(s.pendientePct).toBeGreaterThanOrEqual(min);
    }
  });

  it("un terreno que ondula ±3 m no tiene ninguna", () => {
    const ondas = Array.from({ length: 40 }, (_, i) => [150, i % 2 ? -2 : 2] as const);
    const p = perfil(ondas);
    expect(detectarSubidas(p.d, p.alt, BICI)).toEqual([]);
    expect(detectarSubidas(p.d, p.alt, CARRERA)).toEqual([]);
  });

  it("dos subidas con una bajada de 40 m entre ellas son dos, en el orden en que se subieron", () => {
    const p = perfil([[1000, 0], [1500, 6], [800, -5], [1200, 8], [1000, -4]]);
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(2);
    cerca(subidas[0].desdeM, 1000, 120);
    cerca(subidas[0].hastaM, 2500, 120);
    cerca(subidas[1].desdeM, 3300, 120);
    cerca(subidas[1].hastaM, 4500, 120);
    expect(subidas[0].hastaM).toBeLessThanOrEqual(subidas[1].desdeM);
  });

  it("un descansillo que baja 4 m a media subida no la parte", () => {
    const p = perfil([[500, 0], [1500, 6], [200, -2], [1500, 6], [500, 0]]);
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(1);
    cerca(subidas[0].desdeM, 500, 120);
    cerca(subidas[0].hastaM, 3700, 120);
  });

  it("una bajada de más del 10 % de lo ganado sí la cierra, aunque sea de pocos metros para un puerto", () => {
    // 600 m ganados: se cierra al bajar más de 60 m.
    const p = perfil([[10000, 6], [1000, -5], [3000, 6], [1000, -6]]);
    const sinCerrar = detectarSubidas(p.d, p.alt, BICI);
    expect(sinCerrar).toHaveLength(1);
    const q = perfil([[10000, 6], [1500, -5], [3000, 6], [1000, -6]]);
    expect(detectarSubidas(q.d, q.alt, BICI)).toHaveLength(2);
  });

  it("cada umbral descarta lo suyo: corta, tendida o de poco desnivel", () => {
    // 300 m al 8 %: corta para la bici (500), no para correr (200).
    const corta = perfil([[1000, 0], [300, 8], [1000, 0]], { cada: 20 });
    expect(detectarSubidas(corta.d, corta.alt, BICI)).toEqual([]);
    expect(detectarSubidas(corta.d, corta.alt, CARRERA)).toHaveLength(1);
    // 2 km al 2,5 %: tendida para los dos.
    const tendida = perfil([[1000, 0], [2000, 2.5], [1000, 0]]);
    expect(detectarSubidas(tendida.d, tendida.alt, BICI)).toEqual([]);
    expect(detectarSubidas(tendida.d, tendida.alt, CARRERA)).toEqual([]);
    // 250 m al 5 %: 12 m, poco para correr (15).
    const baja = perfil([[1000, 0], [250, 5], [1000, 0]], { cada: 20 });
    expect(detectarSubidas(baja.d, baja.alt, CARRERA)).toEqual([]);
  });

  it("los umbrales son los que se le pasan", () => {
    const p = perfil([[1000, 0], [2000, 2.5], [1000, 0]]);
    const suaves: UmbralesDeSubida = { ...BICI, pendienteMinPct: 2 };
    expect(detectarSubidas(p.d, p.alt, suaves)).toHaveLength(1);
  });

  it("la salida que acaba arriba cuenta la última subida", () => {
    const p = perfil([[2000, 0], [3000, 5]]);
    const subidas = detectarSubidas(p.d, p.alt, BICI);
    expect(subidas).toHaveLength(1);
    cerca(subidas[0].hastaM, 5000, 60);
  });

  it("como mucho `maximasPorActividad`: se quedan las que más suben, en su orden", () => {
    const trozos: Array<readonly [number, number]> = [];
    for (let i = 0; i < 6; i++) trozos.push([600 + i * 200, 6], [600 + i * 200, -6]);
    const p = perfil(trozos);
    expect(detectarSubidas(p.d, p.alt, BICI)).toHaveLength(6);
    const tres = detectarSubidas(p.d, p.alt, { ...BICI, maximasPorActividad: 3 });
    expect(tres).toHaveLength(3);
    // Las tres últimas son las más largas.
    expect(tres.every((s) => s.subidaM > 60)).toBe(true);
    expect(tres.map((s) => s.desdeM)).toEqual([...tres.map((s) => s.desdeM)].sort((x, y) => x - y));
  });

  it("sin altitud, sin recorrido o con listas vacías no hay nada", () => {
    expect(detectarSubidas([], [], BICI)).toEqual([]);
    expect(detectarSubidas([0], [600], BICI)).toEqual([]);
    expect(detectarSubidas([0, 10], [600, 601], BICI)).toEqual([]);
  });

  it("ninguna subida tiene categoría: solo dónde está y cuánto mide", () => {
    const p = perfil([[1000, 0], [8000, 8], [1000, 0]]);
    const [s] = detectarSubidas(p.d, p.alt, BICI);
    expect(Object.keys(s).sort()).toEqual(["desdeM", "hastaM", "largoM", "pendientePct", "subidaM"]);
  });
});
