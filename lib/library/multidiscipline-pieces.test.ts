import { describe, it, expect } from "vitest";

import {
  SHARED_MULTIDISC_CODES,
  shouldIncludeMultidisciplinePieces,
} from "@/lib/library/queries";

/**
 * Palanca doble — discipline_id nullable: el selector de piezas
 * (`getWarmupOrCooldownTemplatesRaw`) debe ofrecer las piezas MULTIDISCIPLINA
 * (workout_sessions.discipline_id IS NULL) a bici y carrera, PERO NO a natación
 * (su calentamiento es propio y varía por IA).
 * Ver docs/specs/entrenos-complejos/arco-calentamientos.md.
 */
describe("shouldIncludeMultidisciplinePieces", () => {
  it("incluye las multidisciplina cuando NO hay filtro (biblioteca completa)", () => {
    expect(shouldIncludeMultidisciplinePieces([])).toBe(true);
  });

  it("incluye las multidisciplina al pedir BICI (ciclismo)", () => {
    expect(shouldIncludeMultidisciplinePieces(["ciclismo"])).toBe(true);
  });

  it("incluye las multidisciplina al pedir CARRERA", () => {
    expect(shouldIncludeMultidisciplinePieces(["carrera"])).toBe(true);
  });

  it("NO incluye las multidisciplina al pedir SOLO natación", () => {
    expect(shouldIncludeMultidisciplinePieces(["natacion"])).toBe(false);
  });

  it("incluye si el filtro mezcla natación con una disciplina que comparte", () => {
    expect(shouldIncludeMultidisciplinePieces(["natacion", "ciclismo"])).toBe(
      true,
    );
  });

  it("las disciplinas que comparten son exactamente ciclismo y carrera", () => {
    expect([...SHARED_MULTIDISC_CODES].sort()).toEqual(["carrera", "ciclismo"]);
    expect(SHARED_MULTIDISC_CODES.has("natacion")).toBe(false);
  });
});
