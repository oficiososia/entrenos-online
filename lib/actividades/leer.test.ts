import { describe, expect, it, vi } from "vitest";

import { esFaltaDeEsquema, leerActividades, type ClienteActividades } from "./leer";

/**
 * Cliente falso: devuelve las filas de cada tabla, y para `intervals_activities`
 * puede simular que la migración 20261013100000 NO está aplicada (falla todo
 * `select` que nombre una columna nueva o su tabla de detalle).
 */
function clienteFalso(opts: {
  strava?: Array<Record<string, unknown>>;
  intervals?: Array<Record<string, unknown>>;
  sinMigracion?: boolean;
}) {
  const selects: Array<{ tabla: string; sel: string }> = [];
  function from(tabla: string) {
    let sel = "";
    const api = {
      select(s: string) {
        sel = s;
        selects.push({ tabla, sel: s });
        return api;
      },
      in: () => api,
      gte: () => api,
      lte: () => api,
      order: () => api,
      limit: () => api,
      range: () => api,
      then(ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        if (tabla === "intervals_activities" && opts.sinMigracion) {
          // Como PostgREST de verdad: primero la columna, luego la relación.
          if (/\btss\b/.test(sel)) {
            return Promise.resolve({ data: null, error: { code: "42703", message: "column tss does not exist" } }).then(ok, ko);
          }
          if (sel.includes("intervals_activity_details")) {
            return Promise.resolve({ data: null, error: { code: "PGRST200", message: "no relationship" } }).then(ok, ko);
          }
        }
        const data = tabla === "strava_activities" ? (opts.strava ?? []) : tabla === "intervals_activities" ? (opts.intervals ?? []) : [];
        return Promise.resolve({ data, error: null }).then(ok, ko);
      },
    };
    return api;
  }
  return { supabase: { from } as unknown as ClienteActividades, selects };
}

const icu = {
  id: "i1",
  athlete_id: "a1",
  source: "COROS",
  start_date_local: "2026-10-01T08:00:00",
  type: "Run",
  moving_time_s: 2400,
  average_heartrate: 150,
  training_load: 40,
  matched_strava_id: null,
  matched_assignment_id: null,
};

describe("esFaltaDeEsquema", () => {
  it("reconoce columna, tabla y relación que faltan", () => {
    for (const code of ["42703", "42P01", "PGRST200", "PGRST204", "PGRST205"]) {
      expect(esFaltaDeEsquema({ code })).toBe(true);
    }
    expect(esFaltaDeEsquema({ code: "57014" })).toBe(false);
    expect(esFaltaDeEsquema(null)).toBe(false);
  });
});

describe("leerActividades — funciona SIN la migración", () => {
  it("sin las columnas nuevas ni el detalle, repite sin ellos y la actividad sale igual", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { supabase, selects } = clienteFalso({ intervals: [icu], sinMigracion: true });
      const r = await leerActividades(supabase, { athleteIds: ["a1"], detalle: ["hr_zone_buckets"] });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.actividades).toHaveLength(1);
      expect(r.actividades[0].id).toBe("i1");
      expect(r.actividades[0].average_heartrate).toBe(150);
      // Su TSS, sin columna propia, es la carga de intervals.icu.
      expect(r.actividades[0].tss).toBe(40);
      expect(r.actividades[0].tss_procedencia).toBe("intervals");
      // El detalle se pidió: sale vacío, no ausente.
      expect(r.actividades[0].detalle?.hr_zone_buckets).toBeNull();
      const ultima = selects.filter((s) => s.tabla === "intervals_activities").at(-1)!;
      expect(ultima.sel).not.toMatch(/\btss\b|intervals_activity_details/);
    } finally {
      warn.mockRestore();
    }
  });

  it("varias lecturas A LA VEZ sin la migración: todas salen bien (el listón lo baja cada una por su cuenta)", async () => {
    // Módulo fresco: sin lo que hayan aprendido los tests de arriba.
    vi.resetModules();
    const fresco = await import("./leer");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { supabase } = clienteFalso({ intervals: [icu], sinMigracion: true });
      const rs = await Promise.all([
        fresco.leerActividades(supabase, { athleteIds: ["a1"], detalle: ["hr_zone_buckets"] }),
        fresco.leerActividades(supabase, { athleteIds: ["a1"] }),
        fresco.leerActividades(supabase, { athleteIds: ["a1"], detalle: ["streams"] }),
        fresco.leerActividades(supabase, { athleteIds: ["a1"], limite: 5 }),
      ]);
      for (const r of rs) {
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.actividades.map((a) => a.id)).toEqual(["i1"]);
      }
      expect(error).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });

  it("sin atletas, ni consulta", async () => {
    const { supabase, selects } = clienteFalso({});
    expect(await leerActividades(supabase, { athleteIds: [] })).toEqual({ ok: true, actividades: [] });
    expect(selects).toHaveLength(0);
  });
});
