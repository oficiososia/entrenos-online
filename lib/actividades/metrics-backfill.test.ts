import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { backfillTssForAthlete } from "./metrics-backfill";
import { cargaDiaria, pmcDesdeElArranque } from "./metrics";

/**
 * DÓNDE SE GUARDA EL TSS (2026-10-14). `backfillTssForAthlete` calcula el TSS
 * sobre la actividad FUNDIDA y lo guarda en su fila REPRESENTANTE: la de
 * intervals.icu (la viva) y, si no, la de TrainingPeaks. Lo que se
 * fija aquí es lo que hace que «Deshacer» una importación de TrainingPeaks
 * devuelva el CTL exacto: una actividad con fuente viva NUNCA guarda su TSS en
 * la fila de TrainingPeaks, y un TSS guardado en la fila viva no depende de
 * ella.
 */

const ATLETA = "a1";
const ID_TP = "tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427";

// Con umbral de pulso y nada más: el TSS sale del pulso medio.
const FISIO = {
  ftp_watts: null,
  threshold_hr: 170,
  max_hr: 190,
  threshold_pace_s_per_km: null,
  css_swim_s_per_100m: null,
};

interface Escritura {
  tabla: string;
  id: unknown;
  valores: Record<string, unknown>;
}

/**
 * Cliente falso: lee las filas de cada tabla (`leerActividades`), los umbrales
 * de hoy (`athlete_physiology`, `fisio`) y sus fotos con fecha
 * (`athlete_physiology_history`, `fotos`; `historialError` simula la tabla que
 * falta o un fallo), y registra los UPDATE de `tss`/`if_factor`. `rlsBloquea`
 * simula la RLS que deja el UPDATE en cero filas (PostgREST contesta 204 sin
 * error).
 */
function clienteFalso(opts: {
  /** Más filas de `intervals_activities` (las de `viva()`). */
  vivas?: Array<Record<string, unknown>>;
  intervals?: Array<Record<string, unknown>>;
  tp?: Array<Record<string, unknown>>;
  rlsBloquea?: boolean;
  fisio?: Record<string, unknown>;
  fotos?: Array<Record<string, unknown>>;
  historialError?: { code: string; message: string };
  /** Filas de `intervals_activity_details` (los streams) y su fallo. */
  detalles?: Array<Record<string, unknown>>;
  detallesError?: { code: string; message: string };
  /** El UPDATE con las columnas de la carga falla como sin la migración. */
  sinColumnasDeCarga?: boolean;
  /** Filas de `trainingpeaks_mmp` (la NP de los .FIT) y su fallo. */
  mmp?: Array<Record<string, unknown>>;
  mmpError?: { code: string; message: string };
}) {
  const escrituras: Escritura[] = [];
  const filasDe = (tabla: string) =>
    tabla === "intervals_activities"
        ? [...(opts.vivas ?? []), ...(opts.intervals ?? [])]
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
      maybeSingle: () =>
        Promise.resolve({ data: tabla === "athlete_physiology" ? (opts.fisio ?? FISIO) : null, error: null }),
      then(ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        if (valores) {
          if (opts.sinColumnasDeCarga && "eco" in valores) {
            return Promise.resolve({ data: null, error: { code: "PGRST204", message: "no eco column" } }).then(ok, ko);
          }
          escrituras.push({ tabla, id, valores });
          const data = opts.rlsBloquea ? [] : [{ id }];
          return Promise.resolve({ data, error: null }).then(ok, ko);
        }
        if (tabla === "intervals_activity_details") {
          return Promise.resolve(opts.detallesError ? { data: null, error: opts.detallesError } : { data: opts.detalles ?? [], error: null }).then(ok, ko);
        }
        if (tabla === "trainingpeaks_mmp") {
          return Promise.resolve(opts.mmpError ? { data: null, error: opts.mmpError } : { data: opts.mmp ?? [], error: null }).then(ok, ko);
        }
        if (tabla === "athlete_physiology_history") {
          return Promise.resolve(
            opts.historialError
              ? { data: null, error: opts.historialError }
              : { data: opts.fotos ?? [], error: null },
          ).then(ok, ko);
        }
        return Promise.resolve({ data: filasDe(tabla), error: null }).then(ok, ko);
      },
    };
    return api;
  }
  return { supabase: { from } as unknown as SupabaseClient<Database>, escrituras };
}

