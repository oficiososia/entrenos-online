import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const leerActividades = vi.fn();
vi.mock("@/lib/actividades/leer", async (original) => ({
  ...(await original<typeof import("@/lib/actividades/leer")>()),
  leerActividades: (...a: unknown[]) => leerActividades(...a),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { fetchAthleteMmp } from "./coach-queries";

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

describe("fetchAthleteMmp — la curva de un periodo", () => {
  beforeEach(() => leerActividades.mockReset());

  it("UNA lectura cubre el periodo y su anterior, y separa las dos curvas", async () => {
    leerActividades.mockResolvedValue({
      ok: true,
      actividades: [salida("ahora", "2026-09-20", 250), salida("antes", "2026-06-01", 230)],
    });
    const r = await fetchAthleteMmp(supabase, "a1", {
      desde: "2026-07-18",
      hasta: "2026-10-15",
      anterior: { desde: "2026-04-19", hasta: "2026-07-17" },
    });
    expect(leerActividades).toHaveBeenCalledTimes(1);
    expect(leerActividades.mock.calls[0][1]).toMatchObject({
      athleteIds: ["a1"],
      desde: "2026-04-19",
      hasta: "2026-10-15",
      detalle: ["streams"],
    });
    if (!r.ok) throw new Error("debía leer");
    expect(r.actual.puntos.find((p) => p.duration_s === 1200)?.max_watts).toBe(250);
    expect(r.anterior?.puntos.find((p) => p.duration_s === 1200)?.max_watts).toBe(230);
  });

  it("«todo» lee sin primer día y no tiene anterior", async () => {
    leerActividades.mockResolvedValue({ ok: true, actividades: [] });
    const r = await fetchAthleteMmp(supabase, "a1", { desde: null, hasta: "2026-10-15", anterior: null });
    expect(leerActividades.mock.calls[0][1].desde).toBeUndefined();
    expect(r).toMatchObject({ ok: true, anterior: null, actual: { salidas: 0, conPotencia: 0 } });
  });

  it("un fallo de lectura es un error, NO una curva vacía", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    leerActividades.mockResolvedValue({ ok: false, error: "statement timeout" });
    const r = await fetchAthleteMmp(supabase, "a1", { desde: "2026-07-18", hasta: "2026-10-15", anterior: null });
    expect(r).toEqual({ ok: false, error: "statement timeout" });
  });
});

describe("fetchAthleteMmp — con la potencia de los ficheros de TrainingPeaks", () => {
  beforeEach(() => leerActividades.mockReset());
  const rango = { desde: "2026-07-18", hasta: "2026-10-15", anterior: null };

  it("pregunta SOLO por las salidas de TrainingPeaks sin streams, y su MMP entra en la curva", async () => {
    leerActividades.mockResolvedValue({ ok: true, actividades: [salida("123", "2026-09-20", 250), deTp("tp-a", "2026-09-21")] });
    const bd = new BdFalsa({ trainingpeaks_mmp: [{ actividad_id: "tp-a", importacion_id: "i", mmp: { "5": 800, "1200": 260 } }] });
    const r = await fetchAthleteMmp(bd.cliente() as unknown as SupabaseClient, "a1", rango);
    if (!r.ok) throw new Error("debía leer");
    expect(bd.hechas("select", "trainingpeaks_mmp")[0].filtros).toEqual([["in", "actividad_id", ["tp-a"]]]);
    expect(r.actual).toMatchObject({ salidas: 2, conPotencia: 2 });
    expect(r.actual.puntos.find((p) => p.duration_s === 1200)).toMatchObject({ max_watts: 260, achieved_in_activity_id: "tp-a" });
  });

  it("sin salidas de TrainingPeaks no toca la tabla (la curva de siempre)", async () => {
    leerActividades.mockResolvedValue({ ok: true, actividades: [salida("123", "2026-09-20", 250)] });
    const bd = new BdFalsa();
    const r = await fetchAthleteMmp(bd.cliente() as unknown as SupabaseClient, "a1", rango);
    expect(bd.hechas("select", "trainingpeaks_mmp")).toHaveLength(0);
    expect(r).toMatchObject({ ok: true, actual: { salidas: 1, conPotencia: 1 } });
  });

  it("sin la migración (no existe la tabla): no hay ninguna guardada, la curva de siempre", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    leerActividades.mockResolvedValue({ ok: true, actividades: [salida("123", "2026-09-20", 250), deTp("tp-a", "2026-09-21")] });
    const bd = new BdFalsa();
    bd.ausentes.add("trainingpeaks_mmp");
    const r = await fetchAthleteMmp(bd.cliente() as unknown as SupabaseClient, "a1", rango);
    expect(r).toMatchObject({ ok: true, actual: { salidas: 2, conPotencia: 1 } });
  });

  it("cualquier OTRO fallo al leerla es un error, no una curva sin esa potencia", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    leerActividades.mockResolvedValue({ ok: true, actividades: [deTp("tp-a", "2026-09-21")] });
    const bd = new BdFalsa();
    bd.fallar("trainingpeaks_mmp", "select", { code: "57014", message: "statement timeout" });
    expect(await fetchAthleteMmp(bd.cliente() as unknown as SupabaseClient, "a1", rango)).toEqual({ ok: false, error: "statement timeout" });
  });
});
