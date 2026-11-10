/**
 * Tests de la política de visibilidad de atletas de prueba
 * (`lib/athletes/test-visibility.ts`). Es lógica pura: el parseo del query
 * param, la regla de filtrado y el escape hatch de "no ocultes lo que ya está
 * seleccionado". El wiring por pantalla se prueba en roster-queries.test.ts.
 */
import { describe, it, expect } from "vitest";

import {
  TEST_ATHLETES_PARAM,
  hideTestAthletes,
  isMissingColumnError,
  parseIncludeTestAthletes,
  resolveIncludeTestAthletes,
} from "@/lib/athletes/test-visibility";

describe("parseIncludeTestAthletes", () => {
  it("oculta por defecto (sin el parámetro)", () => {
    expect(parseIncludeTestAthletes({})).toBe(false);
    expect(parseIncludeTestAthletes({ q: "ana" })).toBe(false);
  });

  it("sólo `1` revela los atletas de prueba", () => {
    expect(parseIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: "1" })).toBe(true);
    expect(parseIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: "0" })).toBe(false);
    expect(parseIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: "true" })).toBe(
      false,
    );
    expect(parseIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: "" })).toBe(false);
  });

  it("acepta el parámetro repetido (?testAthletes=1&testAthletes=0)", () => {
    expect(parseIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: ["1", "0"] })).toBe(
      true,
    );
    expect(parseIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: [] })).toBe(false);
  });
});

describe("resolveIncludeTestAthletes", () => {
  it("sin parámetro, decide la cookie recordada", () => {
    expect(resolveIncludeTestAthletes({}, undefined)).toBe(false);
    expect(resolveIncludeTestAthletes({}, "1")).toBe(true);
    expect(resolveIncludeTestAthletes({}, "0")).toBe(false);
  });

  it("la URL manda sobre la cookie", () => {
    expect(resolveIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: "0" }, "1")).toBe(false);
    expect(resolveIncludeTestAthletes({ [TEST_ATHLETES_PARAM]: "1" }, undefined)).toBe(true);
  });
});

describe("hideTestAthletes", () => {
  const PLANS = [
    { id: "p1", athleteId: "real", name: "Pretemporada 2026" },
    { id: "p2", athleteId: "t1", name: "70.3 limitador natación · batería" },
    { id: "p3", athleteId: "t2", name: "10k (run) · tier C · batería" },
  ];
  const TEST_IDS = new Set(["t1", "t2"]);

  it("quita las filas de atletas de prueba", () => {
    const visible = hideTestAthletes(PLANS, (p) => p.athleteId, TEST_IDS);
    expect(visible.map((p) => p.id)).toEqual(["p1"]);
  });

  it("no toca nada cuando no hay atletas de prueba", () => {
    const visible = hideTestAthletes(PLANS, (p) => p.athleteId, new Set());
    expect(visible).toHaveLength(3);
  });

  it("conserva las filas marcadas por `keepRow` aunque sean de prueba", () => {
    // Caso real: un plan ya elegido en `?ids=` o el atleta ya seleccionado en
    // el formulario — hacerlo desaparecer rompería lo que el coach tiene abierto.
    const visible = hideTestAthletes(
      PLANS,
      (p) => p.athleteId,
      TEST_IDS,
      (p) => p.id === "p2",
    );
    expect(visible.map((p) => p.id)).toEqual(["p1", "p2"]);
  });

  it("devuelve una copia, no muta la entrada", () => {
    const original = [...PLANS];
    const visible = hideTestAthletes(PLANS, (p) => p.athleteId, new Set());
    expect(visible).not.toBe(PLANS);
    expect(PLANS).toEqual(original);
  });
});

describe("isMissingColumnError", () => {
  it("detecta el SQLSTATE 42703 y el mensaje de PostgREST", () => {
    expect(isMissingColumnError({ code: "42703", message: "whatever" })).toBe(
      true,
    );
    expect(
      isMissingColumnError({
        code: "PGRST204",
        message: 'column athletes.is_test does not exist',
      }),
    ).toBe(true);
  });

  it("no confunde un error genuino con la migración sin aplicar", () => {
    expect(isMissingColumnError(null)).toBe(false);
    expect(isMissingColumnError(undefined)).toBe(false);
    expect(isMissingColumnError({ code: "500", message: "boom" })).toBe(false);
  });
});
