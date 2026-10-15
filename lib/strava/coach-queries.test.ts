import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const leerActividades = vi.fn();
vi.mock("@/lib/actividades/leer", () => ({ leerActividades: (...a: unknown[]) => leerActividades(...a) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { fetchAthleteMmp } from "./coach-queries";

const supabase = {} as SupabaseClient;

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
