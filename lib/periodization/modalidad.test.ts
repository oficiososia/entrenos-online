/**
 * Tests de modalidad.ts — el traductor ÚNICO del vocabulario de modalidad y la
 * precedencia `ficha → evento → aviso`.
 *
 * Los dos bloques de arriba son los que FALLABAN antes del arreglo:
 *
 *  1. **El crash.** `fallbackWeeklyHours("running_only")` reventaba con un
 *     TypeError — `FALLBACK_WEEKLY_HOURS["running_only"]` es `undefined` y
 *     `.beginner` sobre `undefined` no existe. El valor no era hipotético: 4
 *     atletas de la base son `running_only` y 2 `cycling_only` (consultado
 *     2026-08-29), y llegaban aquí por el `as Modality` de `lib/ai/tools.ts`.
 *  2. **La precedencia.** La modalidad salía del EVENTO y `athletes.modality`
 *     no se leía en ningún punto del motor: un corredor puro sin evento
 *     vinculado recibía un reparto de triatlón, en silencio.
 *
 * `resolveModality` (evento → motor) y `disciplinesForModality` se testean aquí
 * porque aquí es donde viven desde 2026-08-29; venían de
 * `discipline-volume.test.ts` y `coach-week-pattern.test.ts` sin cambios.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

import { fallbackWeeklyHours } from "./discipline-volume";
import {
  MODALIDADES_FICHA,
  MODALIDAD_ASUMIDA,
  disciplinesForModality,
  esModalidadFicha,
  modalidadDeFicha,
  resolveModality,
  resolverModalidad,
} from "./modalidad";

afterEach(() => {
  vi.restoreAllMocks();
});

/* -------------------------------------------------------------------------- */
/* 1 · EL CRASH — el vocabulario de la ficha no puede reventar el motor         */
/* -------------------------------------------------------------------------- */

describe("fallbackWeeklyHours — no revienta con el vocabulario de la FICHA", () => {
  it("'running_only' y 'cycling_only' (valores REALES de athletes.modality) no lanzan", () => {
    // Antes del arreglo esto era `undefined.beginner` → TypeError.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const fichaValue of ["running_only", "cycling_only"]) {
      expect(() => fallbackWeeklyHours(fichaValue)).not.toThrow();
      const h = fallbackWeeklyHours(fichaValue);
      expect(Number.isFinite(h)).toBe(true);
      expect(h).toBeGreaterThan(0);
    }
    // Y no degrada en silencio: lo DICE (mismo criterio que resolveLevelN).
    expect(warn).toHaveBeenCalled();
  });

  it("degrada al escalón MÁS PRUDENTE de la tabla, no al de triatlón", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const desconocida = fallbackWeeklyHours("running_only");
    // El presupuesto asumido de triatlón (7 h) es el más ALTO de los que se
    // asumen; ante una modalidad que no entendemos, quedarse corto no lesiona.
    expect(desconocida).toBeLessThan(fallbackWeeklyHours("triathlon"));
    expect(desconocida).toBeLessThanOrEqual(fallbackWeeklyHours("swimming"));
  });

  it("ningún valor futuro de la columna la rompe (null, vacío, inventado)", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const v of [null, undefined, "", "gravel_only", "aquathlon"]) {
      expect(() => fallbackWeeklyHours(v)).not.toThrow();
      expect(fallbackWeeklyHours(v)).toBeGreaterThan(0);
    }
  });

  it("las modalidades del MOTOR siguen dando su valor de tabla, sin avisar", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(fallbackWeeklyHours("triathlon")).toBe(7);
    expect(fallbackWeeklyHours("running")).toBe(3.5);
    expect(fallbackWeeklyHours("cycling")).toBe(5);
    expect(fallbackWeeklyHours("swimming")).toBe(3);
    expect(fallbackWeeklyHours("duathlon")).toBe(5);
    expect(warn).not.toHaveBeenCalled();
  });

  it("cada valor de la FICHA, traducido, sí encuentra su fila (el camino bueno)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const ficha of MODALIDADES_FICHA) {
      const motor = modalidadDeFicha(ficha);
      expect(motor).not.toBeNull();
      expect(fallbackWeeklyHours(motor!)).toBeGreaterThan(0);
    }
    expect(warn).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* 2 · LA PRECEDENCIA — manda la ficha, el evento afina                        */
