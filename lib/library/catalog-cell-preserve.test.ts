import { describe, it, expect } from "vitest";

import { reparseoDestruyeMedida } from "@/lib/library/catalog-cell-core";

/**
 * El guardarraíl del upsert: guardar una celda re-parsea su texto, y hay 54
 * celdas del catálogo cuyo texto el parser todavía no mide bien. Sin esto,
 * abrirlas y pulsar Guardar sin tocar nada las vaciaba en silencio.
 */
describe("reparseoDestruyeMedida", () => {
  const base = {
    textoNuevo: "9x300/100Z1 (95%RZ6)",
    textoGuardado: "9x300/100Z1 (95%RZ6)",
    medidaGuardada: 2700,
    medidaNueva: 1,
  };

  it("protege el caso real: mismo texto, el parser mide 1 en vez de 2700", () => {
    expect(reparseoDestruyeMedida(base)).toBe(true);
  });

  it("protege también cuando el re-parseo no mide nada", () => {
    expect(reparseoDestruyeMedida({ ...base, medidaNueva: null })).toBe(true);
    expect(reparseoDestruyeMedida({ ...base, medidaNueva: 0 })).toBe(true);
  });

  it("NO se mete si el entrenador cambió el texto: manda él", () => {
    expect(
      reparseoDestruyeMedida({ ...base, textoNuevo: "9x300/100Z1" }),
    ).toBe(false);
  });

  it("ignora diferencias de espaciado al comparar el texto", () => {
    expect(
      reparseoDestruyeMedida({
        ...base,
        textoNuevo: "9x300/100Z1   (95%RZ6)",
        textoGuardado: "9x300/100Z1 (95%RZ6)",
      }),
    ).toBe(true);
  });

  it("deja pasar las diferencias pequeñas: esto no es un detector de redondeo", () => {
    expect(reparseoDestruyeMedida({ ...base, medidaNueva: 2650 })).toBe(false);
    expect(reparseoDestruyeMedida({ ...base, medidaNueva: 1400 })).toBe(false);
  });

  it("corta justo por debajo de la mitad", () => {
    expect(reparseoDestruyeMedida({ ...base, medidaNueva: 1350 })).toBe(false);
    expect(reparseoDestruyeMedida({ ...base, medidaNueva: 1349 })).toBe(true);
  });

  it("sin medida guardada no hay nada que proteger", () => {
    expect(reparseoDestruyeMedida({ ...base, medidaGuardada: null })).toBe(false);
    expect(reparseoDestruyeMedida({ ...base, medidaGuardada: 0 })).toBe(false);
  });

  it("una celda nueva (sin texto guardado) nunca se protege", () => {
    expect(
      reparseoDestruyeMedida({ ...base, textoGuardado: null }),
    ).toBe(false);
    expect(reparseoDestruyeMedida({ ...base, textoGuardado: "" })).toBe(false);
  });

  it("un texto nuevo vacío no cuenta como «el mismo texto»", () => {
    expect(
      reparseoDestruyeMedida({ ...base, textoNuevo: "  ", textoGuardado: "  " }),
    ).toBe(false);
  });
});
