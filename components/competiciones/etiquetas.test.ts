import { describe, expect, it } from "vitest";

import { aplicaLaD7 } from "./etiquetas";

describe("aplicaLaD7: «D-7» en rojo solo si se rehace a D-7", () => {
  it("una guía sin entregar: no, aunque la fila diga `revisar` (el valor por defecto de la columna)", () => {
    expect(aplicaLaD7("guia", null, false)).toBe(false);
    expect(aplicaLaD7("guia", "revisar", false)).toBe(false);
  });
  it("entregada, manda el modo elegido al aprobar", () => {
    expect(aplicaLaD7("guia", "sin_d7", true)).toBe(false);
    expect(aplicaLaD7("guia", "revisar", true)).toBe(true);
    expect(aplicaLaD7("personal", "sin_d7", true)).toBe(false);
  });
  it("un personal sin entregar: sí (su defecto se rehace)", () => {
    expect(aplicaLaD7("personal", null, false)).toBe(true);
  });
});
