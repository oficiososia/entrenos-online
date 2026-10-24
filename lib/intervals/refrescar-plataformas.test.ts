import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { refrescarPlataformas } from "./refrescar-plataformas";
type Deps = NonNullable<Parameters<typeof refrescarPlataformas>[2]>;

/**
 * El refresco de plataformas que pide el atleta: lee con SU sesión, guarda la
 * foto y contesta si el entreno le llega al reloj; cada fallo de intervals.icu,
 * traducido a lo que ve el atleta.
 */

const BASE = {} as SupabaseClient;

function deps(over: Partial<Deps> = {}): Required<Deps> {
  return {
    estadoDelEnlace: vi.fn(async () => ({ icuAthleteId: "i1", readError: false })) as unknown as Required<Deps>["estadoDelEnlace"],
    credencial: vi.fn(async () => ({ credential: { kind: "coach-key", apiKey: "k" }, source: "coach-key" })) as unknown as Required<Deps>["credencial"],
    leerConexiones: vi.fn(async () => ({
      ok: true,
      data: { icuAthleteId: "i1", flags: { garmin_health: true, garmin_training: false }, estado: {}, checkedAt: "2026-10-24T10:00:00.000Z" },
    })) as unknown as Required<Deps>["leerConexiones"],
    guardar: vi.fn(async () => ({ ok: true })) as unknown as Required<Deps>["guardar"],
    ...over,
  } as Required<Deps>;
}

describe("refrescarPlataformas", () => {
  it("Garmin solo para actividades: lo guarda con SU sesión y dice que falta la casilla", async () => {
    const d = deps();
    const r = await refrescarPlataformas(BASE, "a1", d);
    expect(r).toEqual({ ok: true, reloj: "garmin-sin-entrenos", checkedAt: "2026-10-24T10:00:00.000Z" });
    expect(d.guardar).toHaveBeenCalledWith("a1", { garmin_health: true, garmin_training: false }, BASE);
    expect(d.estadoDelEnlace).toHaveBeenCalledWith("a1", BASE);
  });

  it("sin id de intervals.icu o sin credencial: sin-icu, sin gastar cuota", async () => {
    const d = deps({ estadoDelEnlace: vi.fn(async () => ({ icuAthleteId: null, readError: false })) as unknown as Required<Deps>["estadoDelEnlace"] });
    expect(await refrescarPlataformas(BASE, "a1", d)).toEqual({ ok: false, resultado: "sin-icu" });
    expect(d.leerConexiones).not.toHaveBeenCalled();
    const d2 = deps({ credencial: vi.fn(async () => ({ credential: null, source: "none" })) as unknown as Required<Deps>["credencial"] });
    expect(await refrescarPlataformas(BASE, "a1", d2)).toEqual({ ok: false, resultado: "sin-icu" });
  });

  it("403 con la clave del entrenador: no le ha aceptado todavía", async () => {
    const d = deps({
      leerConexiones: vi.fn(async () => ({ ok: false, reason: "forbidden", status: 403, message: "" })) as unknown as Required<Deps>["leerConexiones"],
    });
    expect(await refrescarPlataformas(BASE, "a1", d)).toEqual({ ok: false, resultado: "no-aceptado" });
    expect(d.guardar).not.toHaveBeenCalled();
  });

  it("429: limitado, con la espera", async () => {
    const d = deps({
      leerConexiones: vi.fn(async () => ({ ok: false, reason: "rate-limited", status: 429, message: "", retryAfterSeconds: 90 })) as unknown as Required<Deps>["leerConexiones"],
    });
    expect(await refrescarPlataformas(BASE, "a1", d)).toEqual({ ok: false, resultado: "limitado", reintentarEnS: 90 });
  });

  it("un fallo leyendo la ficha es error, nunca «sin-icu»", async () => {
    const d = deps({ estadoDelEnlace: vi.fn(async () => ({ icuAthleteId: null, readError: true })) as unknown as Required<Deps>["estadoDelEnlace"] });
    expect(await refrescarPlataformas(BASE, "a1", d)).toEqual({ ok: false, resultado: "error" });
  });

  it("si no se puede guardar, contesta igual (la lectura es verdad)", async () => {
    const d = deps({ guardar: vi.fn(async () => ({ ok: false })) as unknown as Required<Deps>["guardar"] });
    const r = await refrescarPlataformas(BASE, "a1", d);
    expect(r.ok && r.reloj).toBe("garmin-sin-entrenos");
  });
});
