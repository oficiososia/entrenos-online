import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { backfillTssForAthlete } from "./metrics-backfill";

/**
 * DÓNDE SE GUARDA EL TSS (2026-10-14). `backfillTssForAthlete` calcula el TSS
 * sobre la actividad FUNDIDA y lo guarda en su fila REPRESENTANTE: la de
 * Strava, y si no la de intervals.icu, y si no la de TrainingPeaks. Lo que se
 * fija aquí es lo que hace que «Deshacer» una importación de TrainingPeaks
 * devuelva el CTL exacto: una actividad con fuente viva NUNCA guarda su TSS en
 * la fila de TrainingPeaks, y un TSS guardado en la fila viva no depende de
 * ella.
 */

const ATLETA = "a1";
const ID_TP = "tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427";

// Con umbral de pulso y nada más: el TSS sale del pulso medio.
vi.mock("./metrics-sql", () => ({
  getAthleteThresholds: vi.fn(async () => ({
    ftpWatts: null,
    thresholdHr: 170,
    maxHr: 190,
    thresholdPaceSPerKm: null,
    cssSwimSPer100m: null,
  })),
}));

interface Escritura {
  tabla: string;
  id: unknown;
  valores: Record<string, unknown>;
}

/**
 * Cliente falso: lee las filas de cada tabla (`leerActividades`) y registra los
 * UPDATE de `tss`/`if_factor`. `rlsBloquea` simula la RLS que deja el UPDATE en
 * cero filas (PostgREST contesta 204 sin error).
 */
function clienteFalso(opts: {
  strava?: Array<Record<string, unknown>>;
  intervals?: Array<Record<string, unknown>>;
  tp?: Array<Record<string, unknown>>;
  rlsBloquea?: boolean;
}) {
  const escrituras: Escritura[] = [];
  const filasDe = (tabla: string) =>
    tabla === "strava_activities"
      ? (opts.strava ?? [])
      : tabla === "intervals_activities"
        ? (opts.intervals ?? [])
        : tabla === "trainingpeaks_activities"
          ? (opts.tp ?? [])
          : [];
  function from(tabla: string) {
    let valores: Record<string, unknown> | null = null;
    let id: unknown = undefined;
    const api = {
      select: () => api,
      update(v: Record<string, unknown>) {
        valores = v;
        return api;
      },
      eq(_col: string, v: unknown) {
        id = v;
        return api;
      },
      in: () => api,
      gte: () => api,
      lte: () => api,
      order: () => api,
      limit: () => api,
      range: () => api,
      then(ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        if (valores) {
          escrituras.push({ tabla, id, valores });
          const data = opts.rlsBloquea ? [] : [{ id }];
          return Promise.resolve({ data, error: null }).then(ok, ko);
        }
        return Promise.resolve({ data: filasDe(tabla), error: null }).then(ok, ko);
      },
    };
    return api;
  }
  return { supabase: { from } as unknown as SupabaseClient<Database>, escrituras };
}

const strava = (over: Record<string, unknown> = {}) => ({
  id: 77,
  athlete_id: ATLETA,
  start_date_local: "2026-08-20T07:00:00+00:00",
  sport_type: "Run",
  moving_time_s: 3600,
  distance_m: 10000,
  average_heartrate: 150,
  tss: null,
  matched_assignment_id: null,
  manual_pair: false,
  ...over,
});

const icu = (over: Record<string, unknown> = {}) => ({
  id: "i5",
  athlete_id: ATLETA,
  source: "COROS",
  start_date_local: "2026-08-20T07:00:00",
  type: "Run",
  moving_time_s: 3600,
  distance_m: 10000,
  average_heartrate: 150,
  matched_strava_id: null,
  matched_assignment_id: null,
  ...over,
});

