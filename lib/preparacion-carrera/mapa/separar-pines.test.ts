import { describe, expect, it } from "vitest";

import { cajaDeLaEtiqueta, MEDIDAS_DE_LOS_PINES, separarPines, type ElementoDelMapa } from "./separar-pines";

const LIENZO = { ancho: 400, alto: 300 };
const { radio: R, hueco } = MEDIDAS_DE_LOS_PINES;
const distancia = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("separarPines (el mapa de «Alrededores»)", () => {
  it("pines lejos unos de otros: se quedan donde están, sin raya", () => {
    const e: ElementoDelMapa[] = [
      { x: 50, y: 50, tipo: "pin" },
      { x: 200, y: 150, tipo: "pin" },
    ];
    expect(separarPines(e, LIENZO)).toEqual([
      { x: 50, y: 50, movido: false },
      { x: 200, y: 150, movido: false },
    ]);
  });

  it("tres pines en el mismo sitio (Valencia: dos hoteles y una farmacia junto a la salida): ninguno pisa a otro", () => {
    const e: ElementoDelMapa[] = [0, 1, 2].map(() => ({ x: 200, y: 150, tipo: "pin" as const }));
    const p = separarPines(e, LIENZO);
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) expect(distancia(p[i]!, p[j]!)).toBeGreaterThanOrEqual(2 * R + hueco - 0.5);
    expect(p.some((x) => x.movido)).toBe(true);
    // Determinista: lo mismo cada vez.
    expect(separarPines(e, LIENZO)).toEqual(p);
  });

  it("un pin debajo de la etiqueta SALIDA sale de su caja; la etiqueta no se mueve", () => {
    const e: ElementoDelMapa[] = [
      { x: 200, y: 150, tipo: "salida" },
      { x: 200, y: 130, tipo: "pin" },
    ];
    const p = separarPines(e, LIENZO);
    expect(p[0]).toEqual({ x: 200, y: 150, movido: false });
    const c = cajaDeLaEtiqueta(e[0]!);
    const cx = Math.min(Math.max(p[1]!.x, c.x), c.x + c.ancho);
    const cy = Math.min(Math.max(p[1]!.y, c.y), c.y + c.alto);
    expect(Math.hypot(p[1]!.x - cx, p[1]!.y - cy)).toBeGreaterThanOrEqual(R + hueco - 0.5);
    expect(p[1]!.movido).toBe(true);
  });

  it("nunca se sale del lienzo", () => {
    const e: ElementoDelMapa[] = [0, 1, 2, 3].map(() => ({ x: 3, y: 3, tipo: "pin" as const }));
    for (const x of separarPines(e, LIENZO)) {
      expect(x.x).toBeGreaterThanOrEqual(R);
      expect(x.y).toBeGreaterThanOrEqual(R);
      expect(x.x).toBeLessThanOrEqual(LIENZO.ancho - R);
      expect(x.y).toBeLessThanOrEqual(LIENZO.alto - R);
    }
  });
});
