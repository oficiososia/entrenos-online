/**
 * Tests de objetivo-de-periodo.ts — la cuenta que aplica el delta de un
 * objetivo de periodo al % por zona de una semana.
 *
 * EL CASO QUE JUSTIFICA EL FICHERO ENTERO: hasta esta mañana esta cuenta vivía
 * duplicada dentro de `acceptPeriodObjective` con la regla VIEJA — suelo del 2%
 * sobre TODAS las zonas. Aceptar un objetivo en una fase base devolvía Z5, Z6,
 * Z7 y Z8 al 2% cada una: ocho puntos de intensidad que nadie había prescrito,
 * y encima propagados al calendario. El primer test de aquí es exactamente esa
 * regresión.
 *
 * Ahora, además, el número que el coach VE en la lista de propuestas
 * pendientes sale de esta misma función, así que preview y escritura no pueden
 * separarse.
 */

import { describe, it, expect } from "vitest";

import { aplicarDeltaDeObjetivo } from "./objetivo-de-periodo";

describe("el suelo solo protege el sustrato aeróbico", () => {
  it("NO resucita las zonas de calidad que estaban a cero (la regresión de hoy)", () => {
    // Fase base típica: nadie ha prescrito Z5-Z8.
    const antes = { Z1: 25, Z2: 60, Z3: 10, Z4: 5, Z5: 0, Z6: 0, Z7: 0, Z8: 0 };
    const despues = aplicarDeltaDeObjetivo(antes, { Z1: 5, Z2: 0, Z3: -2, Z4: -3 });

    expect(despues.Z5).toBe(0);
    expect(despues.Z6).toBe(0);
    expect(despues.Z7).toBe(0);
    expect(despues.Z8).toBe(0);
  });

  it("una zona de calidad que el delta hunde a casi cero PUEDE quedarse ahí", () => {
    const despues = aplicarDeltaDeObjetivo({ Z1: 30, Z2: 55, Z4: 15 }, { Z4: -15, Z2: 15 });
    expect(despues.Z4).toBe(0);
  });

  it("pero Z1 y Z2, si tenían algo, no bajan del 2%", () => {
    const despues = aplicarDeltaDeObjetivo({ Z1: 3, Z2: 50, Z4: 47 }, { Z1: -2.5, Z4: 2.5 });
    // Z1 partía de 3 y el delta la dejaría en 0,5: el suelo la sube a 2 antes
    // de renormalizar, así que sobrevive.
    expect(despues.Z1).toBeGreaterThanOrEqual(2);
  });

  it("una zona aeróbica que ya estaba a cero NO se inventa", () => {
    const despues = aplicarDeltaDeObjetivo({ Z1: 0, Z2: 70, Z4: 30 }, { Z2: 5, Z4: -5 });
    expect(despues.Z1).toBe(0);
  });
});

describe("invariantes de la cuenta", () => {
  it("el resultado suma exactamente 100", () => {
    const casos: Array<[Record<string, number>, Record<string, number>]> = [
      [{ Z1: 25, Z2: 60, Z3: 10, Z4: 5 }, { Z1: 5, Z2: -5 }],
      [{ Z1: 10, Z2: 40, Z3: 20, Z4: 20, Z5: 10 }, { Z5: -8, Z2: 4, Z1: 4 }],
      [{ Z2: 100 }, { Z2: 0 }],
    ];
    for (const [antes, delta] of casos) {
      const suma = Object.values(aplicarDeltaDeObjetivo(antes, delta)).reduce((a, b) => a + b, 0);
      expect(suma).toBe(100);
    }
  });

  it("no inventa zonas que la metodología del atleta no reparte", () => {
    const despues = aplicarDeltaDeObjetivo({ Z1: 40, Z2: 60 }, { Z1: -5, Z2: -5, Z5: 10 });
    expect(Object.keys(despues).sort()).toEqual(["Z1", "Z2"]);
  });

  it("un delta que llevaría una zona a negativo la deja en 0, nunca por debajo", () => {
    const despues = aplicarDeltaDeObjetivo({ Z1: 30, Z2: 60, Z4: 10 }, { Z4: -40, Z2: 40 });
    expect(despues.Z4).toBe(0);
    expect(Object.values(despues).every((v) => v >= 0)).toBe(true);
  });

  it("un delta vacío deja el reparto como estaba (renormalizado)", () => {
    expect(aplicarDeltaDeObjetivo({ Z1: 25, Z2: 60, Z3: 10, Z4: 5 }, {})).toEqual({
      Z1: 25,
      Z2: 60,
      Z3: 10,
      Z4: 5,
    });
  });
});
