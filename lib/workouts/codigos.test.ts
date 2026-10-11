import { describe, expect, it } from "vitest";

import { asDisciplineCode, asZoneCode, isDisciplineCode, isZoneCode } from "./codigos";

describe("codigos de dominio", () => {
  it("disciplina: las tres de resistencia y nada más", () => {
    for (const c of ["natacion", "ciclismo", "carrera"]) expect(isDisciplineCode(c)).toBe(true);
    for (const c of ["gimnasio", "", "Natacion", "constructor", null, undefined]) {
      expect(isDisciplineCode(c)).toBe(false);
    }
    expect(asDisciplineCode("carrera")).toBe("carrera");
    expect(asDisciplineCode("gimnasio")).toBeNull();
    expect(asDisciplineCode(null)).toBeNull();
  });

  it("zona: Z1…Z8 exactos", () => {
    for (let i = 1; i <= 8; i++) expect(isZoneCode(`Z${i}`)).toBe(true);
    for (const c of ["Z0", "Z9", "z1", "Z1 ", "Z7a", "", "__proto__", null, undefined]) {
      expect(isZoneCode(c)).toBe(false);
    }
    expect(asZoneCode("Z4")).toBe("Z4");
    expect(asZoneCode("Z10")).toBeNull();
  });
});
