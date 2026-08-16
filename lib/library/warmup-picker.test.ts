import { describe, it, expect } from "vitest";

import {
  valorarPiezas,
  encajaDisciplina,
  type PiezaCandidata,
} from "./warmup-picker";
import { SWIM_WARMUP_SCALING, BIKE_RUN_WARMUP_SCALING } from "./warmup-doctrine";

/**
 * Piezas REALES del catálogo (nlxoxzvtykvjuzbwkubs, leídas el 2026-08-14).
 * El tamaño y el nº de series son los que hay en `session_segments`.
 */
const CATALOGO_NADO: PiezaCandidata[] = [
  { id: "350", name: "COMPUESTO · 350 m en 2 series", disciplineCode: "natacion", totalAmount: 350, nSeries: 2, nActivaciones: 1 },
  { id: "450", name: "450 m en 2 series · 2X 6x25/10\" PN tabla", disciplineCode: "natacion", totalAmount: 450, nSeries: 2, nActivaciones: 1 },
  { id: "1200", name: "1200 m en 2 series · 12x75/10\"", disciplineCode: "natacion", totalAmount: 1200, nSeries: 2, nActivaciones: 1 },
  { id: "2000", name: "2000 m en 4 series", disciplineCode: "natacion", totalAmount: 2000, nSeries: 4, nActivaciones: 1 },
  { id: "3900", name: "3900 m en 3 series", disciplineCode: "natacion", totalAmount: 3900, nSeries: 3, nActivaciones: 0 },
];

/** La rampa compartida de bici/carrera: `discipline_id` NULL en BD. */
const RAMPA_COMPARTIDA: PiezaCandidata = {
  id: "rampa",
  name: "Calentamiento bici/carrera · rampa progresiva 15'",
  disciplineCode: null,
  totalAmount: 900,
  nSeries: 1,
  nActivaciones: 0,
};

describe("encajaDisciplina", () => {
  it("una pieza SIN disciplina es compartida y vale para todas", () => {
    for (const d of ["natacion", "ciclismo", "carrera"]) {
      expect(encajaDisciplina({ disciplineCode: null }, d)).toBe(true);
    }
  });

  it("una pieza de natación no vale para un bloque de ciclismo", () => {
    expect(encajaDisciplina({ disciplineCode: "natacion" }, "ciclismo")).toBe(false);
    expect(encajaDisciplina({ disciplineCode: "natacion" }, "natacion")).toBe(true);
  });
});

describe("valorarPiezas — el filtro que faltaba (un bloque de bici ofrecía nados)", () => {
  it("marca como excluidas las piezas de otra disciplina, sin borrarlas", () => {
    const r = valorarPiezas(
      [...CATALOGO_NADO, RAMPA_COMPARTIDA],
      { disciplineCode: "ciclismo", mainAmount: 3600, mainZone: "Z2" },
      BIKE_RUN_WARMUP_SCALING,
    );
    // No se pierde ninguna: se devuelven todas, marcadas.
    expect(r).toHaveLength(6);
    const nados = r.filter((v) => v.pieza.disciplineCode === "natacion");
    expect(nados.every((v) => v.excluida === "otra_disciplina")).toBe(true);
    // La compartida NO se excluye.
    expect(r.find((v) => v.pieza.id === "rampa")!.excluida).toBeNull();
  });

  it("las excluidas van al final de la lista", () => {
    const r = valorarPiezas(
      [...CATALOGO_NADO, RAMPA_COMPARTIDA],
      { disciplineCode: "ciclismo", mainAmount: 3600, mainZone: "Z2" },
      BIKE_RUN_WARMUP_SCALING,
    );
    expect(r[0]!.pieza.id).toBe("rampa");
    expect(r.at(-1)!.excluida).toBe("otra_disciplina");
  });
});

describe("valorarPiezas — ordena por lo que pide el peldaño", () => {
  it("con SU banda, el principal pequeño ya NO arrastra el objetivo: manda la banda", () => {
    // Bloque 135 real: Z6·mantenimiento N1, principal 75 m. Antes el objetivo
    // caía al suelo (400) y la pieza de 450 ganaba. Con SU banda (2026-08-16:
    // 1300-2100, objetivo 1600) gana la de 2000 — la única DENTRO de la banda.
    // La tensión con su correlación negativa tamaño↔zona (sprint corto → menos
    // calentamiento) queda declarada en warmup-doctrine; la banda se aplica tal
    // y como la eligió.
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z6" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.pieza.id).toBe("2000");
    expect(r[0]!.avisos).toHaveLength(0);
    // La de 3900 sigue la última de las que encajan por disciplina.
    expect(r.at(-1)!.pieza.id).toBe("3900");
  });

  it("la banda es la MISMA sea cual sea el principal — eso es lo que significa absoluta", () => {
    // Con el ratio, un principal de 4000 daba una banda distinta que uno de 75.
    // Con SU banda absoluta las dos consultas ordenan igual.
    const grande = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    const chico = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    expect(grande.map((v) => v.pieza.id)).toEqual(chico.map((v) => v.pieza.id));
    expect(grande[0]!.pieza.id).toBe("2000"); // la única dentro de [1300, 2100]
    const orden = grande.map((v) => v.pieza.id);
    expect(orden.indexOf("2000")).toBeLessThan(orden.indexOf("350"));
    expect(orden.indexOf("1200")).toBeLessThan(orden.indexOf("350"));
  });

  it("el desvío relativo es fracción del objetivo — el de SU banda", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    // Objetivo = 1600 (su banda). La pieza de 1200 desvía 400 → 25% relativo.
    const pieza1200 = r.find((v) => v.pieza.id === "1200")!;
    expect(pieza1200.desvio).toBe(400);
    expect(pieza1200.desvioRelativo).toBeCloseTo(400 / 1600, 9);
  });
});

describe("valorarPiezas — la regla de ZONA se aplica de verdad", () => {
  it("avisa si el principal NO es Z1 y la pieza no trae activación", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[4]!], // la de 3900, con 0 activaciones
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("sin_activacion_y_la_pide");
  });

  it("avisa si el principal es Z1 y la pieza SÍ trae activación (no se servirá)", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[2]!], // la de 1200, con 1 activación
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: "Z1" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("activacion_que_sobra");
  });

  it("sin zona del principal no se avisa de activación en ningún sentido", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: null },
      SWIM_WARMUP_SCALING,
    );
    for (const v of r) {
      expect(v.avisos).not.toContain("sin_activacion_y_la_pide");
      expect(v.avisos).not.toContain("activacion_que_sobra");
    }
  });
});

describe("valorarPiezas — avisos de tamaño", () => {
  it("NO avisa de que se pasa: el escalado de nivel la baja al servirla", () => {
    // Con la mecánica (b) restaurada, pasarse de grande ya no impide encajar.
    const r = valorarPiezas(
      [CATALOGO_NADO[4]!], // 3900 m contra un objetivo de 400
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z6" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).not.toContain("demasiado_pequena");
  });

  it("avisa `demasiado_pequena` cuando ni entera llega", () => {
    const r = valorarPiezas(
      [CATALOGO_NADO[0]!], // 350 m
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" }, // banda [1000, 2600]
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.avisos).toContain("demasiado_pequena");
  });

  it("sin principal no se inventa ningún aviso de tamaño", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: null, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    for (const v of r) {
      expect(v.desvio).toBeNull();
      expect(v.avisos).not.toContain("demasiado_pequena");
    }
  });
});
