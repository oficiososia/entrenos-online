import { describe, expect, it } from "vitest";

import {
  MAX_ESCALONES_MEDIDOS,
  TEXTO_MESETAS_POR_OBJETIVO,
  escalonesDeLaColumna,
  formaDeMesetas,
  mesetaMedidaDe,
} from "@/lib/library/mesetas-por-objetivo";

const columna = (textos: string[]) => textos.map((text, i) => ({ level_n: i + 1, text }));

describe("las mesetas medidas por objetivo", () => {
  it("activar y habilidad: 7 escalones; mantenimiento: 4", () => {
    expect(mesetaMedidaDe("desarrollo_activar")?.mesetas).toHaveLength(7);
    expect(mesetaMedidaDe("desarrollo_habilidad")?.mesetas).toHaveLength(7);
    expect(mesetaMedidaDe("mantenimiento")?.mesetas).toHaveLength(4);
    expect(mesetaMedidaDe("desarrollo_progresion")).toBeNull();
    expect(MAX_ESCALONES_MEDIDOS).toBe(7);
  });

  it("cada forma cubre N1..N10 una sola vez y en orden", () => {
    for (const o of ["desarrollo_activar", "mantenimiento"]) {
      expect(mesetaMedidaDe(o)!.mesetas.flat()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  it("el texto de los prompts lleva las dos formas y ya no el ejemplo retirado", () => {
    expect(TEXTO_MESETAS_POR_OBJETIVO).toContain("N1=N2 · N3=N4 · N5 · N6 · N7=N8 · N9 · N10");
    expect(TEXTO_MESETAS_POR_OBJETIVO).toContain("N1=N2 · N3=N4=N5 · N6=N7=N8 · N9=N10");
    expect(TEXTO_MESETAS_POR_OBJETIVO).not.toContain("N1=N2=N3");
  });
});

describe("escalonesDeLaColumna", () => {
  it("lee las rachas de niveles iguales y las compara con su objetivo", () => {
    const r = escalonesDeLaColumna(
      columna(["4x1'", "4x1'", "5x1'", "5x1'", "5x1'", "6x1'", "6x1'", "6x1'", "7x1'", "7x1'"]),
      "mantenimiento",
    );
    expect(r.forma).toBe(formaDeMesetas([[1, 2], [3, 4, 5], [6, 7, 8], [9, 10]]));
    expect(r.escalones).toBe(4);
    expect(r.cuadraConLoMedido).toBe(true);
  });

  it("espacios y mayúsculas no rompen una meseta; sin medida no juzga", () => {
    const r = escalonesDeLaColumna(columna(["4X1'", "4x1' ", ...Array.from({ length: 8 }, (_, i) => `${i + 5}x1'`)]), "desarrollo_progresion");
    expect(r.escalones).toBe(9);
    expect(r.esperado).toBeNull();
    expect(r.cuadraConLoMedido).toBeNull();
  });
});
