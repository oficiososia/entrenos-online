import { describe, expect, it } from "vitest";

import { codigoQr } from "./codigo-qr";

/** La matriz que dibuja la ruta (cada `M x y h n v1 h-n z` es una racha de `n` módulos oscuros en la fila `y`). */
function matriz(c: { lado: number; ruta: string }): boolean[][] {
  const m = Array.from({ length: c.lado }, () => Array<boolean>(c.lado).fill(false));
  for (const [, x, y, n] of c.ruta.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(n); i++) m[Number(y)]![Number(x) + i] = true;
  }
  return m;
}

/** El patrón de localización (7 × 7: borde oscuro, anillo claro, centro 3 × 3 oscuro) con la esquina en (x, y). */
function esLocalizador(m: boolean[][], x: number, y: number): boolean {
  for (let j = 0; j < 7; j++)
    for (let i = 0; i < 7; i++) {
      const borde = i === 0 || j === 0 || i === 6 || j === 6;
      const centro = i >= 2 && i <= 4 && j >= 2 && j <= 4;
      if (m[y + j]![x + i] !== (borde || centro)) return false;
    }
  return true;
}

describe("codigoQr", () => {
  const ENLACE = "https://entrenos-atleta.vercel.app/preparar/borja-langarica/maraton-valencia-2026";

  it("un enlace da un QR de verdad: lado 4·v + 17 y los tres localizadores en su sitio", () => {
    const c = codigoQr(ENLACE)!;
    expect(c).not.toBeNull();
    expect((c.lado - 17) % 4).toBe(0);
    const m = matriz(c);
    expect(esLocalizador(m, 0, 0)).toBe(true);
    expect(esLocalizador(m, c.lado - 7, 0)).toBe(true);
    expect(esLocalizador(m, 0, c.lado - 7)).toBe(true);
    expect(esLocalizador(m, c.lado - 7, c.lado - 7)).toBe(false);
  });

  it("es determinista y cambia con el enlace", () => {
    expect(codigoQr(ENLACE)).toEqual(codigoQr(ENLACE));
    expect(codigoQr(ENLACE)!.ruta).not.toBe(codigoQr(`${ENLACE}?g=club`)!.ruta);
  });

  it("vacío o nulo: sin QR", () => {
    expect(codigoQr("")).toBeNull();
    expect(codigoQr("   ")).toBeNull();
    expect(codigoQr(null)).toBeNull();
  });
});
