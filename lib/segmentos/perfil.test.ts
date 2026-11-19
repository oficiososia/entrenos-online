import { describe, expect, it } from "vitest";

import { acercar, ajustar, alejar, distanciasDe, estaAlMinimo, estaEntero, trazoDelPerfil, ventanaTrasSoltar, ZOOM } from "./perfil";

describe("ajustar", () => {
  it("al paso de 10 m y dentro del recorrido", () => {
    expect(ajustar(1234.4, 5000)).toBe(1230);
    expect(ajustar(1236, 5000)).toBe(1240);
    expect(ajustar(-30, 5000)).toBe(0);
    expect(ajustar(5008, 5003)).toBe(5003);
    expect(ajustar(1234, 5000, 100)).toBe(1200);
  });
});

describe("ventanaTrasSoltar", () => {
  const TOTAL = 100_000;

  it("una cuesta de 500 m en una salida de 100 km: el perfil se acerca hasta que ocupe la mitad", () => {
    const v = ventanaTrasSoltar([0, TOTAL], [40_000, 40_500], TOTAL);
    expect(v[1] - v[0]).toBe(1000);
    expect((v[0] + v[1]) / 2).toBe(40_250);
  });

  it("si el trozo ya se ve bien, no se mueve", () => {
    const ventana = [39_750, 40_750] as const;
    expect(ventanaTrasSoltar(ventana, [40_000, 40_500], TOTAL)).toBe(ventana);
  });

  it("si el trozo se sale de la ventana, la ventana lo sigue", () => {
    const v = ventanaTrasSoltar([39_750, 40_750], [40_600, 41_400], TOTAL);
    expect(v[0]).toBeLessThanOrEqual(40_600);
    expect(v[1]).toBeGreaterThanOrEqual(41_400);
  });

  it("no se sale del recorrido ni baja del ancho mínimo", () => {
    const alPrincipio = ventanaTrasSoltar([0, TOTAL], [0, 300], TOTAL);
    expect(alPrincipio[0]).toBe(0);
    expect(alPrincipio[1]).toBe(600);
    const alFinal = ventanaTrasSoltar([0, TOTAL], [TOTAL - 300, TOTAL], TOTAL);
    expect(alFinal[1]).toBe(TOTAL);
    const minimo = ventanaTrasSoltar([0, TOTAL], [50_000, 50_050], TOTAL);
    expect(minimo[1] - minimo[0]).toBe(ZOOM.minimoM);
    // Una salida más corta que el mínimo: la ventana es toda ella.
    expect(ventanaTrasSoltar([0, 300], [100, 110], 300)).toEqual([0, 300]);
  });
});

describe("acercar y alejar", () => {
  const TOTAL = 20_000;
  it("la mitad y el doble, sobre el trozo; con sus topes", () => {
    const cerca = acercar([0, TOTAL], [5_000, 6_000], TOTAL);
    expect(cerca).toEqual([500, 10_500]);
    expect(alejar(cerca, [5_000, 6_000], TOTAL)).toEqual([0, TOTAL]);
    expect(estaEntero([0, TOTAL], TOTAL)).toBe(true);
    expect(estaEntero(cerca, TOTAL)).toBe(false);
    let v = cerca;
    for (let i = 0; i < 10; i++) v = acercar(v, [5_000, 6_000], TOTAL);
    expect(v[1] - v[0]).toBe(ZOOM.minimoM);
    expect(estaAlMinimo(v, TOTAL)).toBe(true);
  });
});

describe("trazoDelPerfil", () => {
  const d = [0, 100, 200, 300, 400];
  const alt = [600, 610, 630, 620, 640];

  it("la ventana entera: un punto por vértice, de borde a borde", () => {
    const t = trazoDelPerfil(d, alt, [0, 400], 400, 100)!;
    expect(t.min).toBe(600);
    expect(t.max).toBe(640);
    expect(t.linea.startsWith("M0.0,")).toBe(true);
    expect(t.linea.split("L")).toHaveLength(5);
    expect(t.linea).toContain("L400.0,");
    expect(t.area.endsWith("L400,100L0,100Z")).toBe(true);
  });

  it("una ventana de en medio interpola sus dos bordes", () => {
    const t = trazoDelPerfil(d, alt, [150, 250], 100, 100)!;
    // 620 en el borde izquierdo (entre 610 y 630), 625 en el derecho (entre 630 y 620) y el vértice de 630 dentro.
    expect(t.min).toBe(620);
    expect(t.max).toBe(630);
    expect(t.linea.split("L")).toHaveLength(3);
  });

  it("sin dos puntos o sin ventana, nada", () => {
    expect(trazoDelPerfil([0], [600], [0, 100], 100, 100)).toBeNull();
    expect(trazoDelPerfil(d, alt, [200, 200], 100, 100)).toBeNull();
  });
});

describe("distanciasDe", () => {
  it("la distancia acumulada de una línea", () => {
    const recta = (a: readonly [number, number], b: readonly [number, number]) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    expect(distanciasDe([[0, 0], [3, 0], [3, 4]], recta)).toEqual([0, 3, 7]);
  });
});
