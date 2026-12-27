/**
 * El borde del cron: sin `Authorization: Bearer <CRON_SECRET>` no hace nada, y
 * con él delega en `pasadaDelCron` con el secreto de la base y la clave del
 * entrenador. La pasada en sí se prueba en lib/intervals/traida-automatica.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pasada = vi.fn();
vi.mock("@/lib/intervals/traida-automatica", async (orig) => ({
  ...(await orig<typeof import("@/lib/intervals/traida-automatica")>()),
  pasadaDelCron: (...a: unknown[]) => pasada(...a),
}));
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: vi.fn() }) }));

import { GET } from "./route";

const ENV = { CRON_SECRET: "cron-xyz", ICU_TRAIDA_DB_SECRET: "bd-xyz", INTERVALS_ICU_API_KEY: "clave-xyz" };

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  pasada.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const BIEN = { athleteId: "a1", ok: true, resultado: "importadas", nuevas: 3, ids: ["i1"], guardadas: 5 };
const SIN = { athleteId: "a2", ok: false, resultado: "sin_permiso", motivo: "sin_permiso" };

const pedir = (auth?: string) =>
  GET(new Request("https://x/api/cron/intervals", { headers: auth ? { authorization: auth } : {} }));

describe("GET /api/cron/intervals", () => {
  it("sin el secreto del cron, 401 y no trae nada", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer otro")).status).toBe(401);
    expect(pasada).not.toHaveBeenCalled();
  });

  it("con el secreto, delega con el secreto de la base y la clave del entrenador", async () => {
    pasada.mockResolvedValue({ ok: true, emparejados: 0, atletas: [BIEN, SIN] });
    const r = await pedir("Bearer cron-xyz");
    expect(pasada.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz", credential: { kind: "coach-key", apiKey: "clave-xyz" } });
    // A cada atleta con SU permiso (la clave, solo para emparejar y de respaldo sin la migración).
    expect(typeof pasada.mock.calls[0][0].permisoDe).toBe("function");
    // Con alguno sí y alguno no: contesta, pero no dice que fue bien.
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      ok: false,
      estado: "con_problemas",
      atletas: 2,
      nuevas: 3,
      porResultado: { importadas: 1, sin_permiso: 1 },
      emparejados: 0,
      detalle: [
        { athleteId: "a1", resultado: "importadas", nuevas: 3 },
        { athleteId: "a2", resultado: "sin_permiso", nuevas: 0 },
      ],
    });
  });

  it("si nadie ha dado su permiso, 500 y lo dice en el registro (antes acababa como bien)", async () => {
    pasada.mockResolvedValue({ ok: true, emparejados: 0, atletas: [SIN, { ...SIN, athleteId: "a3" }] });
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(500);
    expect(await r.json()).toMatchObject({ ok: false, estado: "fallida", porResultado: { sin_permiso: 2 } });
    expect(console.error).toHaveBeenCalledWith("[cron.intervals] fallida · 2 atletas · 0 actividades nuevas · sin_permiso: 2");
  });

  it("todos bien, o nadie a quien traer: 200 y ok", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    pasada.mockResolvedValue({ ok: true, emparejados: 0, atletas: [BIEN] });
    expect(await (await pedir("Bearer cron-xyz")).json()).toMatchObject({ ok: true, estado: "bien" });
    pasada.mockResolvedValue({ ok: true, emparejados: 0, atletas: [] });
    expect((await pedir("Bearer cron-xyz")).status).toBe(200);
  });

  it("si otra pasada sigue en marcha, 200 sin hacer nada (no es un fallo)", async () => {
    pasada.mockResolvedValue({ ok: false, motivo: "ocupado", mensaje: "Otra pasada sigue en marcha." });
    expect((await pedir("Bearer cron-xyz")).status).toBe(200);
  });

  it("sin configurar, 500 sin nombrar variables ni valores", async () => {
    vi.stubEnv("ICU_TRAIDA_DB_SECRET", "");
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(500);
    const texto = await r.text();
    expect(texto).not.toMatch(/ICU_TRAIDA|INTERVALS_ICU|xyz/);
  });
});
