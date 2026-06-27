/**
 * Tests para `deriveDictatedDescription` (helper PURO).
 *
 * Cubre la cascada de derivación de la `description` de un entreno dictado, que
 * evita el bug P1 "la celda queda con el label de fallback y pierde el entreno":
 *   1. notas del coach (prosa) si las hay;
 *   2. si no, la NOTACIÓN legible serializada del esqueleto `laps`;
 *   3. último recurso: marcador "Entreno dictado por voz".
 */

import { describe, it, expect } from "vitest";

import { deriveDictatedDescription } from "./dictated-description";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/** Esqueleto típico de un dictado de solo notación (8x100 Z3 c/1'45). */
const NOTATION_STRUCTURE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 8,
      children: [
        {
          type: "interval",
          distance_m: 100,
          target: { zone: "Z3" },
          send_off_s: 105,
        },
      ],
    },
  ],
};

describe("deriveDictatedDescription — cascada", () => {
  it("usa las notas del coach cuando hay prosa", () => {
    const out = deriveDictatedDescription(
      "  Crol suave, céntrate en el agarre.  ",
      NOTATION_STRUCTURE,
      "natacion",
    );
    expect(out).toBe("Crol suave, céntrate en el agarre.");
  });

  it("deriva la notación legible del esqueleto cuando NO hay prosa", () => {
    const out = deriveDictatedDescription("", NOTATION_STRUCTURE, "natacion");
    // No debe caer al marcador: la celda muestra el entreno real.
    expect(out).not.toBe("Entreno dictado por voz");
    expect(out.length).toBeGreaterThan(0);
    // Debe reflejar la notación serializada (8 repes de 100 en Z3).
    expect(out).toContain("8x100Z3");
  });

  it("notas en blanco (solo espacios) también caen a la notación", () => {
    const out = deriveDictatedDescription("   ", NOTATION_STRUCTURE, "natacion");
    expect(out).toContain("8x100Z3");
  });

  it("cae al marcador solo si no hay ni prosa ni esqueleto serializable", () => {
    expect(deriveDictatedDescription("", null, "natacion")).toBe(
      "Entreno dictado por voz",
    );
    expect(deriveDictatedDescription("", undefined, "natacion")).toBe(
      "Entreno dictado por voz",
    );
  });

  it("serializa según la disciplina pasada (agnóstico, no clavado a natación)", () => {
    const cycling: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            { type: "interval", duration_s: 1200, target: { zone: "Z4" } },
          ],
        },
      ],
    };
    const out = deriveDictatedDescription("", cycling, "ciclismo");
    expect(out).not.toBe("Entreno dictado por voz");
    // 1200 s → 20' en notación de tiempo.
    expect(out).toContain("4x20'Z4");
  });
});
