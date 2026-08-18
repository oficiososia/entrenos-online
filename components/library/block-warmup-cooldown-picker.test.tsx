/**
 * LA ZONA DE CALENTAMIENTO Y VUELTA A LA CALMA — escribirlo a mano.
 *
 * Lo que se prueba aquí es lo que decide si su texto llega entero a la base y
 * con la medida en la columna correcta:
 *
 *   - el nombre con el que se guarda sale de SU primera línea, no de una
 *     plantilla nuestra;
 *   - metros en natación y SEGUNDOS en bici/carrera, con lo que él teclea en
 *     minutos — meter minutos en la columna de segundos corrompe el número con
 *     el que el selector ordena las piezas candidatas;
 *   - una pieza sin ninguna medida se DICE (son 20 de sus 190 calentamientos:
 *     para el sistema valen cero).
 */

import { describe, it, expect } from "vitest";

import {
  cantidadAGuardar,
  nombreDesdeElTexto,
  sinNingunaMedida,
  type WarmupSeriesPreview,
} from "./block-warmup-cooldown-picker";

describe("El nombre con el que se guarda sale de SU texto", () => {
  it("toma su primera línea con contenido", () => {
    expect(nombreDesdeElTexto("400 suave + 4x50 progresivos c/1'\n200 Z1", true)).toBe(
      "400 suave + 4x50 progresivos c/1'",
    );
  });

  it("se salta las líneas en blanco de arriba", () => {
    expect(nombreDesdeElTexto("\n\n  10' Z1 + 3' Z2  \n2' Z3", true)).toBe("10' Z1 + 3' Z2");
  });

  it("sin texto, un respaldo que dice el acto — la action exige nombre", () => {
    expect(nombreDesdeElTexto("   ", true)).toBe("Calentamiento");
    expect(nombreDesdeElTexto("", false)).toBe("Vuelta a la calma");
  });

  it("no se pasa del límite de la columna", () => {
    expect(nombreDesdeElTexto("x".repeat(400), true).length).toBeLessThanOrEqual(110);
  });
});

describe("La medida va a la columna de su disciplina", () => {
  it("natación escribe metros y se guardan metros", () => {
    expect(cantidadAGuardar("1300", "meters")).toBe(1300);
  });

  it("bici y carrera escriben MINUTOS y se guardan segundos", () => {
    // 15 minutos son 900 s. Guardar «15» en la columna de segundos habría hecho
    // que la rampa de 15' compitiera en el selector como si durara 15 segundos.
    expect(cantidadAGuardar("15", "seconds")).toBe(900);
    expect(cantidadAGuardar("12,5", "seconds")).toBe(750);
  });

  it("lo que no es un número no se inventa: null y la pieza se guarda sin medida", () => {
    expect(cantidadAGuardar("", "meters")).toBeNull();
    expect(cantidadAGuardar("   ", "seconds")).toBeNull();
    expect(cantidadAGuardar("un rato", "meters")).toBeNull();
    expect(cantidadAGuardar("0", "meters")).toBeNull();
    expect(cantidadAGuardar("-100", "meters")).toBeNull();
  });
});

describe("Una pieza que para el sistema vale cero lo dice", () => {
  const serie = (amount: number | null): WarmupSeriesPreview => ({
    position: 1,
    text: "400 suave",
    amount,
    swimRole: null,
  });

  it("sin ninguna medida en ninguna serie: se avisa", () => {
    expect(sinNingunaMedida([serie(null), { ...serie(null), position: 2 }])).toBe(true);
  });

  it("con una sola serie medida ya no es el caso ciego", () => {
    expect(sinNingunaMedida([serie(null), { ...serie(1200), position: 2 }])).toBe(false);
  });

  it("sin series no hay nada que avisar (no es lo mismo que valer cero)", () => {
    expect(sinNingunaMedida([])).toBe(false);
    expect(sinNingunaMedida(undefined)).toBe(false);
  });
});
