import { describe, it, expect } from "vitest";

import { escalarANivel, type SerieEscalable } from "./escalado-nivel";
import {
  reescalarMetros,
  reescalarDuraciones,
} from "./rescale-notation";
import { redondearAPiscina, pasoDePiscina } from "./grano";

const nado = { measure: "meters" as const, discipline: "natacion" as const };
const bici = { measure: "seconds" as const, discipline: "ciclismo" as const };

/* ========================================================================== */
/* La piscina manda                                                            */
/* ========================================================================== */

describe("redondearAPiscina — restricción DURA de su doctrina", () => {
  it("nunca produce una distancia que no se pueda nadar", () => {
    for (const paso of [25, 50] as const) {
      for (const m of [37.5, 180, 187.5, 1, 260, 999]) {
        const r = redondearAPiscina(m, paso);
        expect(r % paso).toBe(0);
        expect(r).toBeGreaterThanOrEqual(paso);
      }
    }
  });

  it('«NO EXISTE un "4x180"»', () => {
    expect(redondearAPiscina(180, 25)).toBe(175);
    expect(redondearAPiscina(180, 50)).toBe(200);
  });

  it("en un empate, al bajar redondea hacia abajo (si no, no hay escalón)", () => {
    // 8x50Z6 al 75% = 37,5. Hacia arriba vuelve a 50 y no baja nada.
    expect(redondearAPiscina(37.5, 25, true)).toBe(25);
    expect(redondearAPiscina(37.5, 25, false)).toBe(50);
    // Su propio ejemplo: el 75% de 250 es 187,5 → 175 (abajo) o 200 (arriba).
    expect(redondearAPiscina(187.5, 25, true)).toBe(175);
    expect(redondearAPiscina(187.5, 25, false)).toBe(200);
  });

  it("paso 50 solo si el entreno ya va de 50 en 50", () => {
    expect(pasoDePiscina([400, 200, 100])).toBe(50);
    expect(pasoDePiscina([75, 100])).toBe(25);
  });
});

/* ========================================================================== */
/* Mecánica (b) sobre su notación real                                        */
/* ========================================================================== */

describe("reescalarMetros — el ejemplo que él aprobó", () => {
  it("8x100 → 8x75 conservando material, estilo y vocabulario", () => {
    const original = '8x100/10" AL M/ESP/BR pies ondulatorios/CR';
    const r = reescalarMetros(original, 0.75);
    expect(r).not.toBeNull();
    expect(r!.texto).toBe('8x75/10" AL M/ESP/BR pies ondulatorios/CR');
    expect(r!.metros).toBe(600);
  });

  it("NO toca el descanso, ni las repeticiones, ni el material", () => {
    const r = reescalarMetros('2x400/10" AL tubo', 0.75);
    expect(r!.texto).toBe('2x300/10" AL tubo');
    // El `/10"` sigue siendo 10", no 7,5".
    expect(r!.texto).toContain('/10"');
    expect(r!.texto).toContain("AL tubo");
    expect(r!.texto.startsWith("2x")).toBe(true);
  });

  it("el ejemplo literal de la doctrina: 10x400Z4 → 10x300Z4", () => {
    const r = reescalarMetros("10x400Z4", 0.75);
    expect(r!.texto).toBe("10x300Z4");
  });

  it("y el del redondeo imposible: 10x250 al 75% NUNCA da 10x187", () => {
    const r = reescalarMetros("10x250Z4", 0.75);
    expect(r).not.toBeNull();
    expect(r!.texto).toMatch(/^10x(175|200)Z4$/);
    expect(r!.texto).not.toContain("187");
  });

  it("ABANDONA cuando la serie lleva dentro su propia composición", () => {
    // `12x75 … 25Z1-25Z2-25Z1` — bajar el 75 y dejar los 25 sería incoherente.
    expect(reescalarMetros('12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', 0.75)).toBeNull();
    expect(reescalarMetros('4x200/20". 75Z1-25DESC.', 0.75)).toBeNull();
  });

  it("ABANDONA si no hay distancias que leer", () => {
    expect(reescalarMetros("nadar suave un rato", 0.5)).toBeNull();
    expect(reescalarMetros("", 0.5)).toBeNull();
  });

  it("nunca inventa: lo que devuelve lo vuelve a medir el parser", () => {
    for (const t of ["10x400Z4", '2x400/10" AL tubo', "400/20\" TUBO PA Z1"]) {
      const r = reescalarMetros(t, 0.5);
      if (r === null) continue;
      // El total declarado sale del RE-PARSEO del texto nuevo, no de una cuenta
      // aparte: no puede haber número sin texto que lo respalde.
      expect(r.metros).toBeGreaterThan(0);
    }
  });
});

describe("reescalarDuraciones — la misma mecánica en bici/carrera", () => {
  it("baja los minutos de la rampa compartida sin tocar las zonas", () => {
    const r = reescalarDuraciones("10' Z1 · 3' Z2 · 2' Z3", 0.6);
    expect(r!.texto).toBe("6' Z1 · 2' Z2 · 1' Z3");
    expect(r!.segundos).toBe(540);
  });

  it("respeta la prosa y la estructura", () => {
    const r = reescalarDuraciones("6'Z1 + 2x(5'z2+1'z1)", 0.6);
    expect(r!.texto).toBe("4'Z1 + 2x(3'z2+1'z1)");
  });

  it("no baja de un minuto", () => {
    const r = reescalarDuraciones("10' Z1 · 2' Z2", 0.1);
    expect(r!.texto).toContain("1' Z2");
  });
});

/* ========================================================================== */
/* El motor: una mecánica por escalón                                          */
/* ========================================================================== */

