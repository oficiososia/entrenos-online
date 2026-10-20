import { describe, expect, it } from "vitest";

import { comprobarCorte, CORTE_DE_TEMPORADA, etiquetaDeTemporada, temporadaDe } from "./temporada";

describe("temporadaDe — el corte por defecto, el 1 de noviembre", () => {
  it("es un parámetro con nombre: noviembre → octubre", () => {
    expect(CORTE_DE_TEMPORADA).toEqual({ mes: 11, dia: 1 });
  });

  it("el 1-nov abre la temporada nueva y el 31-oct cierra la anterior", () => {
    expect(temporadaDe("2025-10-31")).toEqual({ inicio: "2024-11-01", fin: "2025-10-31", etiqueta: "24/25" });
    expect(temporadaDe("2025-11-01")).toEqual({ inicio: "2025-11-01", fin: "2026-10-31", etiqueta: "25/26" });
  });

  it("de noviembre a diciembre es la temporada que empieza ese año; de enero a octubre, la que empezó el anterior", () => {
    expect(temporadaDe("2025-12-14").etiqueta).toBe("25/26");
    expect(temporadaDe("2026-01-02").etiqueta).toBe("25/26");
    expect(temporadaDe("2026-07-01").etiqueta).toBe("25/26");
    expect(temporadaDe("2026-10-20").etiqueta).toBe("25/26");
  });

  it("un año bisiesto dentro no mueve el fin", () => {
    expect(temporadaDe("2024-02-29")).toEqual({ inicio: "2023-11-01", fin: "2024-10-31", etiqueta: "23/24" });
  });

  it("el cambio de siglo no rompe la etiqueta", () => {
    expect(temporadaDe("2099-12-01").etiqueta).toBe("99/00");
  });
});

describe("temporadaDe — con otro corte", () => {
  it("el del 1-jul (el de antes del 20-oct) sigue disponible pasándolo", () => {
    const julio = { mes: 7, dia: 1 };
    expect(temporadaDe("2025-06-30", julio)).toEqual({ inicio: "2024-07-01", fin: "2025-06-30", etiqueta: "24/25" });
    expect(temporadaDe("2025-07-01", julio)).toEqual({ inicio: "2025-07-01", fin: "2026-06-30", etiqueta: "25/26" });
  });

  it("un corte a mitad de mes: el 15-sep", () => {
    expect(temporadaDe("2025-09-14", { mes: 9, dia: 15 })).toEqual({ inicio: "2024-09-15", fin: "2025-09-14", etiqueta: "24/25" });
    expect(temporadaDe("2025-09-15", { mes: 9, dia: 15 }).inicio).toBe("2025-09-15");
  });

  it("el 1-ene: la temporada es el año natural", () => {
    expect(temporadaDe("2025-06-01", { mes: 1, dia: 1 })).toEqual({ inicio: "2025-01-01", fin: "2025-12-31", etiqueta: "2025" });
  });

  it("un corte que no existe todos los años se niega en voz alta", () => {
    expect(() => temporadaDe("2025-01-01", { mes: 2, dia: 29 })).toThrow(RangeError);
    expect(() => comprobarCorte({ mes: 13, dia: 1 })).toThrow(RangeError);
    expect(() => comprobarCorte({ mes: 0, dia: 1 })).toThrow(RangeError);
  });
});

describe("etiquetaDeTemporada — de las fechas guardadas, sea cual sea su corte", () => {
  it("una fila cortada el 1-jul sigue diciendo de qué años es", () => {
    expect(etiquetaDeTemporada("2024-07-01", "2025-06-30")).toBe("24/25");
    expect(etiquetaDeTemporada("2024-11-01", "2025-10-31")).toBe("24/25");
  });
});
