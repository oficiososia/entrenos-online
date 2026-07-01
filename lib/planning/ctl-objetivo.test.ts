import { describe, it, expect } from "vitest";
import {
  defaultCtlObjetivo,
  computeRampRate,
  deriveCtlObjetivo,
  rampCapPerWeek,
  FALLBACK_RAMP_GAIN,
} from "./ctl-objetivo";

describe("defaultCtlObjetivo", () => {
  it("base phase: adds 20% to current CTL", () => {
    expect(defaultCtlObjetivo(100, "base")).toBe(120);
  });

  it("build phase: adds 15% to current CTL", () => {
    expect(defaultCtlObjetivo(100, "build")).toBe(115);
  });

  it("peak phase: adds 5% to current CTL", () => {
    expect(defaultCtlObjetivo(100, "peak")).toBe(105);
  });

  it("race phase: reduces by 5%", () => {
    expect(defaultCtlObjetivo(100, "race")).toBe(95);
  });

  it("transition phase: reduces by 10%", () => {
    expect(defaultCtlObjetivo(100, "transition")).toBe(90);
  });

  it("unknown phase: uses conservative 10% gain", () => {
    expect(defaultCtlObjetivo(100, "unknown_phase")).toBe(110);
  });

  it("clamps to 0 minimum", () => {
    expect(defaultCtlObjetivo(0, "race")).toBe(0);
  });

  it("clamps to 400 maximum", () => {
    expect(defaultCtlObjetivo(380, "build")).toBe(400);
  });

  it("rounds to integer", () => {
    const result = defaultCtlObjetivo(101, "base");
    expect(Number.isInteger(result)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// D-B - rampCapPerWeek / computeRampRate / deriveCtlObjetivo
// ---------------------------------------------------------------------------

describe("rampCapPerWeek - D-B cap hibrido", () => {
  it("ciclismo/multideporte: min(0.30*CTL, 8) - el absoluto 8 gana a CTL alto", () => {
    expect(rampCapPerWeek(100, "triathlon")).toBe(8); // 0.30*100=30 > 8
  });

  it("ciclismo/multideporte: el porcentual gana a CTL bajo", () => {
    expect(rampCapPerWeek(20, "triathlon")).toBeCloseTo(6, 5); // 0.30*20=6 < 8
  });

  it("running: sub-cap 5, el absoluto gana a CTL alto", () => {
    expect(rampCapPerWeek(100, "running")).toBe(5); // 0.30*100=30 > 5
  });

  it("running: el porcentual gana a CTL bajo", () => {
    expect(rampCapPerWeek(10, "running")).toBeCloseTo(3, 5); // 0.30*10=3 < 5
  });

  it("default (sin discipline) se comporta como triathlon", () => {
    expect(rampCapPerWeek(100)).toBe(8);
  });
});

describe("computeRampRate - D-B", () => {
  it("brecha pequena y muchas semanas: raw < cap, devuelve raw", () => {
    // (70-50)/10 = 2/sem, cap = min(15, 8) = 8 → 2 < 8, sin clamp
    expect(computeRampRate(50, 70, 10)).toBeCloseTo(2, 5);
  });

  it("brecha grande y pocas semanas: raw > cap, se clampea al cap", () => {
    // (100-50)/4 = 12.5/sem, cap = min(15, 8) = 8 → clamp a 8
    expect(computeRampRate(50, 100, 4)).toBe(8);
  });

  it("running: se clampea al sub-cap 5 aunque el porcentual permita mas", () => {
    // (100-50)/4 = 12.5/sem, cap = min(15, 5) = 5 → clamp a 5
    expect(computeRampRate(50, 100, 4, "running")).toBe(5);
  });

  it("target_ctl < current_ctl (mantenimiento/detraining): devuelve raw negativo sin cap", () => {
    expect(computeRampRate(80, 60, 4)).toBeCloseTo(-5, 5);
  });

  it("target_ctl == current_ctl: devuelve 0", () => {
    expect(computeRampRate(80, 80, 4)).toBe(0);
  });

  it("weeks <= 0 o no finito: devuelve 0 (no divide por cero)", () => {
    expect(computeRampRate(50, 100, 0)).toBe(0);
    expect(computeRampRate(50, 100, -3)).toBe(0);
    expect(computeRampRate(50, 100, Number.NaN)).toBe(0);
  });
});

describe("deriveCtlObjetivo - D-B (sustituye ctl_actual * 1.15 / *1.10)", () => {
  it("sin target_ctl: fallback conservador +10% (FALLBACK_RAMP_GAIN), NO +15%", () => {
    expect(deriveCtlObjetivo(100, null, 12)).toBe(Math.round(100 * FALLBACK_RAMP_GAIN));
    expect(deriveCtlObjetivo(100, null, 12)).toBe(110);
    expect(deriveCtlObjetivo(100, undefined, 12)).toBe(110);
  });

  it("con target_ctl alcanzable en las semanas dadas: converge al target_ctl", () => {
    // (70-50)/10=2/sem, cap=8 → alcanzable: 50 + 2*10 = 70
    expect(deriveCtlObjetivo(50, 70, 10)).toBe(70);
  });

  it("con target_ctl agresivo (no alcanzable con seguridad): se queda corto del target, nunca lo excede", () => {
    // (150-50)/4=25/sem, cap=min(15,8)=8 → alcanzable: 50 + 8*4 = 82 (< 150)
    const result = deriveCtlObjetivo(50, 150, 4);
    expect(result).toBe(82);
    expect(result).toBeLessThan(150);
  });

  it("running con target agresivo: usa el sub-cap 5", () => {
    // (150-50)/4=25/sem, cap=min(15,5)=5 → alcanzable: 50 + 5*4 = 70
    expect(deriveCtlObjetivo(50, 150, 4, "running")).toBe(70);
  });

  it("target_ctl < current_ctl: converge hacia abajo (temporada de mantenimiento), no se clampea al alza", () => {
    // raw = (60-80)/4 = -5/sem (sin cap) → 80 + (-5*4) = 60
    expect(deriveCtlObjetivo(80, 60, 4)).toBe(60);
  });

  it("resultado siempre clamped a [0, 400]", () => {
    expect(deriveCtlObjetivo(0, null, 10)).toBe(0);
    expect(deriveCtlObjetivo(390, 500, 4)).toBeLessThanOrEqual(400);
  });

  it("nunca reproduce el antiguo *1.15 fijo: con target_ctl ausente y CTL=100, el resultado NO es 115", () => {
    expect(deriveCtlObjetivo(100, null, 12)).not.toBe(115);
  });
});
