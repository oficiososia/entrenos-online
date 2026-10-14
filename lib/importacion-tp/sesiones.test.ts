import { describe, expect, it } from "vitest";

import { COLUMNAS_TP } from "./filas";
import { LIMITE_DE_BYTES, MAX_SESIONES_POR_LLAMADA, pesoDeUnaSesion, trocearSesiones, type SesionAGuardar } from "./sesiones";

const vacia = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;
const sesion = (orden: number, comentario = ""): SesionAGuardar => ({
  orden,
  crudo: { ...vacia, WorkoutDay: "2025-09-14", WorkoutType: "Bike", AthleteComments: comentario },
});

describe("trocearSesiones", () => {
  it("una sesión normal pesa ~1 KB, y el peso cuenta bytes UTF-8 (no letras)", () => {
    expect(pesoDeUnaSesion(sesion(1))).toBeGreaterThan(700);
    expect(pesoDeUnaSesion(sesion(1))).toBeLessThan(1500);
    expect(pesoDeUnaSesion(sesion(1, "ñ".repeat(100)))).toBeGreaterThan(pesoDeUnaSesion(sesion(1, "n".repeat(100))) + 90);
  });

  it("parte por número de sesiones, sin perder ni reordenar ninguna", () => {
    const todas = Array.from({ length: 1000 }, (_, i) => sesion(i + 1));
    const llamadas = trocearSesiones(todas);
    expect(llamadas.every((l) => l.length <= MAX_SESIONES_POR_LLAMADA)).toBe(true);
    expect(llamadas.flat()).toEqual(todas);
    expect(llamadas.length).toBeGreaterThan(1);
  });

  it("parte por BYTES: comentarios largos hacen llamadas más cortas, y ninguna pasa del límite", () => {
    const gordas = Array.from({ length: 100 }, (_, i) => sesion(i + 1, "x".repeat(20_000)));
    const llamadas = trocearSesiones(gordas);
    for (const l of llamadas) {
      const peso = l.reduce((n, s) => n + pesoDeUnaSesion(s), 0);
      expect(peso).toBeLessThanOrEqual(LIMITE_DE_BYTES);
    }
    expect(llamadas.flat()).toEqual(gordas);
    expect(llamadas.length).toBeGreaterThan(3);
  });

  it("lo que sale cabe de verdad en 1 MB al serializarlo", () => {
    const gordas = Array.from({ length: 300 }, (_, i) => sesion(i + 1, "á".repeat(9_000)));
    for (const l of trocearSesiones(gordas)) {
      expect(new TextEncoder().encode(JSON.stringify(l)).length).toBeLessThan(1_048_576);
    }
  });

  it("una sesión que por sí sola pasa el límite va sola; vacío da cero llamadas", () => {
    const enorme = sesion(2, "z".repeat(700_000));
    const r = trocearSesiones([sesion(1), enorme, sesion(3)]);
    expect(r.map((l) => l.map((s) => s.orden))).toEqual([[1], [2], [3]]);
    expect(trocearSesiones([])).toEqual([]);
  });
});
