import { describe, it, expect } from "vitest";
import {
  summarizeLadder,
  ladderArcLine,
  ladderTooltip,
  type LadderStepText,
} from "./ladder-summary";

/** Azúcar: textos → peldaños con índice correlativo. */
const steps = (...texts: string[]): LadderStepText[] =>
  texts.map((text, i) => ({ idx: i + 1, text }));

describe("summarizeLadder", () => {
  it("extrae el prefijo común real de la rejilla (solo progresa el descanso)", () => {
    // Caso literal de la pantalla del coach: Z4 N3 "Activar y recuperar".
    const s = summarizeLadder(
      steps(
        "8x3'Z4 r=2'Z1",
        "8x3'Z4 r=1'50\"Z1",
        "8x3'Z4 r=1'40\"Z1",
        "8x3'Z4 r=30\"Z1",
      ),
    );
    expect(s.prefix).toBe("8x3'Z4 r=");
    expect(s.parts).toEqual(["2'Z1", "1'50\"Z1", "1'40\"Z1", "30\"Z1"]);
    expect(s.isDegenerate).toBe(false);
    expect(s.count).toBe(4);
  });

  it("no parte un número por la mitad: recorta el prefijo a frontera de token", () => {
    // El prefijo carácter-a-carácter sería "8x3'Z4 r=1'" (las dos empiezan
    // igual), que dejaría colas "50\"" y "40\"" — engañoso. Debe cortar en "r=".
    const s = summarizeLadder(steps("8x3'Z4 r=1'50\"Z1", "8x3'Z4 r=1'40\"Z1"));
    expect(s.prefix).toBe("8x3'Z4 r=");
    expect(s.parts).toEqual(["1'50\"Z1", "1'40\"Z1"]);
  });

  it("sin prefijo común devuelve los textos enteros (carrera Z3)", () => {
    const s = summarizeLadder(
      steps("18x500Z3 r=20\"Z1", "15x600Z3 r=25\"Z1", "12x750Z3 r=30\"Z1"),
    );
    expect(s.prefix).toBe("");
    expect(s.parts).toEqual([
      "18x500Z3 r=20\"Z1",
      "15x600Z3 r=25\"Z1",
      "12x750Z3 r=30\"Z1",
    ]);
    expect(s.isDegenerate).toBe(false);
  });

  it("un solo peldaño es degenerado (no hay progresión que enseñar)", () => {
    const s = summarizeLadder(steps("19000Z3"));
    expect(s.isDegenerate).toBe(true);
    expect(s.parts).toEqual(["19000Z3"]);
    expect(s.count).toBe(1);
  });

  it("todos los textos idénticos es degenerado (escalera de mentira)", () => {
    // El patrón que delata el relleno autogenerado y los duplicados exactos.
    const s = summarizeLadder(steps("76' continuo Z2", "76' continuo Z2", "76' continuo Z2"));
    expect(s.isDegenerate).toBe(true);
    expect(s.parts).toEqual(["76' continuo Z2"]);
    expect(s.count).toBe(3);
  });

  it("celda vacía: sin peldaños, degenerada y sin texto", () => {
    const s = summarizeLadder([]);
    expect(s).toEqual({ prefix: "", parts: [], isDegenerate: true, count: 0 });
  });

  it("ignora peldaños con texto vacío o en blanco", () => {
    const s = summarizeLadder(steps("6x10\" prog a Z8 r=2’", "   ", "3x20\" prog a Z8 r=2’"));
    expect(s.count).toBe(2);
    expect(s.parts).toHaveLength(2);
  });

  it("respeta comillas tipográficas del coach (’ y \") sin romper el corte", () => {
    const s = summarizeLadder(
      steps("4x(6’Z3+4’Z1)", "4x(7’Z3+3’Z1)", "4x(8’Z3+2’Z1)"),
    );
    // El prefijo común crudo es "4x(" → ya es frontera de token.
    expect(s.prefix).toBe("4x(");
    expect(s.parts).toEqual(["6’Z3+4’Z1)", "7’Z3+3’Z1)", "8’Z3+2’Z1)"]);
    expect(s.isDegenerate).toBe(false);
  });

  it("recorta espacios alrededor del texto de cada peldaño", () => {
    const s = summarizeLadder(steps("  40’Z3  ", " 80’Z3 "));
    expect(s.parts).toEqual(["40’Z3", "80’Z3"]);
  });
});

describe("ladderArcLine", () => {
  it("muestra primera → última cola", () => {
    const s = summarizeLadder(steps("8x3'Z4 r=2'Z1", "8x3'Z4 r=1'Z1", "8x3'Z4 r=30\"Z1"));
    expect(ladderArcLine(s)).toBe("2'Z1 → 30\"Z1");
  });

  it("en una escalera degenerada muestra el único texto, sin flecha", () => {
    expect(ladderArcLine(summarizeLadder(steps("19000Z3")))).toBe("19000Z3");
  });

  it("celda vacía → cadena vacía", () => {
    expect(ladderArcLine(summarizeLadder([]))).toBe("");
  });
});

describe("ladderTooltip", () => {
  it("numera los peldaños uno por línea", () => {
    expect(ladderTooltip(steps("3x20\"", "2x30\""))).toBe("1. 3x20\"\n2. 2x30\"");
  });

  it("omite los vacíos y renumera", () => {
    expect(ladderTooltip(steps("3x20\"", "", "2x30\""))).toBe("1. 3x20\"\n2. 2x30\"");
  });
});
