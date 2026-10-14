import { describe, expect, it } from "vitest";

import { nombreCompletoNormalizado, palabrasDe, palabrasSignificativas } from "./nombres";

describe("nombres — las palabras de un nombre", () => {
  it("palabrasDe: minúsculas, sin tildes ni eñes, partido por lo que no es letra ni cifra, en orden", () => {
    expect(palabrasDe("  Ñandú-Pérez,  José_María ")).toEqual(["nandu", "perez", "jose", "maria"]);
  });

  it("palabrasDe: las tildes descompuestas (macOS) dan lo mismo que las compuestas", () => {
    expect(palabrasDe("Muñoz".normalize("NFD"))).toEqual(palabrasDe("Muñoz".normalize("NFC")));
  });

  it("palabrasSignificativas: sin partículas y sin repetidas", () => {
    expect([...palabrasSignificativas("Ortiz de la Zarate del Ortiz")].sort()).toEqual(["ortiz", "zarate"]);
  });

  it("nombreCompletoNormalizado: nombre + apellidos en un solo texto comparable", () => {
    expect(nombreCompletoNormalizado("Lucía", "GARRIDO  Sanz")).toBe("lucia garrido sanz");
    expect(nombreCompletoNormalizado("Lucia", "Garrido Sanz")).toBe(nombreCompletoNormalizado("LUCÍA", "garrido sanz"));
  });

  it("un nombre sin letras ni cifras no tiene palabras", () => {
    expect(palabrasDe("---")).toEqual([]);
    expect(palabrasSignificativas("de la")).toEqual(new Set());
  });
});