/** Una fila viva (intervals.icu) con hora y pulso. */
const viva = (over: Record<string, unknown> = {}) => ({
  id: "i77",
  athlete_id: ATLETA,
  source: "GARMIN_CONNECT",
  start_date_local: "2026-08-20T07:00:00+00:00",
  type: "Run",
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

  it("una sesión de TrainingPeaks nunca se cuenta como «bloqueada» por no tener id de intervals.icu", async () => {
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

  it("fundida con la viva (mismo día, misma familia, ±10 %) el TSS va a la fila VIVA, no a la de TrainingPeaks", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [viva()], tp: [tp({ moving_time_s: 3500 })] });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r.updated).toBe(1);
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].tabla).toBe("intervals_activities");
    expect(escrituras[0].id).toBe("i77");
  });

  it("fundida con intervals.icu el TSS va a la fila de intervals.icu (otra forma de la fila)", async () => {
    const { supabase, escrituras } = clienteFalso({ intervals: [icu()], tp: [tp()] });
    await backfillTssForAthlete(supabase, ATLETA);
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].tabla).toBe("intervals_activities");
    expect(escrituras[0].id).toBe("i5");
  });

  it("el TSS guardado en la fila viva NO depende de TrainingPeaks: lo que TrainingPeaks sabe y la viva no, no entra", async () => {
    // La viva sin pulso, TrainingPeaks con pulso: si TrainingPeaks rellenara el
    // pulso, el TSS saldría y se guardaría en la viva, y sobreviviría a deshacer.
    const { supabase, escrituras } = clienteFalso({
      vivas: [viva({ average_heartrate: null, distance_m: null })],
      tp: [tp({ average_heartrate: 150 })],
    });
    const r = await backfillTssForAthlete(supabase, ATLETA);
    expect(r).toEqual({ updated: 0, skipped: 1, unscored: 1, blocked: 0 });
    // Se escribe el VACÍO y su porqué en la viva, no un TSS con el pulso de TP.
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0]).toMatchObject({
      tabla: "intervals_activities",
      valores: { tss: null, if_factor: null, eco: null, carga_base: null, carga_motivo: "la sesión no trae pulso ni distancia" },
    });
  });

  it("…y es el mismo TSS que sin la fila de TrainingPeaks", async () => {
    const sin = clienteFalso({ vivas: [viva()] });
    await backfillTssForAthlete(sin.supabase, ATLETA);
    const con = clienteFalso({ vivas: [viva()], tp: [tp({ average_heartrate: 120, moving_time_s: 3450 })] });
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

describe("backfillTssForAthlete — la NP de las salidas que solo están en TrainingPeaks (20-oct-2026)", () => {
  // 2 h de bici, 200 W de media; FTP 250.
  const salida = (over: Record<string, unknown> = {}) =>
    tp({ sport_type: "Ride", moving_time_s: 7200, distance_m: 60000, average_watts: 200, average_heartrate: null, ...over });
  const fisio = { ...FISIO, ftp_watts: 250 };

  it("con la NP de su .FIT, el TSS va con la NP y no con la media", async () => {
    const { supabase, escrituras } = clienteFalso({ tp: [salida()], fisio, mmp: [{ actividad_id: ID_TP, np_watts: 225 }] });
    await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    // 2 h × (225/250)² × 100 = 162; con la media serían 2 × 0,64 × 100 = 128.
    expect(escrituras[0].valores.tss).toBeCloseTo(162, 1);
    expect(escrituras[0].valores.if_factor).toBeCloseTo(0.9, 3);
  });

  it("sin NP guardada (fichero de antes de la NP), con la media, como antes", async () => {
    const { supabase, escrituras } = clienteFalso({ tp: [salida()], fisio, mmp: [{ actividad_id: ID_TP, np_watts: null }] });
    await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(escrituras[0].valores.tss).toBeCloseTo(128, 1);
  });

  it("sin la columna (migración sin aplicar): con la media, sin error", async () => {
    const { supabase, escrituras } = clienteFalso({
      tp: [salida()],
      fisio,
      mmpError: { code: "42703", message: "column trainingpeaks_mmp.np_watts does not exist" },
    });
    expect(await backfillTssForAthlete(supabase, ATLETA, { forceAll: true })).toMatchObject({ updated: 1 });
    expect(escrituras[0].valores.tss).toBeCloseTo(128, 1);
  });

  it("si la NP no se puede leer, NO recalcula (la media pisaría el TSS bueno)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, escrituras } = clienteFalso({ tp: [salida()], fisio, mmpError: { code: "57014", message: "timeout" } });
    expect(await backfillTssForAthlete(supabase, ATLETA, { forceAll: true })).toEqual({ updated: 0, skipped: 0, unscored: 0, blocked: 0 });
    expect(escrituras).toHaveLength(0);
  });

  it("una carrera de TrainingPeaks no pregunta por NP (la potencia de carrera no entra en el TSS)", async () => {
    const { supabase, escrituras } = clienteFalso({ tp: [tp()], mmpError: { code: "57014", message: "timeout" } });
    expect(await backfillTssForAthlete(supabase, ATLETA)).toMatchObject({ updated: 1 });
    expect(escrituras).toHaveLength(1);
  });
});

describe("backfillTssForAthlete — `soloFuente: \"trainingpeaks\"` (el importador no toca lo vivo)", () => {
  const OTRO_TP = "tp-2b4e28ba-2fa1-11d2-883f-0016d3cca427";

  it("solo las actividades cuya representante es la de TrainingPeaks: la viva sin TSS NO se escribe", async () => {
    const { supabase, escrituras } = clienteFalso({
      // Una viva sin TSS (la hay en cualquier atleta que aún no ha recalculado).
      vivas: [viva()],
      // Una de TP fundida con esa viva, y otra de TP que va sola otro día.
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

  it("sin la opción, todo como siempre: la viva sí se escribe", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [viva()], tp: [tp({ moving_time_s: 3500 })] });
    await backfillTssForAthlete(supabase, ATLETA);
    expect(escrituras.map((e) => e.tabla)).toEqual(["intervals_activities"]);
  });

  it("deshacer devuelve el TSS exacto: tras borrar las filas de TP, ninguna fila viva cambió", async () => {
    // El TSS que esta opción escribió vive en la fila de TP; las vivas siguen como estaban.
    const { supabase, escrituras } = clienteFalso({ vivas: [viva()], intervals: [icu({ id: "i9", start_date_local: "2026-09-01T07:00:00" })], tp: [tp({ moving_time_s: 3500 })] });
    await backfillTssForAthlete(supabase, ATLETA, { soloFuente: "trainingpeaks" });
    expect(escrituras.filter((e) => e.tabla !== "trainingpeaks_activities")).toEqual([]);
  });

  it("con forceAll y soloFuente recalcula solo las de TP que van solas", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [viva({ tss: 50 })], tp: [tp({ tss: 40, id: OTRO_TP, workout_day: "2026-08-25", start_date_local: "2026-08-25T00:00:00+00:00" })] });
    const r = await backfillTssForAthlete(supabase, ATLETA, { soloFuente: "trainingpeaks", forceAll: true });
    expect(r.updated).toBe(1);
    expect(escrituras.map((e) => e.tabla)).toEqual(["trainingpeaks_activities"]);
  });
});