/* -------------------------------------------------------------------------- */

describe("resolverModalidad — precedencia ficha → evento → aviso", () => {
  it("CORREDOR PURO SIN EVENTO: manda la ficha, no se asume triatlón", () => {
    // El caso medido: antes salía "triathlon" y se le sembraban horas de nado
    // y bici que nunca iba a hacer, sin ningún aviso.
    const r = resolverModalidad({ fichaModality: "running_only" });
    expect(r.modality).toBe("running");
    expect(r.origen).toBe("ficha");
    expect(r.contradiccion).toBeNull();
    expect(disciplinesForModality(r.modality)).toEqual(["carrera"]);
  });

  it("CICLISTA PURO SIN EVENTO: idem", () => {
    const r = resolverModalidad({ fichaModality: "cycling_only" });
    expect(r.modality).toBe("cycling");
    expect(r.origen).toBe("ficha");
    expect(disciplinesForModality(r.modality)).toEqual(["ciclismo"]);
  });

  it("la ficha GANA al evento cuando se contradicen, y lo AVISA", () => {
    const r = resolverModalidad({
      fichaModality: "running_only",
      eventSport: "triathlon",
      eventDistance: "olympic",
    });
    expect(r.modality).toBe("running");
    expect(r.origen).toBe("ficha");
    expect(r.contradiccion).toEqual({ ficha: "running", evento: "triathlon" });
  });

  it("el EVENTO afina donde la ficha no llega: duatlón", () => {
    // La ficha no tiene duatlón (no está en el CHECK de la columna), así que es
    // el único dato que el evento puede aportar. No es teórico: 2 de los 28
    // atletas de la base tienen ficha `triathlon` y evento de duatlón.
    const r = resolverModalidad({
      fichaModality: "triathlon",
      eventSport: "duathlon",
      eventDistance: "olympic",
    });
    expect(r.modality).toBe("duathlon");
    expect(r.origen).toBe("evento");
    expect(r.contradiccion).toBeNull();
    expect(disciplinesForModality(r.modality)).toEqual(["ciclismo", "carrera"]);
  });

  it("ficha y evento de acuerdo: manda la ficha y no hay nada que avisar", () => {
    const r = resolverModalidad({
      fichaModality: "triathlon",
      eventSport: "triathlon",
      eventDistance: "ironman",
    });
    expect(r.modality).toBe("triathlon");
    expect(r.origen).toBe("ficha");
    expect(r.contradiccion).toBeNull();
  });

  it("sin ficha reconocible, manda el EVENTO", () => {
    const r = resolverModalidad({ fichaModality: null, eventSport: "bike", eventDistance: "custom" });
    expect(r.modality).toBe("cycling");
    expect(r.origen).toBe("evento");
  });

  it("un valor de ficha DESCONOCIDO no manda: cae al evento", () => {
    const r = resolverModalidad({
      fichaModality: "gravel_only",
      eventSport: "run",
      eventDistance: "marathon",
    });
    expect(r.modality).toBe("running");
    expect(r.origen).toBe("evento");
  });

  it("SIN NINGUNO DE LOS DOS: se asume triatlón y el origen lo delata", () => {
    const r = resolverModalidad({});
    expect(r.modality).toBe(MODALIDAD_ASUMIDA);
    expect(r.origen).toBe("asumida");
    expect(r.contradiccion).toBeNull();
  });

  it("es determinista", () => {
    const input = { fichaModality: "swimming_only", eventSport: "run", eventDistance: "10k" };
    expect(resolverModalidad(input)).toEqual(resolverModalidad(input));
  });
});

/* -------------------------------------------------------------------------- */
/* 3 · El vocabulario y los otros dos diccionarios (movidos aquí)              */
/* -------------------------------------------------------------------------- */

