import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const leerActividades = vi.fn();
vi.mock("@/lib/actividades/leer", async (original) => ({
  ...(await original<typeof import("@/lib/actividades/leer")>()),
  leerActividades: (...a: unknown[]) => leerActividades(...a),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { fetchAthletePicos } from "./coach-queries";

const supabase = {} as SupabaseClient;

/** Una salida solo de TrainingPeaks (sin streams). */
function deTp(tpId: string, dia: string) {
  return { id: tpId, trainingpeaks_id: tpId, start_date_local: `${dia}T00:00:00+00:00`, sport_type: "Ride", detalle: { streams: null } };
}

function salida(id: string, dia: string, w: number) {
  return {
    id,
    start_date_local: `${dia}T08:00:00+00:00`,
    sport_type: "Ride",
    detalle: { streams: { bucket_s: 1, sampled_at_s: [], watts: Array.from({ length: 1200 }, () => w) } },
  };
}

const R = (desde: string | null, hasta = "2026-10-15") => ({ desde, hasta });
const modelo = R("2026-07-18");

function carrera(id: string, dia: string, v: number, s = 1500) {
  return {
    id,
    start_date_local: `${dia}T08:00:00+00:00`,
    sport_type: "Run",
    detalle: { streams: { bucket_s: 1, sampled_at_s: [], velocity_smooth: Array.from({ length: s }, () => v) } },
  };
}

describe("fetchAthletePicos — los picos de un periodo y del comparado", () => {
  beforeEach(() => leerActividades.mockReset());

  it("UNA lectura cubre los tres rangos, y separa las curvas", async () => {
    leerActividades.mockResolvedValue({
      ok: true,
      actividades: [salida("ahora", "2026-09-20", 250), salida("antes", "2026-06-01", 230), carrera("c1", "2026-09-01", 4)],
    });
    const r = await fetchAthletePicos(supabase, "a1", { principal: R("2026-07-18"), comparado: R("2026-04-19", "2026-07-17"), modelo });
    expect(leerActividades).toHaveBeenCalledTimes(1);
    expect(leerActividades.mock.calls[0][1]).toMatchObject({
      athleteIds: ["a1"],
      desde: "2026-04-19",
      hasta: "2026-10-15",
      detalle: ["streams", "best_efforts"],
    });
    if (!r.ok) throw new Error("debía leer");
    expect(r.potencia.principal.puntos.find((p) => p.duration_s === 1200)?.max_watts).toBe(250);
    expect(r.potencia.comparado?.puntos.find((p) => p.duration_s === 1200)?.max_watts).toBe(230);
    // La curva de picos llega a 3 h; la del modelo, a 1 h.
    expect(r.potencia.principal.puntos.at(-1)?.duration_s).toBe(10800);
    expect(r.modelo.puntos.at(-1)?.duration_s).toBe(3600);
    expect(r.ritmo.principal.puntos.find((p) => p.distancia_m === 5000)?.segundos).toBe(1250);
    expect(r.ritmo.comparado?.conRitmo).toBe(0);
  });

  it("el histórico lee sin primer día", async () => {
    leerActividades.mockResolvedValue({ ok: true, actividades: [] });
    const r = await fetchAthletePicos(supabase, "a1", { principal: R(null), comparado: null, modelo });
    expect(leerActividades.mock.calls[0][1].desde).toBeUndefined();
    expect(r).toMatchObject({ ok: true, potencia: { comparado: null, principal: { salidas: 0 } }, ritmo: { comparado: null } });
  });

  it("un fallo de lectura es un error, NO unas curvas vacías", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    leerActividades.mockResolvedValue({ ok: false, error: "statement timeout" });
    expect(await fetchAthletePicos(supabase, "a1", { principal: R(null), comparado: null, modelo })).toEqual({ ok: false, error: "statement timeout" });
  });
});

describe("fetchAthletePicos — con lo guardado de los ficheros de TrainingPeaks", () => {
  beforeEach(() => leerActividades.mockReset());
  const rangos = { principal: R("2026-07-18"), comparado: null, modelo };
  const tpCarrera = (id: string, dia: string) => ({ ...deTp(id, dia), sport_type: "Run" });

  it("pregunta SOLO por las sesiones de TrainingPeaks sin otra fuente; su MMP y su ritmo entran", async () => {
    leerActividades.mockResolvedValue({ ok: true, actividades: [salida("123", "2026-09-20", 250), deTp("tp-a", "2026-09-21"), tpCarrera("tp-c", "2026-09-22")] });
    const bd = new BdFalsa({
      trainingpeaks_mmp: [
        { actividad_id: "tp-a", importacion_id: "i", mmp: { "5": 800, "1200": 260 } },
        { actividad_id: "tp-c", importacion_id: "i", mmp: null, ritmo: { "400": 75, "5000": 1180 } },
      ],
    });
    const r = await fetchAthletePicos(bd.cliente() as unknown as SupabaseClient, "a1", rangos);
    if (!r.ok) throw new Error("debía leer");
    expect(bd.hechas("select", "trainingpeaks_mmp")[0].filtros).toEqual([["in", "actividad_id", ["tp-a", "tp-c"]]]);
    expect(r.potencia.principal).toMatchObject({ salidas: 2, conPotencia: 2 });
    expect(r.potencia.principal.puntos.find((p) => p.duration_s === 1200)).toMatchObject({ max_watts: 260, achieved_in_activity_id: "tp-a" });
    expect(r.ritmo.principal.puntos.find((p) => p.distancia_m === 5000)).toMatchObject({ segundos: 1180, actividad_id: "tp-c" });
  });

  it("sin sesiones de TrainingPeaks no toca la tabla", async () => {
    leerActividades.mockResolvedValue({ ok: true, actividades: [salida("123", "2026-09-20", 250)] });
    const bd = new BdFalsa();
    const r = await fetchAthletePicos(bd.cliente() as unknown as SupabaseClient, "a1", rangos);
    expect(bd.hechas("select", "trainingpeaks_mmp")).toHaveLength(0);
    expect(r).toMatchObject({ ok: true, potencia: { principal: { salidas: 1, conPotencia: 1 } } });
  });

  it("sin la migración (no existe la tabla): nada guardado, las curvas de los streams", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    leerActividades.mockResolvedValue({ ok: true, actividades: [salida("123", "2026-09-20", 250), deTp("tp-a", "2026-09-21")] });
    const bd = new BdFalsa();
    bd.ausentes.add("trainingpeaks_mmp");
    const r = await fetchAthletePicos(bd.cliente() as unknown as SupabaseClient, "a1", rangos);
    expect(r).toMatchObject({ ok: true, potencia: { principal: { salidas: 2, conPotencia: 1 } } });
  });

  it("cualquier OTRO fallo al leerla es un error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    leerActividades.mockResolvedValue({ ok: true, actividades: [deTp("tp-a", "2026-09-21")] });
    const bd = new BdFalsa();
    bd.fallar("trainingpeaks_mmp", "select", { code: "57014", message: "statement timeout" });
    expect(await fetchAthletePicos(bd.cliente() as unknown as SupabaseClient, "a1", rangos)).toEqual({ ok: false, error: "statement timeout" });
  });
});
