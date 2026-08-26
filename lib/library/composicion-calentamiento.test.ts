import { describe, it, expect } from "vitest";

import {
  estadoDeLaMedida,
  fraseDePartesQueTocan,
  frasesDelTotal,
  llevaRepeticionesAnidadas,
  partesQueTocan,
  resumenDelReloj,
  type ParteDeCalentamiento,
} from "@/lib/library/composicion-calentamiento";
import type { SwimRole } from "@/lib/library/piece-series-order";

function parte(
  texto: string,
  medida: number | null,
  papel: SwimRole | null = null,
): ParteDeCalentamiento {
  return { texto, medida, papel };
}

/* -------------------------------------------------------------------------- */

describe("estadoDeLaMedida — el hueco que abre encadenar", () => {
  it("sin partes no hay nada que decir", () => {
    expect(estadoDeLaMedida([])).toEqual({
      estado: "vacia",
      medido: 0,
      sinMedir: [],
      partes: 0,
    });
  });

  it("todas medidas: el total ES el total", () => {
    const m = estadoDeLaMedida([parte("8x50/10\"", 400), parte("2x100/15\"", 200)]);
    expect(m.estado).toBe("sanas");
    expect(m.medido).toBe(600);
    expect(m.sinMedir).toEqual([]);
  });

  it("ninguna medida: es el caso que el panel ya avisaba", () => {
    const m = estadoDeLaMedida([parte("6x30\" PROG /1'30\"", null)]);
    expect(m.estado).toBe("ninguna");
    expect(m.sinMedir).toEqual([1]);
  });

  /**
   * EL CASO QUE HOY NO EXISTE Y ESTE CAMBIO CREA. Con una sola parte las dos
   * reglas coinciden (o está medida o no); con varias, no.
   */
  it("MEDIA MEDIDA: ni disparaba aviso ni escalaba, y ahora se nombra", () => {
    const m = estadoDeLaMedida([
      parte("400 suave", 400),
      parte("6x30\" PROG /1'30\"", null),
      parte("4x50 prog", 200),
    ]);
    expect(m.estado).toBe("parcial");
    expect(m.medido).toBe(600);
    // La parte que falta se NOMBRA, no se cuenta a bulto.
    expect(m.sinMedir).toEqual([2]);
  });

  it("un cero cuenta como sin medida — es lo que hace rendirse al escalado", () => {
    const m = estadoDeLaMedida([parte("400 suave", 400), parte("técnica", 0)]);
    expect(m.estado).toBe("parcial");
    expect(m.medido).toBe(400);
    expect(m.sinMedir).toEqual([2]);
  });
});

describe("frasesDelTotal — nunca un dato parcial servido como si fuera el dato", () => {
  const fmt = (n: number) => `${n} m`;

  it("con todo medido dice el total y ya", () => {
    expect(frasesDelTotal(estadoDeLaMedida([parte("a", 600)]), fmt)).toBe("600 m");
  });

  it("con media medida DICE lo que falta", () => {
    const m = estadoDeLaMedida([parte("a", 600), parte("b", null)]);
    expect(frasesDelTotal(m, fmt)).toBe("600 m + 1 parte sin medir");
  });

  it("con dos huecos usa el plural", () => {
    const m = estadoDeLaMedida([parte("a", 600), parte("b", null), parte("c", null)]);
    expect(frasesDelTotal(m, fmt)).toBe("600 m + 2 partes sin medir");
  });

  it("sin ninguna medida no enseña un cero", () => {
    expect(frasesDelTotal(estadoDeLaMedida([parte("a", null)]), fmt)).toBe(
      "Sin medida",
    );
    expect(
      frasesDelTotal(estadoDeLaMedida([parte("a", null), parte("b", null)]), fmt),
    ).toBe("2 partes, ninguna medida");
  });
});

/* -------------------------------------------------------------------------- */

describe("partesQueTocan — su ley, dicha en pantalla en vez de susurrada a un modelo", () => {
  it("1.600 m dan 2, con techo 3 (la cifra de su lienzo)", () => {
    const p = partesQueTocan(1600, "meters", 4);
    expect(p).toEqual({ objetivo: 2, maximo: 3, llevas: 4 });
    expect(fraseDePartesQueTocan(p)).toBe(
      "A este tamaño le tocan 2 o 3 partes; llevas 4.",
    );
  });

  it("respeta el suelo de 2 y el techo de 5", () => {
    expect(partesQueTocan(300, "meters", 1)!.objetivo).toBe(2);
    expect(partesQueTocan(9000, "meters", 1)!.objetivo).toBe(5);
  });

  /** Dividir SEGUNDOS entre 675 no da partes: da un número inventado. */
  it("en bici y carrera NO dice nada, porque la ley está en metros", () => {
    expect(partesQueTocan(1800, "seconds", 3)).toBeNull();
    expect(fraseDePartesQueTocan(null)).toBeNull();
  });

  it("sin tamaño no hay frase", () => {
    expect(partesQueTocan(null, "meters", 2)).toBeNull();
    expect(partesQueTocan(0, "meters", 2)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */

describe("llevaRepeticionesAnidadas — leído de su texto, no parseado", () => {
  it("caza sus dos formas reales", () => {
    expect(llevaRepeticionesAnidadas("2X 6x25/10\" PN tabla")).toBe(true);
    expect(llevaRepeticionesAnidadas("3x(100Z6 r=100Z1 + 6x25 Z6 C/45\")R=200Z1")).toBe(
      true,
    );
  });

  it("no caza una serie plana", () => {
    expect(llevaRepeticionesAnidadas("4x100/15\" Z1")).toBe(false);
    expect(llevaRepeticionesAnidadas("6x30\" PROG /1'30\"")).toBe(false);
    expect(llevaRepeticionesAnidadas("400 suave")).toBe(false);
    expect(llevaRepeticionesAnidadas("")).toBe(false);
  });
});

describe("resumenDelReloj — se dice mientras compone, no al exportar", () => {
  it("un paso por parte", () => {
    expect(resumenDelReloj([parte("a", 1), parte("b", 2), parte("c", 3)]).pasos).toBe(3);
  });

  it("nombra los papeles que no viajan, y solo ésos", () => {
    const r = resumenDelReloj([
      parte("soltar", 400, "warmup"),
      parte("técnica", 200, "drill"),
      parte("progresivos", 400, "preset"),
      parte("suave", 200, "cooldown"),
    ]);
    // Preparación y Suave tienen equivalente; Técnica y Activación no.
    expect(r.papelesQueSePierden.sort()).toEqual(["Activación", "Técnica"]);
  });

  it("una parte sin papel no inventa una pérdida", () => {
    expect(resumenDelReloj([parte("3x200/20\"", 600, null)]).papelesQueSePierden).toEqual(
      [],
    );
  });

  it("señala qué parte hay que desdoblar", () => {
    const r = resumenDelReloj([
      parte("400 suave", 400),
      parte("2X 6x25/10\" PN tabla", 300),
    ]);
    expect(r.conRepeticionesAnidadas).toEqual([2]);
  });
});