const tp = (over: Record<string, unknown> = {}) => ({
  id: ID_TP,
  athlete_id: ATLETA,
  workout_day: "2026-08-20",
  start_date_local: "2026-08-20T00:00:00+00:00",
  sport_type: "Run",
  moving_time_s: 3600,
  distance_m: 10000,
  average_heartrate: 150,
  tss: null,
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("backfillTssForAthlete — en qué fila se guarda el TSS", () => {
  it("una sesión que SOLO está en TrainingPeaks guarda su TSS en la tabla de TrainingPeaks, por su id", async () => {
    const { supabase, escrituras } = clienteFalso({ tp: [tp()] });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r).toEqual({ updated: 1, skipped: 0, unscored: 0, blocked: 0 });
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].tabla).toBe("trainingpeaks_activities");
    expect(escrituras[0].id).toBe(ID_TP);
    // hrTSS: 1 h a 150 de 170 → IF 0,882 → TSS 77,9.
    expect(escrituras[0].valores.tss).toBeCloseTo(77.9, 1);
    expect(escrituras[0].valores.if_factor).toBeCloseTo(0.882, 3);
  });

  it("una sesión de TrainingPeaks nunca se cuenta como «bloqueada» por no tener id de Strava ni de intervals.icu", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = clienteFalso({ tp: [tp(), tp({ id: "tp-2b4e28ba-2fa1-11d2-883f-0016d3cca427", workout_day: "2026-08-21", start_date_local: "2026-08-21T00:00:00+00:00" })] });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r.blocked).toBe(0);
    expect(r.updated).toBe(2);
    expect(error).not.toHaveBeenCalled();
  });

  it("si la RLS deja el UPDATE de TrainingPeaks en cero filas, SÍ se cuenta bloqueada (permisos, no datos)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = clienteFalso({ tp: [tp()], rlsBloquea: true });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r.blocked).toBe(1);
    expect(r.updated).toBe(0);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("fundida con Strava (mismo día, misma familia, ±10 %) el TSS va a la fila de STRAVA, no a la de TrainingPeaks", async () => {
    const { supabase, escrituras } = clienteFalso({ strava: [strava()], tp: [tp({ moving_time_s: 3500 })] });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r.updated).toBe(1);
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].tabla).toBe("strava_activities");
    expect(escrituras[0].id).toBe(77);
  });

  it("fundida con intervals.icu (sin Strava) el TSS va a la fila de intervals.icu", async () => {
    const { supabase, escrituras } = clienteFalso({ intervals: [icu()], tp: [tp()] });
    await backfillTssForAthlete(supabase, ATLETA);
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].tabla).toBe("intervals_activities");
    expect(escrituras[0].id).toBe("i5");
  });

  it("el TSS guardado en la fila viva NO depende de TrainingPeaks: lo que TrainingPeaks sabe y Strava no, no entra", async () => {
    // Strava sin pulso, TrainingPeaks con pulso: si TrainingPeaks rellenara el
    // pulso, el TSS saldría y se guardaría en Strava, y sobreviviría a deshacer.
    const { supabase, escrituras } = clienteFalso({
      strava: [strava({ average_heartrate: null, distance_m: null })],
      tp: [tp({ average_heartrate: 150 })],
    });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r).toEqual({ updated: 0, skipped: 1, unscored: 1, blocked: 0 });
    expect(escrituras).toHaveLength(0);
  });

  it("…y es el mismo TSS que sin la fila de TrainingPeaks", async () => {
    const sin = clienteFalso({ strava: [strava()] });
    await backfillTssForAthlete(sin.supabase, ATLETA);
    const con = clienteFalso({ strava: [strava()], tp: [tp({ average_heartrate: 120, moving_time_s: 3450 })] });
    await backfillTssForAthlete(con.supabase, ATLETA);
    expect(con.escrituras).toEqual(sin.escrituras);
  });

  it("lo que ya tiene TSS propio no se recalcula, salvo con forceAll", async () => {
    const { supabase, escrituras } = clienteFalso({ tp: [tp({ tss: 40 })] });
    const normal = await backfillTssForAthlete(supabase, ATLETA);
    expect(normal.updated).toBe(0);
    expect(escrituras).toHaveLength(0);
    const forzado = await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(forzado.updated).toBe(1);
    expect(escrituras[0].tabla).toBe("trainingpeaks_activities");
  });
});

describe("backfillTssForAthlete — `soloFuente: \"trainingpeaks\"` (el importador no toca lo vivo)", () => {
  const OTRO_TP = "tp-2b4e28ba-2fa1-11d2-883f-0016d3cca427";

  it("solo las actividades cuya representante es la de TrainingPeaks: la de Strava sin TSS NO se escribe", async () => {
    const { supabase, escrituras } = clienteFalso({
      // Una de Strava sin TSS (la hay en cualquier atleta que aún no ha recalculado).
      strava: [strava()],
      // Una de TP fundida con esa de Strava, y otra de TP que va sola otro día.
      tp: [tp({ moving_time_s: 3500 }), tp({ id: OTRO_TP, workout_day: "2026-08-25", start_date_local: "2026-08-25T00:00:00+00:00" })],
    });
    const r = await backfillTssForAthlete(supabase, ATLETA, { soloFuente: "trainingpeaks" });
    expect(r).toEqual({ updated: 1, skipped: 0, unscored: 0, blocked: 0 });
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].tabla).toBe("trainingpeaks_activities");
    expect(escrituras[0].id).toBe(OTRO_TP);
  });

  it("tampoco escribe en intervals.icu", async () => {
    const { supabase, escrituras } = clienteFalso({ intervals: [icu()], tp: [tp()] });
    const r = await backfillTssForAthlete(supabase, ATLETA, { soloFuente: "trainingpeaks" });
    expect(r.updated).toBe(0);
    expect(escrituras).toHaveLength(0);
  });

  it("sin la opción, todo como siempre: la de Strava sí se escribe", async () => {
    const { supabase, escrituras } = clienteFalso({ strava: [strava()], tp: [tp({ moving_time_s: 3500 })] });
    await backfillTssForAthlete(supabase, ATLETA);
    expect(escrituras.map((e) => e.tabla)).toEqual(["strava_activities"]);
  });

  it("deshacer devuelve el TSS exacto: tras borrar las filas de TP, ninguna fila viva cambió", async () => {
    // El TSS que esta opción escribió vive en la fila de TP; las vivas siguen como estaban.
    const { supabase, escrituras } = clienteFalso({ strava: [strava()], intervals: [icu({ id: "i9", start_date_local: "2026-09-01T07:00:00" })], tp: [tp({ moving_time_s: 3500 })] });
    await backfillTssForAthlete(supabase, ATLETA, { soloFuente: "trainingpeaks" });
    expect(escrituras.filter((e) => e.tabla !== "trainingpeaks_activities")).toEqual([]);
  });

  it("con forceAll y soloFuente recalcula solo las de TP que van solas", async () => {
    const { supabase, escrituras } = clienteFalso({ strava: [strava({ tss: 50 })], tp: [tp({ tss: 40, id: OTRO_TP, workout_day: "2026-08-25", start_date_local: "2026-08-25T00:00:00+00:00" })] });
    const r = await backfillTssForAthlete(supabase, ATLETA, { soloFuente: "trainingpeaks", forceAll: true });
    expect(r.updated).toBe(1);
    expect(escrituras.map((e) => e.tabla)).toEqual(["trainingpeaks_activities"]);
  });
});
