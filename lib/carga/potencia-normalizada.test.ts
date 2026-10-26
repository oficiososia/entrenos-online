import { describe, expect, it } from "vitest";

import { potenciaNormalizada, VENTANA_NP_S } from "./potencia-normalizada";

const constante = (w: number, s: number) => Array.from({ length: s }, () => w);

describe("potenciaNormalizada", () => {
  it("a potencia constante, la NP es esa potencia", () => {
    expect(potenciaNormalizada(constante(250, 3600))).toBe(250);
  });

  it("con cambios de ritmo, la NP queda por ENCIMA de la media (por eso el TSS no puede ir con la media)", () => {
    // 1 h alternando 5 min a 350 W y 5 min a 150 W: media 250 W.
    const serie = Array.from({ length: 6 }, () => [...constante(350, 300), ...constante(150, 300)]).flat();
    const media = serie.reduce((a, b) => a + b, 0) / serie.length;
    expect(media).toBe(250);
    const np = potenciaNormalizada(serie)!;
    // Cuenta a mano sin las transiciones de 30 s: ((350⁴ + 150⁴) / 2)^¼ ≈ 296 W.
    expect(np).toBeGreaterThan(285);
    expect(np).toBeLessThan(300);
  });

  it("una muestra sin vatios cuenta como 0 W, igual que en la MMP", () => {
    const conHueco = [...constante(300, 600), ...Array.from({ length: 600 }, () => null), ...constante(300, 600)];
    const np = potenciaNormalizada(conHueco)!;
    expect(np).toBeLessThan(300);
    expect(np).toBeGreaterThan(200);
  });

  it("respeta el tamaño del cubo: a cubos de 5 s la ventana son 6 muestras", () => {
    expect(potenciaNormalizada(constante(200, 6), 5)).toBe(200);
    expect(potenciaNormalizada(constante(200, 5), 5)).toBeNull();
  });

  it("con la «grabación inteligente» (una muestra cada 4 s) da la NP de la serie por segundo", () => {
    // 20 min alternando 1 min a 300 W y 1 min a 150 W, grabados cada 4 s.
    const t: number[] = [];
    const cada4: number[] = [];
    const porSegundo: number[] = [];
    for (let s = 0; s < 1200; s++) {
      const w = Math.floor(s / 60) % 2 === 0 ? 300 : 150;
      porSegundo.push(w);
      if (s % 4 === 3) {
        t.push(s);
        cada4.push(w);
      }
    }
    expect(potenciaNormalizada(cada4, 1, t)).toBe(potenciaNormalizada(porSegundo));
    // Sin los instantes, cada muestra contaba 1 s y la ventana de 30 s eran 2 min.
    expect(potenciaNormalizada(cada4)).not.toBe(potenciaNormalizada(porSegundo));
  });

  it("sin una ventana entera, o sin un vatio, no hay NP", () => {
    expect(potenciaNormalizada(constante(300, VENTANA_NP_S - 1))).toBeNull();
    expect(potenciaNormalizada(constante(0, 3600))).toBeNull();
    expect(potenciaNormalizada([])).toBeNull();
  });
});
