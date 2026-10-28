import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { leerActividades } from "@/lib/actividades/leer";
import { BdFalsa, type Fila } from "@/lib/importacion-tp/bd-falsa";
import { cargaDiaria } from "@/lib/actividades/metrics";
import {
  esDeStrava,
  fraseDeLaTraida,
  traerActividadesDelAtleta,
  ventanaDeDias,
} from "./traer-actividades";

/**
 * La traída de intervals.icu del botón «Traer actividades» (con la sesión del
 * entrenador), de punta a punta sobre una base falsa: lo traído se guarda, lo
 * que a intervals.icu le llegó DE Strava no, y después la lectura única
 * (`leerActividades`) y la carga (`cargaDiaria`) lo cuentan UNA vez — también
 * frente a lo importado de TrainingPeaks. Ids INVENTADOS.
 */

const ATLETA = "atleta-1";
const ICU = "i000001";
const HOY = new Date("2026-10-24T12:00:00Z");
const CLAVE = { kind: "coach-key" as const, apiKey: "clave-de-prueba" };

/** `tss_tp` es el número de TrainingPeaks; `tss` (el nuestro) solo lo tiene la que va sola. */
const tp = (n: number, dia: string, sport: string, s: number, tssTp: number | null): Fila => ({
  id: `tp-00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  athlete_id: ATLETA,
  importacion_id: "imp-1",
  workout_day: dia,
  start_date_local: `${dia}T00:00:00+00:00`,
  sport_type: sport,
  moving_time_s: s,
  tss: null,
  tss_tp: tssTp,
});

/** Una actividad como la da su API (lo justo; el resto lo omite como ella). */
const icu = (id: string, inicio: string, type: string, s: number, extra: Record<string, unknown> = {}) => ({
  id,
  start_date_local: inicio,
  start_date: `${inicio}Z`,
  type,
  name: "De icu",
  source: "GARMIN_CONNECT",
  external_id: `garmin-${id}`,
  moving_time: s,
  elapsed_time: s + 60,
  icu_training_load: 70,
  icu_intensity: 80,
  ...extra,
});

/** Su API falsa: la lista de actividades, y streams/intervalos vacíos para el detalle. */
function api(lista: unknown[], status = 200): { fetch: typeof fetch; pedidas: string[] } {
  const pedidas: string[] = [];
  const f = (async (url: string | URL) => {
    const u = String(url);
    pedidas.push(u);
    const cuerpo = /\/activity\/[^/]+\/streams/.test(u)
      ? []
      : /\/activity\/[^/]+\/intervals/.test(u)
        ? { icu_intervals: [] }
        : lista;
    return new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetch: f, pedidas };
}

const sinRecalculo = async () => ({ updated: 0 });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("las piezas puras", () => {
  it("la ventana: 90 días por defecto, acotada a [1, 400]", () => {
    expect(ventanaDeDias(HOY)).toEqual({ oldest: "2026-07-26", newest: "2026-10-24" });
    expect(ventanaDeDias(HOY, 0).oldest).toBe("2026-10-23");
    expect(ventanaDeDias(HOY, 9999).oldest).toBe(ventanaDeDias(HOY, 400).oldest);
  });

  it("esDeStrava: por su `source`, sin depender de mayúsculas", () => {
    const de = (source: string | null) => ({ fila: { source } }) as Parameters<typeof esDeStrava>[0];
    expect(esDeStrava(de("STRAVA"))).toBe(true);
    expect(esDeStrava(de("strava"))).toBe(true);
    expect(esDeStrava(de("GARMIN_CONNECT"))).toBe(false);
    expect(esDeStrava(de(null))).toBe(false);
  });

  it("la frase cuenta lo traído y lo que no se guarda por venir de Strava", () => {
    const base = { ok: true as const, ventana: ventanaDeDias(HOY), tssRecalculado: 0, conDetalle: 0 };
    expect(fraseDeLaTraida({ ...base, recibidas: 0, deStrava: 0, guardadas: 0 })).toMatch(/no tiene actividades/);
    expect(fraseDeLaTraida({ ...base, recibidas: 4, deStrava: 1, guardadas: 3 })).toBe(
      "3 actividades traídas · 1 le llegaron de Strava y no se guardan. Ya cuentan en su carga.",
    );
    expect(fraseDeLaTraida({ ok: false, reason: "forbidden", message: "No te ha aceptado." })).toBe("No te ha aceptado.");
  });
});

describe("traer → guardar → contar UNA vez", () => {
  function escenario() {
    return new BdFalsa({
      intervals_activities: [],
      intervals_activity_details: [],
      // La carrera del martes, importada de TrainingPeaks.
      trainingpeaks_activities: [tp(1, "2026-10-14", "Run", 3000, 45)],
    });
  }

  const LISTA = [
    // 1. Una salida del sábado, por Garmin.
    icu("i1", "2026-10-18T09:01:00", "Ride", 7150, { icu_training_load: 100 }),
    // 2. Un nado.
    icu("i2", "2026-10-20T07:00:00", "Swim", 3600, { icu_training_load: 55 }),
    // 3. La carrera del martes por Garmin: la de TrainingPeaks se funde con ella.
    icu("i3", "2026-10-14T18:30:00", "Run", 3060, { icu_training_load: 48 }),
    // 4. Algo que a intervals.icu le llegó DE Strava: no se guarda.
    icu("i4", "2026-10-21T08:00:00", "Run", 1800, { source: "STRAVA", external_id: "15500000009" }),
  ];

  it("guarda lo propio y descarta lo que vino de Strava", async () => {
    const bd = escenario();
    const r = await traerActividadesDelAtleta(
      { supabase: bd.cliente(), fetchImpl: api(LISTA).fetch, recalcularTss: sinRecalculo, hoy: HOY },
      { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE },
    );
    expect(r).toMatchObject({ ok: true, recibidas: 4, deStrava: 1, guardadas: 3 });
    const guardadas = bd.filas("intervals_activities");
    expect(guardadas.map((f) => f.id).sort()).toEqual(["i1", "i2", "i3"]);
    expect(guardadas.find((f) => f.id === "i2")?.training_load).toBe(55);
    expect(guardadas.every((f) => !("strava_id" in f) && !("matched_strava_id" in f))).toBe(true);
  });

  it("pide el detalle (streams y vueltas) de las que no lo tienen", async () => {
    const bd = escenario();
    const falsa = api(LISTA);
    const r = await traerActividadesDelAtleta(
      { supabase: bd.cliente(), fetchImpl: falsa.fetch, recalcularTss: sinRecalculo, hoy: HOY },
      { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE },
    );
    expect(r.ok).toBe(true);
    for (const id of ["i1", "i2", "i3"]) {
      expect(falsa.pedidas.some((u) => u.includes(`/activity/${id}/streams`))).toBe(true);
    }
    expect(falsa.pedidas.some((u) => u.includes("/activity/i4/"))).toBe(false);
  });

  it("la lectura única las funde: 3 sesiones (no 4) y la carga suma cada una una vez", async () => {
    const bd = escenario();
    await traerActividadesDelAtleta(
      { supabase: bd.cliente(), fetchImpl: api(LISTA).fetch, recalcularTss: sinRecalculo, hoy: HOY },
      { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE },
    );

    const lectura = await leerActividades(bd.cliente(), { athleteIds: [ATLETA], desde: "2026-10-01" });
    expect(lectura.ok).toBe(true);
    if (!lectura.ok) return;
    const acts = lectura.actividades;
    expect(acts).toHaveLength(3);

    const nado = acts.find((a) => a.start_date_local.startsWith("2026-10-20"))!;
    expect(nado.fuentes).toEqual(["intervals"]);
    // Sin recalcular, sin TSS: la carga de intervals.icu (55) no entra (28-oct-2026).
    expect(nado.tss).toBeNull();
    expect(nado.tss_procedencia).toBeNull();

    const carrera = acts.find((a) => a.start_date_local.startsWith("2026-10-14"))!;
    expect(carrera.fuentes).toEqual(["intervals", "trainingpeaks"]);

    const carga = cargaDiaria(acts, []);
    const total = [...carga.values()].reduce((s, d) => s + Object.values(d).reduce((x, y) => x + (y ?? 0), 0), 0);
    // Sin recalcular nada cuenta: ni la carga de intervals.icu (100, 55, 48) ni,
    // con fuente viva, el TSS de la fila de TrainingPeaks. La carrera, UNA vez.
    expect(total).toBe(0);
  });

  it("volver a traer la misma ventana ACTUALIZA, no duplica", async () => {
    const bd = escenario();
    const deps = { supabase: bd.cliente(), fetchImpl: api(LISTA).fetch, recalcularTss: sinRecalculo, hoy: HOY };
    const input = { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE };
    await traerActividadesDelAtleta(deps, input);
    const r2 = await traerActividadesDelAtleta(deps, input);
    expect(r2).toMatchObject({ ok: true, guardadas: 3 });
    expect(bd.filas("intervals_activities")).toHaveLength(3);
  });

  it("recalcula el TSS de la ventana cuando hay algo guardado", async () => {
    const bd = escenario();
    const recalcular = vi.fn(async () => ({ updated: 3 }));
    const r = await traerActividadesDelAtleta(
      { supabase: bd.cliente(), fetchImpl: api(LISTA).fetch, recalcularTss: recalcular, hoy: HOY },
      { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE },
    );
    expect(recalcular).toHaveBeenCalledWith("2026-07-26");
    expect(r).toMatchObject({ ok: true, tssRecalculado: 3 });
  });
});

describe("los fallos", () => {
  it("si no se puede guardar, lo dice y no recalcula", async () => {
    const bd = new BdFalsa({ intervals_activities: [] });
    bd.fallar("intervals_activities", "upsert", { message: "caída" });
    const recalcular = vi.fn(async () => ({ updated: 0 }));
    const r = await traerActividadesDelAtleta(
      { supabase: bd.cliente(), fetchImpl: api([icu("i1", "2026-10-18T09:00:00", "Ride", 3600)]).fetch, recalcularTss: recalcular, hoy: HOY },
      { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE },
    );
    expect(r.ok).toBe(false);
    expect(recalcular).not.toHaveBeenCalled();
  });

  it("un 403 de su API llega como frase accionable, sin tocar la base", async () => {
    const bd = new BdFalsa({ intervals_activities: [] });
    const r = await traerActividadesDelAtleta(
      { supabase: bd.cliente(), fetchImpl: api([], 403).fetch, recalcularTss: sinRecalculo, hoy: HOY },
      { athleteId: ATLETA, icuAthleteId: ICU, credential: CLAVE },
    );
    expect(r).toMatchObject({ ok: false, reason: "forbidden" });
    expect(bd.hechas("upsert", "intervals_activities")).toHaveLength(0);
  });
});
