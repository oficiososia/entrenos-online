import { describe, expect, it } from "vitest";

import {
  duracionQueManda,
  formatAssignmentTarget,
  segundosDelEntrenoDirecto,
  segundosDelEntrenoDirectoONull,
} from "./assignment-duration";

/**
 * LA REGLA, fijada con los casos que la destaparon.
 *
 * El caso testigo es real: «IM ancla · batería itv1diff», jueves 5 de febrero
 * de 2026. El catálogo dice 12.480 s (3h 28') y el plan fija 10.800 s (3h 00').
 * La tarjeta del calendario, la ficha de dosis y el export anunciaban 3h 28'.
 */

const asig = (
  planned: number | null | undefined,
  catalogo: number | null,
  metros: number | null = null,
) => ({
  planned_duration_s: planned,
  workout: {
    block: {
      target_duration_seconds: catalogo,
      target_volume_meters: metros,
    },
  },
});

describe("duracionQueManda — la del plan manda cuando existe", () => {
  it("el plan gana al catálogo (caso testigo: 5-feb de «IM ancla»)", () => {
    expect(duracionQueManda(10800, 12480)).toBe(10800);
  });

  it("sin duración de plan hereda la del catálogo", () => {
    expect(duracionQueManda(null, 12480)).toBe(12480);
    expect(duracionQueManda(undefined, 12480)).toBe(12480);
  });

  it("sin ninguna de las dos devuelve 0 — «nadie la ha guardado»", () => {
    // El 0 NO significa «dura cero»: quien lo pinte tiene que distinguirlo
    // (`plan-totals.tsx` cuenta esas sesiones aparte en vez de diluirlas).
    expect(duracionQueManda(null, null)).toBe(0);
  });

  it("un 0 explícito del plan es una duración declarada, no un hueco", () => {
    // `??` y no `||`. En la base no hay ninguno (mínimo observado 300 s), pero
    // la semántica de las dos columnas es la que es.
    expect(duracionQueManda(0, 12480)).toBe(0);
  });
});

describe("segundosDelEntrenoDirecto", () => {
  it("aplica la regla sobre una asignación", () => {
    expect(segundosDelEntrenoDirecto(asig(10800, 12480))).toBe(10800);
    expect(segundosDelEntrenoDirecto(asig(null, 12480))).toBe(12480);
  });

  it("una asignación sin workout no aporta segundos", () => {
    expect(segundosDelEntrenoDirecto({})).toBe(0);
    expect(segundosDelEntrenoDirecto({ workout: null })).toBe(0);
  });

  it("la variante ONull distingue «sin medir» de «cero» (para el export)", () => {
    // TrainingPeaks recibe celda vacía, nunca un 0 inventado.
    expect(segundosDelEntrenoDirectoONull(asig(null, null))).toBeNull();
    expect(segundosDelEntrenoDirectoONull(asig(10800, 12480))).toBe(10800);
  });
});

describe("formatAssignmentTarget — la etiqueta de dosis", () => {
  it("pinta la duración del PLAN, no la del catálogo", () => {
    expect(formatAssignmentTarget(asig(10800, 12480))).toBe("3h");
    expect(formatAssignmentTarget(asig(null, 12480))).toBe("3h 28'");
  });

  it("los metros del bloque siguen mandando sobre cualquier duración", () => {
    // `planned_duration_s` es una DURACIÓN: entra donde entraría la del
    // catálogo y en ningún otro sitio. En la base, 0 de las 630 con duración de
    // plan llevan metros — la comprobación es defensiva.
    expect(formatAssignmentTarget(asig(10800, 12480, 3700))).toBe("3700 m");
  });

  it("mantiene el suelo de credibilidad de `formatBlockTarget`", () => {
    // Metros por debajo de 50 son un conteo de repeticiones mal guardado (23
    // bloques de ciclismo lo hacen); se cae a la duración, que sí es medida.
    expect(formatAssignmentTarget(asig(10800, 12480, 10))).toBe("3h");
    // Y una duración por debajo de 120 s no es una sesión: no se pinta.
    expect(formatAssignmentTarget(asig(60, null))).toBeNull();
  });

  it("sin bloque ni asignación devuelve null", () => {
    expect(formatAssignmentTarget(null)).toBeNull();
    expect(formatAssignmentTarget({})).toBeNull();
  });
});
