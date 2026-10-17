import { describe, it, expect } from "vitest";

import {
  FACTOR_SEMANA_DE_ENTRADA,
  esSemanaDeEntrada,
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

  it("todo tipo con factor de carga < 1.0 en MICROCYCLE_TYPE_FACTORS es descarga, y viceversa — salvo ENTRADA, carga suave", () => {
    for (const [type, factor] of Object.entries(MICROCYCLE_TYPE_FACTORS)) {
      if (type === "ENTRADA") continue;
      expect(isDeloadMicrocycleType(type)).toBe(factor < 1.0);
    }
  });
});

describe("ENTRADA — la primera semana del ciclo siguiente (17-oct-2026)", () => {
  it("no es descarga: es carga suave", () => {
    expect(isDeloadMicrocycleType("ENTRADA")).toBe(false);
    expect(esSemanaDeEntrada("ENTRADA")).toBe(true);
    expect(esSemanaDeEntrada("entrada")).toBe(true);
    expect(esSemanaDeEntrada("CARGA")).toBe(false);
    expect(esSemanaDeEntrada(null)).toBe(false);
  });

  it("su factor es el parámetro con nombre: por defecto 0,82, el escalón más bajo de la rampa; entre la descarga y la carga", () => {
    expect(FACTOR_SEMANA_DE_ENTRADA).toBe(0.82);
    expect(microcycleTypeFactor("ENTRADA")).toBe(FACTOR_SEMANA_DE_ENTRADA);
    expect(MICROCYCLE_TYPE_FACTORS.ENTRADA).toBeGreaterThan(MICROCYCLE_TYPE_FACTORS.REC!);
    expect(MICROCYCLE_TYPE_FACTORS.ENTRADA).toBeLessThan(MICROCYCLE_TYPE_FACTORS.CARGA!);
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

  it("REC -> 0.70 (la descarga por defecto, 3+1, de factor-de-descarga.ts; antes 0,67)", () => {
    // 17-oct-2026, «la descarga quita demasiadas horas»: el REC del tipo de
    // semana lee el factor de descarga por defecto del motor, el mismo que da
    // `mesocycleWeekPlan` a la descarga de un 3+1.
    expect(microcycleTypeFactor("REC")).toBe(0.7);
  });
});
