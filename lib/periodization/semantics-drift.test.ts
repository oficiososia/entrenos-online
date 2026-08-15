import { describe, it, expect } from "vitest";

import {
  detectSemanticDrift,
  UMBRALES_DRIFT_POR_DEFECTO,
} from "@/lib/periodization/semantics-drift";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";

function sem(over: Partial<ProgressionSemantics> = {}): ProgressionSemantics {
  return {
    v: 1,
    direccion: "rotacion",
    volumenZona: "constante",
    esqueleto: null,
    perilla: null,
    linealidad: null,
    confianza: "alta",
    origen: "coach",
    flags: [],
    nota: null,
    ...over,
  };
}

describe("detectSemanticDrift — la mecánica contradice la lectura", () => {
  it("rotación medida como densidad: falta el flag (caso del bloque 124)", () => {
    const r = detectSemanticDrift({
      semantics: sem({ direccion: "rotacion" }),
      mechanic: "densidad",
      hardnessSpan: -0.324,
    });
    expect(r.faltan.map((f) => f.flag)).toContain("mecanica_contradice");
    expect(r.faltan[0]!.motivo).toContain("densidad");
  });

  it("si el flag YA está declarado, no hay drift", () => {
    const r = detectSemanticDrift({
      semantics: sem({ direccion: "rotacion", flags: ["mecanica_contradice"] }),
      mechanic: "densidad",
      hardnessSpan: -0.324,
    });
    expect(r.esperados.map((f) => f.flag)).toContain("mecanica_contradice");
    expect(r.faltan).toHaveLength(0);
  });

  it("`mixta` y `plana` no afirman dirección: no contradicen nada", () => {
    for (const mechanic of ["mixta", "plana"] as const) {
      const r = detectSemanticDrift({
        semantics: sem({ direccion: "rotacion" }),
        mechanic,
        hardnessSpan: 0.4,
      });
      expect(r.faltan, mechanic).toHaveLength(0);
    }
  });

  it("hacia_continuo con mecánica direccional es COHERENTE, no drift", () => {
    const r = detectSemanticDrift({
      semantics: sem({ direccion: "hacia_continuo" }),
      mechanic: "consolidacion",
      hardnessSpan: 0.5,
    });
    expect(r.faltan).toHaveLength(0);
  });
});

describe("detectSemanticDrift — la dureza está ciega", () => {
  it("volumen creciente y dureza que no se mueve", () => {
    const r = detectSemanticDrift({
      semantics: sem({ volumenZona: "creciente" }),
      mechanic: "plana",
      hardnessSpan: 0.01,
    });
    expect(r.faltan.map((f) => f.flag)).toContain("dureza_ciega");
  });

  it("volumen constante no exige que la dureza se mueva", () => {
    const r = detectSemanticDrift({
      semantics: sem({ volumenZona: "constante" }),
      mechanic: "plana",
      hardnessSpan: 0.01,
    });
    expect(r.faltan.map((f) => f.flag)).not.toContain("dureza_ciega");
  });

  it("sin dureza medida no se inventa el diagnóstico", () => {
    const r = detectSemanticDrift({
      semantics: sem({ volumenZona: "creciente" }),
      mechanic: null,
      hardnessSpan: null,
    });
    expect(r.faltan).toHaveLength(0);
  });

  it("el umbral es doctrina y se puede mover", () => {
    const entrada = {
      semantics: sem({ volumenZona: "creciente" }),
      mechanic: "plana" as const,
      hardnessSpan: 0.2,
    };
    expect(detectSemanticDrift(entrada).faltan).toHaveLength(0);
    const estricto = detectSemanticDrift(entrada, {
      ...UMBRALES_DRIFT_POR_DEFECTO,
      durezaCiega: 0.3,
    });
    expect(estricto.faltan.map((f) => f.flag)).toContain("dureza_ciega");
  });
});

describe("detectSemanticDrift — la señal va al revés", () => {
  it("dice hacia_continuo y la dureza baja", () => {
    const r = detectSemanticDrift({
      semantics: sem({ direccion: "hacia_continuo" }),
      mechanic: "mixta",
      hardnessSpan: -0.4,
    });
    expect(r.faltan.map((f) => f.flag)).toContain("senal_contradice_lectura");
  });

  it("una bajada minúscula no es una contradicción", () => {
    const r = detectSemanticDrift({
      semantics: sem({ direccion: "hacia_continuo" }),
      mechanic: "mixta",
      hardnessSpan: -0.01,
    });
    expect(r.faltan).toHaveLength(0);
  });
});

describe("detectSemanticDrift — límites", () => {
  it("sin semántica no hay contradicción posible", () => {
    const r = detectSemanticDrift({
      semantics: null,
      mechanic: "densidad",
      hardnessSpan: -0.9,
    });
    expect(r).toEqual({ esperados: [], faltan: [], sobran: [] });
  });

  it("un flag declarado que los números no sostienen sale como «sobra»", () => {
    const r = detectSemanticDrift({
      semantics: sem({ direccion: "hacia_continuo", flags: ["mecanica_contradice"] }),
      mechanic: "consolidacion",
      hardnessSpan: 0.5,
    });
    expect(r.sobran).toEqual(["mecanica_contradice"]);
    expect(r.faltan).toHaveLength(0);
  });

  it("no juzga flags fuera de su competencia", () => {
    const r = detectSemanticDrift({
      semantics: sem({ flags: ["deriva_pieza_larga", "za_falsos_parser"] }),
      mechanic: "mixta",
      hardnessSpan: 0.3,
    });
    expect(r.sobran).toHaveLength(0);
  });
});
