/**
 * La propuesta de N1–N7 de `natación × Z6 × mantenimiento`, medida.
 *
 * Ninguna cifra de la tabla del doc está estimada: sale de este test, que
 * parsea y mide los 70 peldaños con las mismas herramientas del catálogo.
 */
import { describe, expect, it } from "vitest";

import { NADO_Z6_MANTENIMIENTO_LEVELS } from "@/lib/library/columna-nado-z6-mantenimiento";
import { checkLadderLaw, measureLadder } from "@/lib/library/nado-z6-ladder-law";

describe("columna natación Z6 · mantenimiento — peldaños N1–N7", () => {
  it("cubre los siete niveles huérfanos con diez peldaños cada uno", () => {
    expect(NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const level of NADO_Z6_MANTENIMIENTO_LEVELS) {
      expect(level.rungs, `N${level.level}`).toHaveLength(10);
    }
  });

  it("la dosis crece con el nivel y enlaza con el N8 del entrenador (700 m)", () => {
    const doses = NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => l.doseMeters);
    expect(doses).toEqual([250, 250, 250, 350, 400, 500, 600]);
    for (let i = 1; i < doses.length; i++) expect(doses[i]!).toBeGreaterThanOrEqual(doses[i - 1]!);
    expect(doses.at(-1)!).toBeLessThan(700);
  });

  it.each(NADO_Z6_MANTENIMIENTO_LEVELS.map((l) => [l.level, l] as const))(
    "N%i cumple la ley dura de nado Z6 y la firma del molde",
    (_n, level) => {
      const measured = measureLadder(level);
      expect(checkLadderLaw(level, measured)).toEqual([]);
    },
  );

  it("los 70 peldaños son textos distintos — ni uno repetido en toda la columna", () => {
    const seen = new Map<string, string>();
    for (const level of NADO_Z6_MANTENIMIENTO_LEVELS) {
      level.rungs.forEach((text, i) => {
        const clash = seen.get(text);
        expect(clash, `N${level.level} v${i + 1} repite el texto de ${clash}`).toBeUndefined();
        seen.set(text, `N${level.level} v${i + 1}`);
      });
    }
    expect(seen.size).toBe(70);
  });
});
