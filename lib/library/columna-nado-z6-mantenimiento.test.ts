/**
 * La propuesta de N1–N7 de `natación × Z6 × mantenimiento`, medida.
 *
 * Ninguna cifra de la tabla del doc está estimada: sale de este test, que
 * parsea y mide los 58 peldaños con las mismas herramientas del catálogo.
 */
import { describe, expect, it } from "vitest";

import { NADO_Z6_MANTENIMIENTO_LEVELS } from "@/lib/library/columna-nado-z6-mantenimiento";
import { checkLadderLaw, legalBoutLengths, measureLadder } from "@/lib/library/nado-z6-ladder-law";

describe("columna natación Z6 · mantenimiento — peldaños N1–N7", () => {
  it("cubre los siete niveles huérfanos, cada uno con los peldaños que le caben", () => {
    expect(NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // N1 y N2 son rampas cortas (3 y 5); de N3 arriba cabe el molde entero (10).
    expect(NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.rungs.length)).toEqual([3, 5, 10, 10, 10, 10, 10]);
    expect(NADO_Z6_MANTENIMIENTO_LEVELS.flatMap((l) => l.rungs)).toHaveLength(58);
  });

  it("la dosis es la que declara el entrenador — 60·N s, sin suelos prestados", () => {
    expect(NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.declaredZoneSeconds)).toEqual([60, 120, 180, 240, 300, 360, 420]);
    const doses = NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.doseMeters);
    expect(doses).toEqual([75, 150, 250, 350, 400, 500, 600]);
    for (let i = 1; i < doses.length; i++) expect(doses[i]!).toBeGreaterThan(doses[i - 1]!);
    // Enlaza con el N8 del entrenador (700 m) sin salto ni solape.
    expect(doses.at(-1)!).toBeLessThan(700);
  });

  it("la forma de cada nivel la decide si el molde CABE, no el gusto", () => {
    for (const level of NADO_Z6_MANTENIMIENTO_LEVELS) {
      // El molde necesita un 100 con cola detrás en cada uno de sus dos bloques.
      const cabeElMolde = level.doseMeters >= 250;
      expect(level.shape, `N${level.level}`).toBe(cabeElMolde ? "molde" : "rampa_corta");
    }
  });

  it.each(NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => [l.level, l] as const))(
    "N%i cumple la ley dura de nado Z6 y la firma de su molde",
    (_n, level) => {
      const measured = measureLadder(level);
      expect(checkLadderLaw(level, measured)).toEqual([]);
    },
  );

  it("las rampas cortas agotan las piezas que caben en su dosis — ni una menos, ni inventada", () => {
    for (const level of NADO_Z6_MANTENIMIENTO_LEVELS.filter((l) => l.shape === "rampa_corta")) {
      const usadas = [...new Set(measureLadder(level).map((r) => r.longestBoutMeters))].sort((a, b) => a - b);
      expect(usadas, `N${level.level}`).toEqual(legalBoutLengths(level.doseMeters));
    }
    // Que es decir: 25/50/75 en N1 (el 100 no cabe en 75) y 25/50/75/100 en N2.
    expect(legalBoutLengths(75)).toEqual([25, 50, 75]);
    expect(legalBoutLengths(150)).toEqual([25, 50, 75, 100]);
  });

  it("ni un texto repetido en toda la columna", () => {
    const rungs = NADO_Z6_MANTENIMIENTO_LEVELS.flatMap((l) => l.rungs);
    expect(new Set(rungs).size).toBe(rungs.length);
  });
});
