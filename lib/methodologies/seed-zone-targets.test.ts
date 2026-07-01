import { describe, it, expect } from "vitest";
import { dialScaledLimiterK } from "./seed-zone-targets";
import { DEFAULT_LIMITER_K } from "@/lib/periodization/discipline-volume";

describe("dialScaledLimiterK - dial limiter_emphasis escala k de D-A entre 0 y 0.20 (Fase 5)", () => {
  it("sin dial (undefined) -> devuelve baseK sin cambios", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, undefined)).toBe(DEFAULT_LIMITER_K);
  });

  it("dial=0 -> devuelve baseK sin cambios (early-return explícito)", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, 0)).toBe(DEFAULT_LIMITER_K);
  });

  it("dial=-1 -> k=0 (apagado)", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, -1)).toBe(0);
  });

  it("dial=+1 -> k=0.20 (maximo, contrato exacto de plan-implementacion.md Fase 5)", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, 1)).toBeCloseTo(0.2, 5);
  });

  it("dial intermedio (+0.5) da un k entre el default y el maximo", () => {
    const k = dialScaledLimiterK(DEFAULT_LIMITER_K, 0.5);
    expect(k).toBeGreaterThan(DEFAULT_LIMITER_K);
    expect(k).toBeLessThan(0.2);
  });

  it("valores fuera de [-1,1] se clampan (no revienta, no sale del rango [0,0.20])", () => {
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, 5)).toBeCloseTo(0.2, 5);
    expect(dialScaledLimiterK(DEFAULT_LIMITER_K, -5)).toBe(0);
  });

  it("monotono: a mas dial, mas k (nunca invierte la direccion)", () => {
    const kLow = dialScaledLimiterK(DEFAULT_LIMITER_K, -0.5);
    const kMid = dialScaledLimiterK(DEFAULT_LIMITER_K, 0.2);
    const kHigh = dialScaledLimiterK(DEFAULT_LIMITER_K, 0.9);
    expect(kLow).toBeLessThan(kMid);
    expect(kMid).toBeLessThan(kHigh);
  });
});
