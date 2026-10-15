// ESPEJO de entrenos-atleta/lib/athlete/threshold-hr.test.ts — idéntico. Los tests del original, para que la copia no derive en silencio.
import { describe, it, expect } from "vitest";

import {
  estimarUmbralHr,
  normalizarSexo,
  PARAMETROS_UMBRAL_HR_POR_DEFECTO,
} from "./threshold-hr";

describe("normalizarSexo", () => {
  it("acepta las formas que trae `athletes.gender` de verdad", () => {
    for (const v of ["M", "male", "Hombre", "masculino", " h "]) {
      expect(normalizarSexo(v)).toBe("hombre");
    }
    for (const v of ["F", "female", "Mujer", "FEMENINO", "w"]) {
      expect(normalizarSexo(v)).toBe("mujer");
    }
  });

  it("todo lo demás es desconocido, sin adivinar", () => {
    expect(normalizarSexo(null)).toBe("desconocido");
    expect(normalizarSexo(undefined)).toBe("desconocido");
    expect(normalizarSexo("")).toBe("desconocido");
    expect(normalizarSexo("otro")).toBe("desconocido");
    expect(normalizarSexo(42)).toBe("desconocido");
  });
});

describe("estimarUmbralHr", () => {
  it("aplica el ancla de hombre (89,9% de Nuuttila 2025)", () => {
    const r = estimarUmbralHr(190, "hombre");
    // 190 × 0,899 = 170,81 → 171
    expect(r?.lpm).toBe(171);
    expect(r?.porcentajeLt2).toBeCloseTo(0.899, 3);
  });

  it("aplica el ancla de mujer, que va MÁS ALTA (91,7%)", () => {
    const r = estimarUmbralHr(190, "mujer");
    // 190 × 0,917 = 174,23 → 174
    expect(r?.lpm).toBe(174);
  });

  /**
   * El motivo entero de que esto sea por sexo. Los autores lo dicen: «same
   * fixed values should not be used for both sexes».
   */
  it("con el mismo HRmax, la mujer sale por encima del hombre", () => {
    const h = estimarUmbralHr(185, "hombre")!;
    const m = estimarUmbralHr(185, "mujer")!;
    expect(m.lpm).toBeGreaterThan(h.lpm);
  });

  it("sin sexo usa el punto medio y lo deja marcado", () => {
    const h = estimarUmbralHr(190, "hombre")!;
    const m = estimarUmbralHr(190, "mujer")!;
    const d = estimarUmbralHr(190, "desconocido")!;

    expect(d.sexoUsado).toBe("desconocido");
    expect(d.lpm).toBeGreaterThanOrEqual(h.lpm);
    expect(d.lpm).toBeLessThanOrEqual(m.lpm);
  });

  it("devuelve también LT1, y va por debajo de LT2", () => {
    const r = estimarUmbralHr(190, "hombre")!;
    expect(r.lpmLt1).toBe(150); // 190 × 0,789 = 149,9
    expect(r.lpmLt1).toBeLessThan(r.lpm);
  });

  it("enseña el margen en latidos: la cifra NO es una medición", () => {
    const r = estimarUmbralHr(180, "hombre")!;
    // 180 × 0,023 ≈ 4 lpm — coherente con los 2,8-5,2 lpm publicados.
    expect(r.margenLpm).toBe(4);
  });

  it("nunca inventa un umbral sin HRmax", () => {
    expect(estimarUmbralHr(null, "hombre")).toBeNull();
    expect(estimarUmbralHr(undefined, "hombre")).toBeNull();
    expect(estimarUmbralHr(0, "hombre")).toBeNull();
    expect(estimarUmbralHr(-10, "hombre")).toBeNull();
    expect(estimarUmbralHr(Number.NaN, "hombre")).toBeNull();
  });

  it("los porcentajes son de doctrina: el entrenador los recalibra", () => {
    const r = estimarUmbralHr(200, "hombre", {
      ...PARAMETROS_UMBRAL_HR_POR_DEFECTO,
      hombre: { lt1: 0.75, lt2: 0.85 },
    });
    expect(r?.lpm).toBe(170);
  });
});
