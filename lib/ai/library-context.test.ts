import { describe, expect, it } from "vitest";

import {
  buildLibraryContextSection,
  type LibraryChatContext,
} from "@/lib/ai/library-context";

const base: LibraryChatContext = {
  view: "block",
  discipline: "natacion",
};

describe("buildLibraryContextSection", () => {
  it("devuelve cadena vacía con contexto inválido", () => {
    expect(buildLibraryContextSection(null)).toBe("");
    expect(buildLibraryContextSection({})).toBe("");
    expect(buildLibraryContextSection({ view: "block" })).toBe("");
  });

  it("incluye vista y disciplina del contexto válido", () => {
    const out = buildLibraryContextSection(base);
    expect(out).toContain("CONTEXTO DE LA BIBLIOTECA");
    expect(out).toContain("code: natacion");
  });

  it("incluye la búsqueda activa cuando hay query", () => {
    const out = buildLibraryContextSection({ ...base, query: "umbral" });
    expect(out).toContain('Búsqueda activa: "umbral"');
  });

  it("emite la instrucción de mejora con el workout_id cuando improveWorkoutId está presente", () => {
    const out = buildLibraryContextSection({ ...base, improveWorkoutId: 4321 });
    expect(out).toContain("#4321");
    expect(out).toContain("vary_swim_block");
    // El id concreto debe aparecer como argumento sugerido para la tool.
    expect(out).toContain("(4321)");
  });

  it("NO emite la instrucción de mejora si improveWorkoutId no es un entero válido", () => {
    const out = buildLibraryContextSection({
      ...base,
      improveWorkoutId: Number.NaN,
    });
    expect(out).not.toContain("MEJORARLO");
  });
});