describe("backfillTssForAthlete — cada actividad con los umbrales de SU día (2026-10-16)", () => {
  // Carrera de 10 km en 40 min (4:00/km): con umbral 3:40 (220 s/km) el IF es
  // 0,917 y con 3:35 (215 s/km), 0,896 — el TSS cambia con el umbral.
  const carrera = (id: number, dia: string) =>
    viva({ id: `i${id}`, start_date_local: `${dia}T07:00:00+00:00`, moving_time_s: 2400, distance_m: 10000, tss: 99 });
  const conRitmo = (ritmo: number) => ({ ...FISIO, threshold_pace_s_per_km: ritmo });
  const foto = (valid_from: string, ritmo: number) => ({ valid_from, ...conRitmo(ritmo) });
  // Semanas 1-2 del bloque y semana 3, tras el test.
  const ACTIVIDADES = [carrera(1, "2026-09-29"), carrera(2, "2026-10-06"), carrera(3, "2026-10-13"), carrera(4, "2026-10-15")];
  const tssDe = (escrituras: Escritura[]) => new Map(escrituras.map((e) => [e.id, e.valores.tss as number]));

  /** El CTL de hoy de lo escrito (la misma carga y la misma EWMA que la ficha). */
  function ctlDe(escrituras: Escritura[]): number {
    const porId = tssDe(escrituras);
    const carga = cargaDiaria(
      ACTIVIDADES.map((a) => ({ start_date_local: a.start_date_local, sport_type: "Run", tss: porId.get(a.id) ?? null, matched_assignment_id: null })),
      [],
    );
    return pmcDesdeElArranque(carga, "2026-10-16").at(-1)!.ctl;
  }

  it("sin historial (tabla sin aplicar) es EXACTAMENTE lo de antes: todo con el umbral de hoy", async () => {
    const sinTabla = clienteFalso({ vivas: ACTIVIDADES, fisio: conRitmo(215), historialError: { code: "PGRST205", message: "no table" } });
    const vacia = clienteFalso({ vivas: ACTIVIDADES, fisio: conRitmo(215), fotos: [] });
    await backfillTssForAthlete(sinTabla.supabase, ATLETA, { forceAll: true });
    await backfillTssForAthlete(vacia.supabase, ATLETA, { forceAll: true });
    expect(vacia.escrituras).toEqual(sinTabla.escrituras);
    // Las cuatro con 3:35.
    expect(sinTabla.escrituras).toHaveLength(4);
    expect(new Set(tssDe(sinTabla.escrituras).values()).size).toBe(1);
  });

  it("la SIEMBRA (una foto de 1900 con lo de hoy) da el mismo TSS y el mismo CTL que hoy", async () => {
    const hoy = clienteFalso({ vivas: ACTIVIDADES, fisio: conRitmo(220), historialError: { code: "42P01", message: "no table" } });
    const sembrado = clienteFalso({ vivas: ACTIVIDADES, fisio: conRitmo(220), fotos: [foto("1900-01-01", 220)] });
    await backfillTssForAthlete(hoy.supabase, ATLETA, { forceAll: true });
    await backfillTssForAthlete(sembrado.supabase, ATLETA, { forceAll: true });
    expect(sembrado.escrituras).toEqual(hoy.escrituras);
    expect(ctlDe(sembrado.escrituras)).toBeGreaterThan(0);
    expect(ctlDe(sembrado.escrituras)).toBe(ctlDe(hoy.escrituras));
  });

  it("de 3:40 a 3:35 el 13-oct: lo de antes, con 3:40; desde el 13, con 3:35", async () => {
    const { supabase, escrituras } = clienteFalso({
      vivas: ACTIVIDADES,
      fisio: conRitmo(215),
      fotos: [foto("1900-01-01", 220), foto("2026-10-13", 215)],
    });
    const r = await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(r.updated).toBe(4);
    const tss = tssDe(escrituras);
    // 40 min a IF 220/240 → 56,0; a IF 215/240 → 53,5.
    expect(tss.get("i1")).toBeCloseTo(56.0, 1);
    expect(tss.get("i2")).toBeCloseTo(56.0, 1);
    expect(tss.get("i3")).toBeCloseTo(53.5, 1);
    expect(tss.get("i4")).toBeCloseTo(53.5, 1);
  });

  it("cambiar el umbral ya no reescribe el pasado: lo de antes del cambio sale igual que antes de cambiarlo", async () => {
    const antes = clienteFalso({ vivas: ACTIVIDADES.slice(0, 2), fisio: conRitmo(220), fotos: [foto("1900-01-01", 220)] });
    const despues = clienteFalso({
      vivas: ACTIVIDADES.slice(0, 2),
      fisio: conRitmo(215),
      fotos: [foto("1900-01-01", 220), foto("2026-10-13", 215)],
    });
    await backfillTssForAthlete(antes.supabase, ATLETA, { forceAll: true });
    await backfillTssForAthlete(despues.supabase, ATLETA, { forceAll: true });
    expect(despues.escrituras).toEqual(antes.escrituras);
  });

  it("una actividad anterior a la primera foto usa la primera (vale hacia atrás)", async () => {
    const { supabase, escrituras } = clienteFalso({
      vivas: [carrera(1, "2026-09-29")],
      fisio: conRitmo(215),
      fotos: [foto("2026-10-01", 220), foto("2026-10-13", 215)],
    });
    await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(tssDe(escrituras).get("i1")).toBeCloseTo(56.0, 1);
  });

  it("si el historial no se puede leer, NO recalcula (el pasado saldría con el umbral de hoy)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, escrituras } = clienteFalso({
      vivas: ACTIVIDADES,
      fisio: conRitmo(215),
      historialError: { code: "57014", message: "statement timeout" },
    });
    const r = await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(r).toEqual({ updated: 0, skipped: 0, unscored: 0, blocked: 0 });
    expect(escrituras).toHaveLength(0);
    expect(error).toHaveBeenCalled();
  });
});

