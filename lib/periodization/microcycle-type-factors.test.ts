import { describe, it, expect } from "vitest";

import {
  isDeloadMicrocycleType,
  microcycleTypeFactor,
  MICROCYCLE_TYPE_FACTORS,
} from "@/lib/periodization/microcycle-type-factors";

/**
 * Pin del clasificador de semana de descarga UNIFICADO (audit
 * motores-duplicados, 2026-08-11): antes había 4 copias
 * (assign-catalog-workouts.ts, compose-mesocycle.ts inline,
 * strength-volume.ts, principles.ts con 7 sinónimos en minúscula) — ahora
 * `isDeloadMicrocycleType` es la única, y las 4 delegan aquí.
 */
describe("isDeloadMicrocycleType", () => {
  it("REC/RECU/AJUSTE (mayúscula, los únicos valores reales que escribe la BD) son descarga", () => {
    expect(isDeloadMicrocycleType("REC")).toBe(true);
    expect(isDeloadMicrocycleType("RECU")).toBe(true);
    expect(isDeloadMicrocycleType("AJUSTE")).toBe(true);
  });

  it("CARGA/IMPACTO no son descarga", () => {
    expect(isDeloadMicrocycleType("CARGA")).toBe(false);
    expect(isDeloadMicrocycleType("IMPACTO")).toBe(false);
  });

  it("es case-insensitive (red de seguridad barata, mismo espíritu que la vieja copia de principles.ts)", () => {
    expect(isDeloadMicrocycleType("rec")).toBe(true);
    expect(isDeloadMicrocycleType("Recu")).toBe(true);
    expect(isDeloadMicrocycleType("ajuste")).toBe(true);
  });

  it("null/undefined/desconocido no son descarga", () => {
    expect(isDeloadMicrocycleType(null)).toBe(false);
    expect(isDeloadMicrocycleType(undefined)).toBe(false);
    expect(isDeloadMicrocycleType("")).toBe(false);
    expect(isDeloadMicrocycleType("descarga")).toBe(false); // sinónimo retirado: nunca fue un microcycle_type real
    expect(isDeloadMicrocycleType("recupera")).toBe(false); // ídem
  });

  it("todo tipo con factor de carga < 1.0 en MICROCYCLE_TYPE_FACTORS es descarga, y viceversa", () => {
    for (const [type, factor] of Object.entries(MICROCYCLE_TYPE_FACTORS)) {
      expect(isDeloadMicrocycleType(type)).toBe(factor < 1.0);
    }
  });
});

describe("microcycleTypeFactor (sin cambios — comportamiento previo)", () => {
  it("null/undefined -> 1.0", () => {
    expect(microcycleTypeFactor(null)).toBe(1);
    expect(microcycleTypeFactor(undefined)).toBe(1);
  });

  it("tipo desconocido -> 1.0", () => {
    expect(microcycleTypeFactor("QUIENSABE")).toBe(1);
  });

  it("REC -> 0.67", () => {
    expect(microcycleTypeFactor("REC")).toBe(0.67);
  });
});
