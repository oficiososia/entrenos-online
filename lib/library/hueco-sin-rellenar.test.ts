import { describe, it, expect } from "vitest";

import { esHuecoSinRellenar } from "./hueco-sin-rellenar";

/**
 * Los casos REALES de la celda natación·Z4·habilidad (bloques 614-623, leídos
 * de la base el 2026-08-17). Siete son huecos y tres son entrenos suyos.
 */
describe("esHuecoSinRellenar — el hueco que parece un entreno", () => {
  it("caza los siete huecos de su celda de natación Z4, con su volumen de zona", () => {
    const huecos: Array<[string, number]> = [
      ["475m continuo Z4", 475],
      ["600m continuo Z4", 600],
      ["975m continuo Z4", 975],
      ["1350m continuo Z4", 1350],
      ["1650m continuo Z4", 1650],
      ["1750m continuo Z4", 1750],
      ["1900m continuo Z4", 1900],
    ];
    for (const [texto, volumen] of huecos) {
      expect(esHuecoSinRellenar(texto, volumen, "Z4")).toBe(true);
    }
  });

  it("NO toca los tres entrenos suyos de esa misma celda", () => {
    const suyos: Array<[string, number]> = [
      ['6x50Z4 r=10" · R=100Z1 · 6x100Z4 r=15"', 800],
      ['3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"', 1150],
      ['5x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"', 1550],
    ];
    for (const [texto, volumen] of suyos) {
      expect(esHuecoSinRellenar(texto, volumen, "Z4")).toBe(false);
    }
  });

  it("un continuo SUYO no es un hueco: la cifra tiene que ser la del nivel", () => {
    // Él escribe continuos de verdad. Si el volumen no es el de zona, no es la
    // siembra: es una prescripción. Nunca se marca por parecerse.
    expect(esHuecoSinRellenar("1900m continuo Z4", 1650, "Z4")).toBe(false);
    expect(esHuecoSinRellenar("2000m continuo Z2", 2000, "Z4")).toBe(false);
  });

  it("un continuo con algo suyo dentro tampoco: la coincidencia es exacta", () => {
    expect(esHuecoSinRellenar("1900m continuo Z4 pull+palas", 1900, "Z4")).toBe(false);
    expect(esHuecoSinRellenar("1900m continuo Z4 sensación", 1900, "Z4")).toBe(false);
  });

  it("sin volumen de zona con el que comparar NO acusa a nadie", () => {
    // Un texto sin referencia es un texto. Suponer sería inventar el defecto.
    expect(esHuecoSinRellenar("1900m continuo Z4", null, "Z4")).toBe(false);
    expect(esHuecoSinRellenar("1900m continuo Z4", 1900, null)).toBe(false);
    expect(esHuecoSinRellenar(null, 1900, "Z4")).toBe(false);
  });

  it("tolera cómo esté escrito: el espacio y las mayúsculas no deciden", () => {
    expect(esHuecoSinRellenar("1900 m continuo Z4", 1900, "Z4")).toBe(true);
    expect(esHuecoSinRellenar("1900m continuo z4", 1900, "z4")).toBe(true);
    expect(esHuecoSinRellenar("  1900m continuo Z4  ", 1900, "Z4")).toBe(true);
  });
});