const banda = (min: number, max: number) => ({ min, max });

describe("escalarANivel — elige UNA mecánica, nunca las dos", () => {
  it("no toca nada si ya está dentro de la banda", () => {
    const series: SerieEscalable[] = [{ texto: "10x400Z4", cantidad: 4000 }];
    const r = escalarANivel({
      series,
      objetivo: 4000,
      banda: banda(3000, 5000),
      ...nado,
    });
    expect(r.mecanica).toBe("ninguna");
    expect(r.total).toBe(4000);
  });

  it("con una sola serie, (a) es imposible y usa (b)", () => {
    // Es EXACTAMENTE el caso de los 340 bloques de bici/carrera colgados de la
    // rampa única de 15': no hay series que quitar, pero sí minutos que bajar.
    const r = escalarANivel({
      series: [{ texto: "10' Z1 · 3' Z2 · 2' Z3", cantidad: 900 }],
      objetivo: 540,
      banda: banda(450, 700),
      ...bici,
    });
    expect(r.mecanica).toBe("bajar_dosis");
    expect(r.series[0]!.texto).toBe("6' Z1 · 2' Z2 · 1' Z3");
    expect(r.dentroDeBanda).toBe(true);
  });

  it("recurre a (a) cuando (b) no puede tocar la notación", () => {
    const series: SerieEscalable[] = [
      { texto: '12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', cantidad: 900, inamovible: true },
      { texto: '4x200/20". 75Z1-25DESC.', cantidad: 800 },
    ];
    const r = escalarANivel({
      series,
      objetivo: 900,
      banda: banda(700, 1100),
      ...nado,
    });
    expect(r.mecanica).toBe("quitar_series");
    expect(r.descartados).toEqual([1]);
    expect(r.total).toBe(900);
  });

  it("nunca aplica las dos a la vez", () => {
    const series: SerieEscalable[] = [
      { texto: "10x400Z4", cantidad: 4000, inamovible: true },
      { texto: "8x100Z2", cantidad: 800 },
    ];
    const r = escalarANivel({
      series,
      objetivo: 2400,
      banda: banda(2000, 2800),
      ...nado,
    });
    // O se quitó una serie, o se bajó la dosis. Nunca las dos.
    const bajó = r.series.some((s) => s.reescalada);
    const quitó = r.descartados.length > 0;
    expect(bajó && quitó).toBe(false);
  });

  it("NO sube los metros: crecer es añadir series, no agrandar la repetición", () => {
    // Un `6x25` de técnica escalado ×5 saldría `6x125`: otro ejercicio.
    const r = escalarANivel({
      series: [{ texto: '2X 6x25/10" PN tabla', cantidad: 300 }],
      objetivo: 1500,
      banda: banda(1200, 1800),
      ...nado,
    });
    expect(r.mecanica).toBe("ninguna");
    expect(r.series[0]!.texto).toBe('2X 6x25/10" PN tabla');
  });

  it("no deja el contenido vacío", () => {
    const series: SerieEscalable[] = [
      { texto: "10x400Z4", cantidad: 4000 },
      { texto: "8x100Z2", cantidad: 800 },
    ];
    const r = escalarANivel({ series, objetivo: 1, banda: banda(1, 2), ...nado });
    expect(r.series.length).toBeGreaterThan(0);
  });

  it("respeta `inamovible`: esa serie no se quita nunca", () => {
    const series: SerieEscalable[] = [
      { texto: '12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', cantidad: 900, inamovible: true },
      { texto: '4x200/20". 75Z1-25DESC.', cantidad: 800, inamovible: true },
    ];
    const r = escalarANivel({ series, objetivo: 400, banda: banda(300, 500), ...nado });
    expect(r.descartados).toHaveLength(0);
    expect(r.series).toHaveLength(2);
  });
});

describe("escalarANivel — saltos finos solo en alta intensidad", () => {
  it("un cambio pequeño en una serie larga y suave NO es un escalón", () => {
    // 10x400Z2 con un objetivo un 5% menor: bajar 25 m es ruido (su doctrina).
    const r = escalarANivel({
      series: [{ texto: "10x400Z2", cantidad: 4000 }],
      objetivo: 3800,
      banda: banda(3700, 3900),
      ...nado,
    });
    expect(r.mecanica).not.toBe("bajar_dosis");
  });

  it("el mismo cambio pequeño SÍ vale por encima de Z4", () => {
    const r = escalarANivel({
      series: [{ texto: "10x400Z6", cantidad: 4000 }],
      objetivo: 3800,
      banda: banda(3700, 3900),
      ...nado,
    });
    expect(r.mecanica).toBe("bajar_dosis");
  });
});

describe("escalarANivel — la preferencia es un parámetro de doctrina", () => {
  const series: SerieEscalable[] = [
    { texto: "10x400Z4", cantidad: 4000, inamovible: true },
    { texto: "10x200Z4", cantidad: 2000 },
  ];

  it('"quitar_series" fuerza la mecánica (a)', () => {
    const r = escalarANivel({
      series,
      objetivo: 4000,
      banda: banda(3600, 4400),
      preferencia: "quitar_series",
      ...nado,
    });
    expect(r.mecanica).toBe("quitar_series");
  });

  it('"bajar_dosis" fuerza la mecánica (b)', () => {
    const r = escalarANivel({
      series,
      objetivo: 4000,
      banda: banda(3600, 4400),
      preferencia: "bajar_dosis",
      ...nado,
    });
    expect(r.mecanica).toBe("bajar_dosis");
    expect(r.descartados).toHaveLength(0);
  });
});
