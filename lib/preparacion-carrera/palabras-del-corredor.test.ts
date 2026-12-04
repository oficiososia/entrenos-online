import { describe, expect, it } from "vitest";

import { EXPLICACION_DEL_CALOR, nivelDeCalor, PALABRA_DEL_CALOR } from "./palabras-del-corredor";
import { PARAMETROS_POR_DEFECTO } from "./reglas";

describe("las palabras del corredor (juez de producto, 4-dic)", () => {
  it("el WBGT es «calor para correr» con las bandas de bebida de H1", () => {
    const { wbgt_moderada_c, wbgt_alta_c } = PARAMETROS_POR_DEFECTO.H1;
    expect(nivelDeCalor(14.3)).toBe("bajo");
    expect(nivelDeCalor(wbgt_moderada_c.valor)).toBe("moderado");
    expect(nivelDeCalor(wbgt_alta_c.valor)).toBe("alto");
    expect(nivelDeCalor(null)).toBeNull();
    expect(PALABRA_DEL_CALOR.bajo).toBe("Bajo");
  });

  it("la explicación no lleva ninguna cifra en °C", () => {
    expect(EXPLICACION_DEL_CALOR).not.toMatch(/\d/);
    expect(EXPLICACION_DEL_CALOR).toContain("termómetro");
  });
});
