import { describe, it, expect } from "vitest";

import {
  checkSeriesOrder,
  isSwimRole,
  SWIM_ROLE_LABELS,
  SWIM_ROLES,
} from "@/lib/library/piece-series-order";

/** Atajo: 'C' continuo/preparación, 'T' técnica, 'A' activación. */
function seq(s: string) {
  return [...s].map((c) => ({
    swimRole: c === "A" ? "preset" : c === "T" ? "drill" : "warmup",
  }));
}

describe("checkSeriesOrder", () => {
  it("acepta sus secuencias reales más frecuentes", () => {
    // C · CA · CC · TA · CCC · CAA · CCCC (engram matriz-de-calentamientos §3)
    for (const s of ["C", "CA", "CC", "TA", "CCC", "CAA", "CCCC"]) {
      expect(checkSeriesOrder(seq(s)), s).toEqual([]);
    }
  });

  it("avisa cuando la activación no es la última", () => {
    const w = checkSeriesOrder(seq("CAC"));
    expect(w).toHaveLength(1);
    expect(w[0]!.code).toBe("activacion_no_final");
    // Señala la activación (2) y la serie que quedó detrás (3).
    expect(w[0]!.positions).toEqual([2, 3]);
  });

  it("con dos activaciones exige que vayan las dos al final, en bloque", () => {
    expect(checkSeriesOrder(seq("CAA"))).toEqual([]);
    expect(checkSeriesOrder(seq("ACA")).map((x) => x.code)).toEqual([
      "activacion_no_final",
    ]);
  });

  it("avisa de la tercera activación (nunca escribió tres)", () => {
    const codes = checkSeriesOrder(seq("CAAA")).map((x) => x.code);
    expect(codes).toEqual(["tres_activaciones"]);
  });

  it("puede avisar de las dos cosas a la vez", () => {
    const codes = checkSeriesOrder(seq("AAACC")).map((x) => x.code).sort();
    expect(codes).toEqual(["activacion_no_final", "tres_activaciones"]);
  });

  it("sin activación no hay nada que ordenar", () => {
    expect(checkSeriesOrder(seq("CCCC"))).toEqual([]);
    expect(checkSeriesOrder([])).toEqual([]);
    expect(checkSeriesOrder([{ swimRole: null }, { swimRole: null }])).toEqual([]);
  });

  it("es un AVISO, no un veto: siempre devuelve una lista, nunca lanza", () => {
    expect(() => checkSeriesOrder(seq("ACACACA"))).not.toThrow();
    expect(checkSeriesOrder(seq("ACACACA")).length).toBeGreaterThan(0);
  });
});

describe("vocabulario de roles", () => {
  it("los 7 roles del CHECK de BD tienen etiqueta", () => {
    for (const r of SWIM_ROLES) {
      expect(SWIM_ROLE_LABELS[r], r).toBeTruthy();
    }
  });

  it("preparación = warmup y activación = preset (así se sembraron los 190 segmentos)", () => {
    expect(SWIM_ROLE_LABELS.warmup).toBe("Preparación");
    expect(SWIM_ROLE_LABELS.preset).toBe("Activación");
  });

  it("isSwimRole rechaza lo que el CHECK rechazaría", () => {
    expect(isSwimRole("preset")).toBe(true);
    expect(isSwimRole("activacion")).toBe(false);
    expect(isSwimRole(null)).toBe(false);
    expect(isSwimRole(undefined)).toBe(false);
  });
});