describe("vocabulario de la FICHA", () => {
  it("espeja el CHECK de athletes.modality (verificado contra la BD 2026-08-29)", () => {
    expect([...MODALIDADES_FICHA]).toEqual([
      "triathlon",
      "running_only",
      "cycling_only",
      "swimming_only",
    ]);
  });

  it("esModalidadFicha reconoce los suyos y rechaza los del motor", () => {
    expect(esModalidadFicha("running_only")).toBe(true);
    expect(esModalidadFicha("triathlon")).toBe(true);
    // "running" es del MOTOR, no de la ficha: no vale como valor de la columna.
    expect(esModalidadFicha("running")).toBe(false);
    expect(esModalidadFicha(null)).toBe(false);
    expect(esModalidadFicha(undefined)).toBe(false);
  });

  it("modalidadDeFicha traduce los cuatro y devuelve null para lo demás", () => {
    expect(modalidadDeFicha("triathlon")).toBe("triathlon");
    expect(modalidadDeFicha("running_only")).toBe("running");
    expect(modalidadDeFicha("cycling_only")).toBe("cycling");
    expect(modalidadDeFicha("swimming_only")).toBe("swimming");
    expect(modalidadDeFicha("duathlon")).toBeNull(); // la ficha NO lo tiene
    expect(modalidadDeFicha(null)).toBeNull();
    expect(modalidadDeFicha("")).toBeNull();
  });
});

// ── T-1.6 / T-1.7 — modalidad del EVENTO (movido de discipline-volume.test.ts) ──

describe("resolveModality — T-1.7", () => {
  it("'bike' sport → cycling (regardless of distance)", () => {
    expect(resolveModality("bike", "ironman")).toBe("cycling");
    expect(resolveModality("bike", "olympic")).toBe("cycling");
  });

  it("'swim' sport → swimming", () => {
    expect(resolveModality("swim", "ironman")).toBe("swimming");
    expect(resolveModality("swim", "sprint")).toBe("swimming");
  });

  it("'run' sport → running", () => {
    expect(resolveModality("run", "marathon")).toBe("running");
    expect(resolveModality("run", "ironman")).toBe("running");
  });

  it("'duathlon' sport → duathlon", () => {
    expect(resolveModality("duathlon", "olympic")).toBe("duathlon");
    expect(resolveModality("duathlon", "custom")).toBe("duathlon");
  });

  it("'triathlon' sport → triathlon", () => {
    expect(resolveModality("triathlon", "ironman")).toBe("triathlon");
    expect(resolveModality("triathlon", "sprint")).toBe("triathlon");
  });

  it("null sport + running distance → running (distance fallback)", () => {
    expect(resolveModality(null, "marathon")).toBe("running");
    expect(resolveModality(undefined, "half_marathon")).toBe("running");
    expect(resolveModality(null, "5k")).toBe("running");
  });

  it("null sport + tri distance → triathlon (distance fallback)", () => {
    expect(resolveModality(null, "ironman")).toBe("triathlon");
    expect(resolveModality(null, "olympic")).toBe("triathlon");
    expect(resolveModality(undefined, "custom")).toBe("triathlon");
  });

  it("unknown sport string → falls back to distance (triathlon)", () => {
    expect(resolveModality("cycling_road", "olympic")).toBe("triathlon");
  });
});

// ── disciplinesForModality (movido de coach-week-pattern.test.ts) ──

describe("disciplinesForModality", () => {
  it("mapea cada modalidad a sus disciplinas de resistencia", () => {
    expect(disciplinesForModality("triathlon")).toEqual(["natacion", "ciclismo", "carrera"]);
    expect(disciplinesForModality("duathlon")).toEqual(["ciclismo", "carrera"]);
    expect(disciplinesForModality("running")).toEqual(["carrera"]);
    expect(disciplinesForModality("cycling")).toEqual(["ciclismo"]);
    expect(disciplinesForModality("swimming")).toEqual(["natacion"]);
  });
});
