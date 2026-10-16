import { describe, expect, it, vi } from "vitest";

import {
  esFaltaDeEsquema,
  leerActividad,
  leerActividades,
  leerGruposVivos,
  ultimaActividadPorAtleta,
  type ClienteActividades,
} from "./leer";

/**
 * Cliente falso: devuelve las filas de cada tabla, y para `intervals_activities`
 * puede simular que la migración 20261013100000 NO está aplicada (falla todo
 * `select` que nombre una columna nueva o su tabla de detalle). Para
 * `trainingpeaks_activities` puede simular que su tabla NO existe
 * (`tpAusente`) o que falla por otra cosa (`tpFalla`). Recuerda la ventana de
 * fechas de cada lectura.
 */
function clienteFalso(opts: {
  strava?: Array<Record<string, unknown>>;
  intervals?: Array<Record<string, unknown>>;
  tp?: Array<Record<string, unknown>>;
  sinMigracion?: boolean;
  tpAusente?: boolean;
  tpFalla?: boolean;
}) {
  const selects: Array<{ tabla: string; sel: string }> = [];
  const ventanas: Array<{ tabla: string; gte: string | null; lte: string | null }> = [];
  const filasDe = (tabla: string) =>
    tabla === "strava_activities"
      ? (opts.strava ?? [])
      : tabla === "intervals_activities"
        ? (opts.intervals ?? [])
        : tabla === "trainingpeaks_activities"
          ? (opts.tp ?? [])
          : [];
  const errorDe = (tabla: string) => {
    if (tabla !== "trainingpeaks_activities") return null;
    if (opts.tpAusente) return { code: "PGRST205", message: "Could not find the table 'public.trainingpeaks_activities'" };
    if (opts.tpFalla) return { code: "57014", message: "canceling statement due to statement timeout" };
    return null;
  };
  function from(tabla: string) {
    let sel = "";
    let eqId: unknown = undefined;
    const ventana = { tabla, gte: null as string | null, lte: null as string | null };
    const api = {
      select(s: string) {
        sel = s;
        selects.push({ tabla, sel: s });
        ventanas.push(ventana);
        return api;
      },
      in: () => api,
      gte(_col: string, v: string) {
        ventana.gte = v;
        return api;
      },
      lte(_col: string, v: string) {
        ventana.lte = v;
        return api;
      },
      eq(col: string, v: unknown) {
        if (col === "id") eqId = v;
        return api;
      },
      order: () => api,
      limit: () => api,
      range: () => api,
      maybeSingle: async () => {
        const error = errorDe(tabla);
        if (error) return { data: null, error };
        return { data: filasDe(tabla).find((f) => f.id === eqId) ?? null, error: null };
      },
      then(ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        const error = errorDe(tabla);
        if (error) return Promise.resolve({ data: null, error }).then(ok, ko);
        if (tabla === "intervals_activities" && opts.sinMigracion) {
          // Como PostgREST de verdad: primero la columna, luego la relación.
          if (/\btss\b/.test(sel)) {
            return Promise.resolve({ data: null, error: { code: "42703", message: "column tss does not exist" } }).then(ok, ko);
          }
          if (sel.includes("intervals_activity_details")) {
            return Promise.resolve({ data: null, error: { code: "PGRST200", message: "no relationship" } }).then(ok, ko);
          }
        }
        return Promise.resolve({ data: filasDe(tabla), error: null }).then(ok, ko);
      },
    };
    return api;
  }
  return { supabase: { from } as unknown as ClienteActividades, selects, ventanas };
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

/* --------------------------------------------------- TrainingPeaks (3.ª fuente) */

const ID_TP = "tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427";
const filaTp = {
  id: ID_TP,
  athlete_id: "a1",
  workout_day: "2026-08-20",
  start_date_local: "2026-08-20T00:00:00+00:00",
  sport_type: "Ride",
  moving_time_s: 3600,
  distance_m: 30000,
  rpe: 6,
  tss: 50,
};
const stravaDeLaTarde = {
  id: 77,
  athlete_id: "a1",
  start_date_local: "2026-08-20T18:00:00+00:00",
  sport_type: "Ride",
  moving_time_s: 3500,
  tss: 60,
  matched_assignment_id: null,
};

describe("leerActividades — la tercera fuente, TrainingPeaks", () => {
  it("sin la tabla la lectura FALLA: una fuente que falta no se da por vacía (la migración está aplicada)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { supabase } = clienteFalso({ intervals: [icu], tpAusente: true });
      const r = await leerActividades(supabase, { athleteIds: ["a1"] });
      expect(r).toEqual({ ok: false, error: expect.stringContaining("trainingpeaks_activities") });
    } finally {
      error.mockRestore();
    }
  });

  it("lee la tabla y funde su fila con la de Strava del mismo día: UNA actividad, con el RPE de TrainingPeaks", async () => {
    const { supabase, selects } = clienteFalso({ strava: [stravaDeLaTarde], tp: [filaTp] });
    const r = await leerActividades(supabase, { athleteIds: ["a1"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.actividades).toHaveLength(1);
    expect(r.actividades[0].id).toBe("77");
    expect(r.actividades[0].rpe).toBe(6);
    expect(r.actividades[0].fuentes).toEqual(["strava", "trainingpeaks"]);
    // Pide el día (`workout_day`) para casar, y no pide los comentarios en las listas.
    const sel = selects.find((s) => s.tabla === "trainingpeaks_activities")!.sel;
    expect(sel).toContain("workout_day");
    expect(sel).not.toContain("comentario_atleta");
  });

  it("una sesión que solo está en TrainingPeaks sale con su día y sin hora", async () => {
    const { supabase } = clienteFalso({ tp: [filaTp] });
    const r = await leerActividades(supabase, { athleteIds: ["a1"], completa: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.actividades).toHaveLength(1);
    expect(r.actividades[0].id).toBe(ID_TP);
    expect(r.actividades[0].sin_hora).toBe(true);
    expect(r.actividades[0].start_date_local.slice(0, 10)).toBe("2026-08-20");
  });

  it("con `completa` pide también los comentarios; con detalle pedido sale vacío, no ausente", async () => {
    const { supabase, selects } = clienteFalso({ tp: [filaTp] });
    const r = await leerActividades(supabase, { athleteIds: ["a1"], completa: true, detalle: ["streams"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(selects.find((s) => s.tabla === "trainingpeaks_activities")!.sel).toContain("comentario_atleta");
    expect(r.actividades[0].detalle?.streams).toBeNull();
  });

  it("para emparejar con ASIGNACIONES no se lee TrainingPeaks (no tiene emparejado con el plan)", async () => {
    const { supabase, selects } = clienteFalso({ strava: [{ ...stravaDeLaTarde, matched_assignment_id: "wa1" }], tp: [filaTp] });
    const r = await leerActividades(supabase, { athleteIds: ["a1"], asignaciones: ["wa1"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(selects.some((s) => s.tabla === "trainingpeaks_activities")).toBe(false);
    expect(r.actividades.map((a) => a.id)).toEqual(["77"]);
    expect(r.actividades[0].rpe).toBeNull();
  });

  it("un fallo de TrainingPeaks se devuelve: media carga sería un CTL falso", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { supabase } = clienteFalso({ strava: [stravaDeLaTarde], tpFalla: true });
      const r = await leerActividades(supabase, { athleteIds: ["a1"] });
      expect(r).toEqual({ ok: false, error: expect.stringContaining("statement timeout") });
    } finally {
      error.mockRestore();
    }
  });
});

describe("leerActividad — por su id canónico, de cualquiera de las tres fuentes", () => {
  it("«tp-…»: lee la fila de TrainingPeaks y busca su gemela viva en el DÍA ENTERO (no en ±6 h)", async () => {
    const { supabase, ventanas } = clienteFalso({ strava: [stravaDeLaTarde], tp: [filaTp] });
    const r = await leerActividad(supabase, ID_TP);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // La de Strava empezó a las 18:00; TrainingPeaks cae a medianoche: 18 h antes.
    expect(r.actividad?.id).toBe("77");
    expect(r.actividad?.trainingpeaks_id).toBe(ID_TP);
    expect(r.actividad?.rpe).toBe(6);
    const lecturaStrava = ventanas.filter((v) => v.tabla === "strava_activities").at(-1)!;
    expect(lecturaStrava.gte).toBe("2026-08-20T00:00:00.000Z");
    expect(lecturaStrava.lte).toBe("2026-08-20T23:59:59.999Z");
  });

  it("«tp-…» sin gemela viva: la actividad es la de TrainingPeaks, sin hora", async () => {
    const { supabase } = clienteFalso({ tp: [filaTp] });
    const r = await leerActividad(supabase, ID_TP);
    expect(r.ok && r.actividad?.id).toBe(ID_TP);
    expect(r.ok && r.actividad?.sin_hora).toBe(true);
  });

  it("«tp-…» que no existe (o de otro atleta: RLS) → null", async () => {
    const { supabase } = clienteFalso({ tp: [] });
    expect(await leerActividad(supabase, ID_TP)).toEqual({ ok: true, actividad: null });
  });

  it("el id de Strava encuentra también a su gemela de TrainingPeaks, aunque esté a más de 6 h", async () => {
    const { supabase, ventanas } = clienteFalso({ strava: [stravaDeLaTarde], tp: [filaTp] });
    const r = await leerActividad(supabase, "77");
    expect(r.ok && r.actividad?.trainingpeaks_id).toBe(ID_TP);
    expect(r.ok && r.actividad?.rpe).toBe(6);
    // La ventana de la tercera tabla llega a la medianoche del día (18 h antes
    // de la salida, fuera de los ±6 h de antes) y cubre el día entero.
    const lecturaTp = ventanas.filter((v) => v.tabla === "trainingpeaks_activities").at(-1)!;
    expect(lecturaTp.gte).toBe("2026-08-20T00:00:00.000Z");
    expect(lecturaTp.lte! >= "2026-08-20T23:59:59.999Z").toBe(true);
  });

  it("un id que no es de ninguna fuente → null, sin consultar", async () => {
    const { supabase, selects } = clienteFalso({});
    expect(await leerActividad(supabase, "no-es-un-id")).toEqual({ ok: true, actividad: null });
    expect(await leerActividad(supabase, "tp-123")).toEqual({ ok: true, actividad: null });
    expect(selects).toHaveLength(0);
  });
});

describe("ultimaActividadPorAtleta — de cualquier fuente", () => {
  it("cuenta TrainingPeaks; la fuente viva del mismo día gana por la hora", async () => {
    const { supabase } = clienteFalso({
      strava: [{ athlete_id: "a1", start_date_local: "2026-08-20T07:00:00+00:00" }],
      tp: [
        { athlete_id: "a1", start_date_local: "2026-08-20T00:00:00+00:00" },
        { athlete_id: "a2", start_date_local: "2026-07-01T00:00:00+00:00" },
      ],
    });
    const m = await ultimaActividadPorAtleta(supabase, ["a1", "a2"]);
    expect(m.get("a1")).toBe("2026-08-20T07:00:00+00:00");
    expect(m.get("a2")).toBe("2026-07-01T00:00:00+00:00");
  });

});

describe("leerGruposVivos — las fuentes vivas agrupadas, sin TrainingPeaks (la pasada en seco del importador)", () => {
  const strava = {
    id: 5,
    athlete_id: "a1",
    start_date_local: "2026-10-01T08:05:00+00:00",
    sport_type: "Run",
    moving_time_s: 2400,
  };

  it("devuelve las filas crudas agrupadas por sesión y NO lee la tabla de TrainingPeaks", async () => {
    const { supabase, selects } = clienteFalso({
      strava: [strava],
      intervals: [icu],
      tp: [{ id: "tp-x", athlete_id: "a1", workout_day: "2026-10-01", start_date_local: "2026-10-01T00:00:00+00:00" }],
    });
    const r = await leerGruposVivos(supabase, { athleteIds: ["a1"], desde: "2026-10-01", hasta: "2026-10-01" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Strava (08:05) e intervals.icu (08:00) son la misma sesión: UN grupo con las dos filas.
    expect(r.grupos).toHaveLength(1);
    expect(r.grupos[0].strava?.id).toBe(5);
    expect(r.grupos[0].intervals?.id).toBe("i1");
    expect(r.grupos[0].tp).toBeNull();
    expect(selects.some((s) => s.tabla === "trainingpeaks_activities")).toBe(false);
  });

  it("sin atletas no lee nada; un fallo se devuelve (no se pinta como «no hay sesiones»)", async () => {
    const { supabase, selects } = clienteFalso({});
    expect(await leerGruposVivos(supabase, { athleteIds: [] })).toEqual({ ok: true, grupos: [] });
    expect(selects).toHaveLength(0);

    const roto = {
      from: () => {
        const api: Record<string, unknown> = {};
        for (const m of ["select", "in", "gte", "lte", "order", "limit", "range"]) api[m] = () => api;
        api.then = (ok?: (v: unknown) => unknown) =>
          Promise.resolve({ data: null, error: { code: "57014", message: "statement timeout" } }).then(ok);
        return api;
      },
    } as unknown as ClienteActividades;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await leerGruposVivos(roto, { athleteIds: ["a1"] });
    expect(r).toEqual({ ok: false, error: "statement timeout" });
  });
});

describe("leerActividades — paginar con empates no repite ni pierde filas", () => {
  /**
   * Un PostgREST falso que hace lo que hace Postgres: ordena por las columnas
   * pedidas y, entre lo que sigue empatado, devuelve el orden que le da la gana
   * (aquí, uno distinto en cada consulta), y corta en `range`. En
   * TrainingPeaks TODAS las sesiones de un día empiezan a medianoche: con
   * 1.500 sesiones empatadas, solo un desempate por `id` hace que la segunda
   * página siga donde acabó la primera.
   */
  function clienteConEmpates(filasTp: Array<Record<string, unknown>>) {
    let consulta = 0;
    function from(tabla: string) {
      const orden: Array<{ col: string; asc: boolean }> = [];
      let rango: [number, number] | null = null;
      const api = {
        select: () => api,
        in: () => api,
        gte: () => api,
        lte: () => api,
        limit: () => api,
        order(col: string, o: { ascending: boolean }) {
          orden.push({ col, asc: o.ascending });
          return api;
        },
        range(d: number, h: number) {
          rango = [d, h];
          return api;
        },
        then(ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
          const filas = tabla === "trainingpeaks_activities" ? [...filasTp] : [];
          consulta += 1;
          // El orden de los empates: un barajado distinto en cada consulta.
          const azar = new Map(filas.map((f, i) => [f, ((i + 1) * 7919 * consulta) % 104729]));
          filas.sort((a, b) => {
            for (const { col, asc } of orden) {
              const x = String(a[col]);
              const y = String(b[col]);
              if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
            }
            return azar.get(a)! - azar.get(b)!;
          });
          const data = rango ? filas.slice(rango[0], rango[1] + 1) : filas;
          return Promise.resolve({ data, error: null }).then(ok, ko);
        },
      };
      return api;
    }
    return { from } as unknown as ClienteActividades;
  }

  it("1.500 sesiones de TrainingPeaks el mismo día: salen las 1.500, cada una una vez", async () => {
    const filas = Array.from({ length: 1500 }, (_, i) => ({
      id: `tp-${String(i).padStart(8, "0")}-0000-0000-0000-000000000000`,
      athlete_id: "a1",
      workout_day: "2025-03-01",
      start_date_local: "2025-03-01T00:00:00+00:00",
      sport_type: "Run",
      moving_time_s: 1800 + i,
    }));
    const r = await leerActividades(clienteConEmpates(filas), { athleteIds: ["a1"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ids = r.actividades.map((a) => a.trainingpeaks_id);
    expect(new Set(ids).size).toBe(1500);
    expect(ids).toHaveLength(1500);
  });
});
