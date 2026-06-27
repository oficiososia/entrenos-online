import { describe, it, expect } from "vitest";

import {
  clampPosition,
  defaultPosition,
  isValidPosition,
} from "@/components/library/floating-copilot-position";

describe("clampPosition", () => {
  const base = {
    width: 380,
    height: 600,
    viewportWidth: 1280,
    viewportHeight: 800,
  };

  it("deja una posición que ya cabe sin tocarla", () => {
    expect(clampPosition({ x: 100, y: 100, ...base })).toEqual({ x: 100, y: 100 });
  });

  it("empuja hacia dentro cuando se sale por la derecha/abajo", () => {
    const r = clampPosition({ x: 5000, y: 5000, ...base });
    expect(r.x).toBe(1280 - 380 - 8);
    expect(r.y).toBe(800 - 600 - 8);
  });

  it("respeta el margen por arriba/izquierda con coordenadas negativas", () => {
    expect(clampPosition({ x: -200, y: -200, ...base })).toEqual({ x: 8, y: 8 });
  });

  it("ancla al margen si el popup es más grande que el viewport", () => {
    const r = clampPosition({
      x: -50,
      y: -50,
      width: 2000,
      height: 2000,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    expect(r).toEqual({ x: 8, y: 8 });
  });
});

describe("defaultPosition", () => {
  it("coloca el popup en la esquina inferior derecha con margen", () => {
    const r = defaultPosition(380, 600, 1280, 800, 16);
    expect(r.x).toBe(1280 - 380 - 16);
    expect(r.y).toBe(800 - 600 - 16);
  });
});

describe("isValidPosition", () => {
  it("acepta objetos con x/y finitos", () => {
    expect(isValidPosition({ x: 10, y: 20 })).toBe(true);
  });

  it("rechaza valores inválidos", () => {
    expect(isValidPosition(null)).toBe(false);
    expect(isValidPosition({ x: "10", y: 20 })).toBe(false);
    expect(isValidPosition({ x: Number.NaN, y: 0 })).toBe(false);
    expect(isValidPosition({ x: 1 })).toBe(false);
  });
});
