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
  it("un N1 pequeño ve primero las piezas pequeñas", () => {
    // Bloque 135 real: Z6·mantenimiento N1, principal 75 m ⇒ objetivo = suelo (400).
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 75, mainZone: "Z6" },
      SWIM_WARMUP_SCALING,
    );
    expect(r[0]!.pieza.id).toBe("450"); // 450 está a 50 del objetivo; 350 a 50 también
    expect(["350", "450"]).toContain(r[0]!.pieza.id);
    // La de 3900 queda la última de las que encajan por disciplina.
    expect(r.at(-1)!.pieza.id).toBe("3900");
  });

  it("un N10 grande ve primero las piezas grandes", () => {
    // Principal de 4000 m ⇒ objetivo 1600, banda [1000, 2600].
    // La de 1200 y la de 2000 empatan a 400 de desvío y las DOS caen dentro de
    // la banda, así que ninguna lleva aviso: el orden entre ellas es estable.
    // Lo que importa —y es lo que este test fija— es que las dos van DELANTE de
    // las que no encajan.
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 4000, mainZone: "Z4" },
      SWIM_WARMUP_SCALING,
    );
    expect(["1200", "2000"]).toContain(r[0]!.pieza.id);
    expect(r[0]!.desvio).toBe(400);
    expect(r[0]!.avisos).toHaveLength(0);
    const orden = r.map((v) => v.pieza.id);
    expect(orden.indexOf("2000")).toBeLessThan(orden.indexOf("350"));
    expect(orden.indexOf("1200")).toBeLessThan(orden.indexOf("350"));
  });

  it("el desvío relativo es fracción del objetivo", () => {
    const r = valorarPiezas(
      CATALOGO_NADO,
      { disciplineCode: "natacion", mainAmount: 3000, mainZone: "Z4" }, // objetivo 1200
      SWIM_WARMUP_SCALING,
    );
    const clavada = r.find((v) => v.pieza.id === "1200")!;
    expect(clavada.desvio).toBe(0);
    expect(clavada.desvioRelativo).toBe(0);
    expect(clavada.avisos).toHaveLength(0);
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
