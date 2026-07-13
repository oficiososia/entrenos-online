import { describe, it, expect } from "vitest";

import { resolveMethodologyCode } from "./resolve-methodology-code";
import { METHODOLOGY_CODES } from "./queries";

describe("resolveMethodologyCode — passthrough de códigos canónicos", () => {
  it.each(METHODOLOGY_CODES)("devuelve el código tal cual para '%s'", (code) => {
    expect(resolveMethodologyCode(code)).toBe(code);
  });

  it("tolera mayúsculas en un código canónico", () => {
    expect(resolveMethodologyCode("PYRAMIDAL")).toBe("pyramidal");
  });

  it("tolera mayúsculas mixtas + espacios sobrantes en un código canónico", () => {
    expect(resolveMethodologyCode("  Polarized_80_20  ")).toBe("polarized_80_20");
  });
});

describe("resolveMethodologyCode — alias en español (cada uno del enunciado)", () => {
  const cases: Array<[string, string]> = [
    // polarized_80_20
    ["polarizado", "polarized_80_20"],
    ["polarizada", "polarized_80_20"],
    ["polarizado 80/20", "polarized_80_20"],
    ["80-20", "polarized_80_20"],
    ["80/20", "polarized_80_20"],
    // pyramidal
    ["piramidal", "pyramidal"],
    // threshold_sweet_spot
    ["umbral", "threshold_sweet_spot"],
    ["sweet spot", "threshold_sweet_spot"],
    ["sweetspot", "threshold_sweet_spot"],
    // friel
    ["friel", "friel"],
    // block_issurin
    ["bloques", "block_issurin"],
    ["issurin", "block_issurin"],
    ["por bloques", "block_issurin"],
    // linear_matveyev
    ["lineal", "linear_matveyev"],
    ["matveyev", "linear_matveyev"],
    ["clasica", "linear_matveyev"],
    // cejuela
    ["cejuela", "cejuela"],
    // daniels_vdot
    ["daniels", "daniels_vdot"],
    ["vdot", "daniels_vdot"],
    // pfitzinger
    ["pfitzinger", "pfitzinger"],
    ["pfitz", "pfitzinger"],
  ];

  it.each(cases)("'%s' -> %s", (input, expected) => {
    expect(resolveMethodologyCode(input)).toBe(expected);
  });
});

describe("resolveMethodologyCode — case-insensitive y sin tildes", () => {
  it("mayúsculas totales en un alias de una palabra", () => {
    expect(resolveMethodologyCode("POLARIZADA")).toBe("polarized_80_20");
    expect(resolveMethodologyCode("PIRAMIDAL")).toBe("pyramidal");
  });

  it("primera letra en mayúscula (Capitalizado)", () => {
    expect(resolveMethodologyCode("Umbral")).toBe("threshold_sweet_spot");
    expect(resolveMethodologyCode("Bloques")).toBe("block_issurin");
  });

  it("con tilde explícita: 'clásica' (con á) resuelve igual que 'clasica'", () => {
    expect(resolveMethodologyCode("clásica")).toBe("linear_matveyev");
    expect(resolveMethodologyCode("Clásica")).toBe("linear_matveyev");
    expect(resolveMethodologyCode("CLÁSICA")).toBe("linear_matveyev");
  });

  it("mayúsculas + espacios en un alias multi-palabra", () => {
    expect(resolveMethodologyCode("SWEET SPOT")).toBe("threshold_sweet_spot");
    expect(resolveMethodologyCode("Por Bloques")).toBe("block_issurin");
  });

  it("espacios sobrantes alrededor del alias", () => {
    expect(resolveMethodologyCode("  umbral  ")).toBe("threshold_sweet_spot");
    expect(resolveMethodologyCode(" pfitz ")).toBe("pfitzinger");
  });

  it("espacios internos repetidos se colapsan", () => {
    expect(resolveMethodologyCode("sweet   spot")).toBe("threshold_sweet_spot");
    expect(resolveMethodologyCode("por    bloques")).toBe("block_issurin");
  });
});

describe("resolveMethodologyCode — casos vacíos (sin metodología, no es un error)", () => {
  it("null -> null", () => {
    expect(resolveMethodologyCode(null)).toBeNull();
  });

  it("undefined -> null", () => {
    expect(resolveMethodologyCode(undefined)).toBeNull();
  });

  it("cadena vacía -> null", () => {
    expect(resolveMethodologyCode("")).toBeNull();
  });

  it("solo espacios -> null", () => {
    expect(resolveMethodologyCode("   ")).toBeNull();
  });
});

describe("resolveMethodologyCode — desconocido: nunca inventa un código", () => {
  it("string sin relación con ninguna metodología -> null", () => {
    expect(resolveMethodologyCode("vo2max")).toBeNull();
    expect(resolveMethodologyCode("metodologia inexistente")).toBeNull();
  });

  it("código con forma de código canónico pero inventado -> null", () => {
    expect(resolveMethodologyCode("fake_methodology")).toBeNull();
    expect(resolveMethodologyCode("polarized_60_40")).toBeNull();
  });

  it("substring de un alias válido no machea (no es fuzzy matching)", () => {
    expect(resolveMethodologyCode("polar")).toBeNull();
    expect(resolveMethodologyCode("bloque")).toBeNull(); // alias real es "bloques", plural
  });

  it("es determinista: misma entrada siempre devuelve el mismo resultado", () => {
    const a = resolveMethodologyCode("polarizada");
    const b = resolveMethodologyCode("polarizada");
    const c = resolveMethodologyCode("algo-desconocido");
    const d = resolveMethodologyCode("algo-desconocido");
    expect(a).toBe(b);
    expect(c).toBe(d);
  });
});
