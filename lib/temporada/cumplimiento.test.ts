import { describe, expect, it } from "vitest";

import { cumplimientoDeLaSesion, etiquetaDeCumplimiento, horasDeLaSemana, type SesionParaCumplimiento } from "./cumplimiento";

const HOY = "2027-01-20";

function s(extra: Partial<SesionParaCumplimiento>): SesionParaCumplimiento {
  return { fecha: "2027-01-18", status: "planned", duracionS: 3600, metros: null, tss: null, hecho: null, ...extra };
}

const hecho = (moving: number | null, distance: number | null = null, tss: number | null = null) => ({ moving_time_s: moving, distance_m: distance, tss });

describe("cumplimientoDeLaSesion: los umbrales fijos (≥ 80 % hecha, 50–79 % parcial)", () => {
  it("80 % justo es hecha; 79 % es parcial; 50 % es parcial; 49 % no hecha", () => {
    expect(cumplimientoDeLaSesion(s({ hecho: hecho(2880) }), HOY)).toEqual({ estado: "hecha", pct: 80 });
    expect(cumplimientoDeLaSesion(s({ hecho: hecho(2844) }), HOY)).toEqual({ estado: "parcial", pct: 79 });
    expect(cumplimientoDeLaSesion(s({ hecho: hecho(1800) }), HOY)).toEqual({ estado: "parcial", pct: 50 });
    expect(cumplimientoDeLaSesion(s({ hecho: hecho(1764) }), HOY)).toEqual({ estado: "no_hecha", pct: 49 });
  });

  it("hacer de más sigue siendo hecha", () => {
    expect(cumplimientoDeLaSesion(s({ hecho: hecho(5400) }), HOY).estado).toBe("hecha");
  });

  it("sin duración mide por distancia y, si tampoco, por TSS", () => {
    expect(cumplimientoDeLaSesion(s({ duracionS: null, metros: 3000, hecho: hecho(null, 2100) }), HOY)).toEqual({ estado: "parcial", pct: 70 });
    expect(cumplimientoDeLaSesion(s({ duracionS: null, tss: 100, hecho: hecho(null, null, 90) }), HOY)).toEqual({ estado: "hecha", pct: 90 });
  });

  it("con actividad y nada planificado que medir, hecha", () => {
    expect(cumplimientoDeLaSesion(s({ duracionS: null, hecho: hecho(1200) }), HOY)).toEqual({ estado: "hecha", pct: null });
  });

  it("marcada a mano sin actividad = hecha; saltada = no hecha", () => {
    expect(cumplimientoDeLaSesion(s({ status: "completed" }), HOY).estado).toBe("hecha");
    expect(cumplimientoDeLaSesion(s({ status: "skipped" }), HOY).estado).toBe("no_hecha");
  });

  it("sin actividad: pasada = no hecha, hoy = hoy, después = prevista", () => {
    expect(cumplimientoDeLaSesion(s({}), HOY).estado).toBe("no_hecha");
    expect(cumplimientoDeLaSesion(s({ fecha: HOY }), HOY).estado).toBe("hoy");
    expect(cumplimientoDeLaSesion(s({ fecha: "2027-01-22" }), HOY).estado).toBe("prevista");
  });

  it("una opcional nunca sale como no hecha", () => {
    expect(cumplimientoDeLaSesion(s({ opcional: true }), HOY).estado).toBe("opcional");
    expect(cumplimientoDeLaSesion(s({ opcional: true, status: "skipped" }), HOY).estado).toBe("opcional");
    expect(cumplimientoDeLaSesion(s({ opcional: true, hecho: hecho(600) }), HOY).estado).toBe("opcional");
    expect(cumplimientoDeLaSesion(s({ opcional: true, hecho: hecho(3600) }), HOY).estado).toBe("hecha");
  });
});

describe("etiquetaDeCumplimiento", () => {
  it("los textos de la tarjeta", () => {
    expect(etiquetaDeCumplimiento({ estado: "parcial", pct: 70 })).toBe("Parcial · 70 %");
    expect(etiquetaDeCumplimiento({ estado: "hecha", pct: 95 })).toBe("Hecha");
    expect(etiquetaDeCumplimiento({ estado: "no_hecha", pct: null })).toBe("No hecha");
    expect(etiquetaDeCumplimiento({ estado: "prevista", pct: null })).toBe("");
  });
});

describe("horasDeLaSemana", () => {
  it("lo previsto sin las opcionales; lo hecho por actividad o, marcada, por lo planificado", () => {
    const r = horasDeLaSemana([
      s({ duracionS: 3600, hecho: hecho(3000) }),
      s({ duracionS: 1800, status: "completed" }),
      s({ duracionS: 1200, opcional: true }),
      s({ duracionS: 7200 }),
    ]);
    expect(r.previstas).toBeCloseTo(3.5);
    expect(r.hechas).toBeCloseTo(3000 / 3600 + 0.5);
  });
});
