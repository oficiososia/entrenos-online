import { describe, it, expect } from "vitest";

import {
  validateScaffoldCoord,
  isScaffoldCoordComplete,
  SCAFFOLD_OBJECTIVES,
} from "@/lib/library/catalog-scaffold";

const OBJ = SCAFFOLD_OBJECTIVES[0].code;

describe("validateScaffoldCoord", () => {
  it("acepta una coordenada completa y válida", () => {
    expect(
      validateScaffoldCoord({ zone_code: "Z3", objective_code: OBJ, level_n: 5 }),
    ).toBeNull();
    expect(
      isScaffoldCoordComplete({ zone_code: "Z3", objective_code: OBJ, level_n: 5 }),
    ).toBe(true);
  });

  it("exige zona antes que nada", () => {
    expect(
      validateScaffoldCoord({ zone_code: null, objective_code: OBJ, level_n: 5 }),
    ).toMatch(/zona/i);
  });

  it("rechaza una zona fuera del scaffold", () => {
    expect(
      validateScaffoldCoord({ zone_code: "Z9", objective_code: OBJ, level_n: 5 }),
    ).toMatch(/Z9/);
  });

  it("exige objetivo cuando falta", () => {
    expect(
      validateScaffoldCoord({ zone_code: "Z3", objective_code: null, level_n: 5 }),
    ).toMatch(/objetivo/i);
  });

  it("rechaza un objetivo inexistente", () => {
    expect(
      validateScaffoldCoord({
        zone_code: "Z3",
        objective_code: "no_existe",
        level_n: 5,
      }),
    ).toMatch(/objetivo/i);
  });

  it("exige nivel cuando falta", () => {
    expect(
      validateScaffoldCoord({ zone_code: "Z3", objective_code: OBJ, level_n: null }),
    ).toMatch(/nivel/i);
  });

  it("rechaza un nivel fuera de rango", () => {
    expect(
      validateScaffoldCoord({ zone_code: "Z3", objective_code: OBJ, level_n: 11 }),
    ).toMatch(/rango/i);
    expect(
      isScaffoldCoordComplete({ zone_code: "Z3", objective_code: OBJ, level_n: 0 }),
    ).toBe(false);
  });
});