describe("backfillTssForAthlete — la carga NUESTRA entera: streams, ECO, base y motivo (28-oct-2026)", () => {
  /** Una bici de 1 h con FTP 250: streams a 200 W constantes (IF 0,8) o su NP del agregado. */
  const bici = (over: Record<string, unknown> = {}) =>
    viva({ id: "i300", type: "Ride", moving_time_s: 3600, distance_m: 30000, average_heartrate: null, weighted_average_watts: 225, average_watts: 210, ...over });
  const fisio = { ...FISIO, ftp_watts: 250 };
  const streams = (w: number, n = 3600) => ({ bucket_s: 1, sampled_at_s: Array.from({ length: n }, (_, i) => i), watts: Array(n).fill(w) });

  it("con streams, el TSS y el ECO salen de la serie, no del agregado", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [bici()], fisio, detalles: [{ activity_id: "i300", streams: streams(200) }] });
    const r = await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(r.updated).toBe(1);
    // 1 h a IF 0,8 → 64 TSS; 0,8 de la FTP es Z3 en bici (0,78-0,98): 60 min × 3 × 0,5 = 90 ECO.
    expect(escrituras[0].valores).toMatchObject({ tss: 64, if_factor: 0.8, eco: 90, carga_base: "power·streams", carga_motivo: null });
  });

  it("sin streams, la NP del agregado (POTENCIA_SIN_STREAMS)", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [bici()], fisio });
    await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    // 225/250 = 0,9 → 81 TSS; Z3 → 90 ECO.
    expect(escrituras[0].valores).toMatchObject({ tss: 81, if_factor: 0.9, eco: 90, carga_base: "power·agregados" });
  });

  it("la carga de intervals.icu NO entra nunca: sin umbrales, TSS vacío y el motivo", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [bici({ training_load: 99 })], fisio: { ...FISIO, threshold_hr: null } });
    const r = await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(r).toMatchObject({ updated: 0, unscored: 1 });
    expect(escrituras[0].valores).toEqual({ tss: null, if_factor: null, eco: null, carga_base: null, carga_motivo: "falta FTP" });
  });

  it("la fuerza no suma: TSS y ECO vacíos con su motivo, aunque traiga pulso", async () => {
    const { supabase, escrituras } = clienteFalso({ vivas: [viva({ id: "i301", type: "WeightTraining", distance_m: null })] });
    await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(escrituras[0].valores).toMatchObject({ tss: null, eco: null, carga_motivo: "la fuerza no suma TSS" });
  });

  it("sin las columnas de la carga (migración sin aplicar), guarda TSS e IF como antes", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { supabase, escrituras } = clienteFalso({ vivas: [bici()], fisio, sinColumnasDeCarga: true });
    const r = await backfillTssForAthlete(supabase, ATLETA, { forceAll: true });
    expect(r.updated).toBe(1);
    expect(escrituras[0].valores).toEqual({ tss: 81, if_factor: 0.9 });
  });

  it("si los streams no se pueden leer, NO recalcula (el agregado pisaría el de la serie)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, escrituras } = clienteFalso({ vivas: [bici()], fisio, detallesError: { code: "57014", message: "timeout" } });
    expect(await backfillTssForAthlete(supabase, ATLETA, { forceAll: true })).toEqual({ updated: 0, skipped: 0, unscored: 0, blocked: 0 });
    expect(escrituras).toHaveLength(0);
  });
});
