/**
 * El cron del reloj de punta a punta con dobles: el cliente sin sesión (sus
 * RPC) y el cliente de intervals.icu, que NUNCA se llama de verdad. La
 * orquestación es la real (`pasadaDelReloj`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const publicar = vi.fn();
vi.mock("@/lib/publish/icu-client", () => ({ publishWeekToIcu: (...a: unknown[]) => publicar(...a) }));
const rpc = vi.fn();
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc }) }));
vi.mock("@/lib/periodization/utils", async (orig) => ({
  ...(await orig<typeof import("@/lib/periodization/utils")>()),
  todayIso: () => "2026-12-21",
}));

import { GET } from "./route";

const ENV = { CRON_SECRET: "cron-xyz", RELOJ_CRON_DB_SECRET: "bd-xyz", INTERVALS_ICU_API_KEY: "clave-xyz" };

const fila = (plan: string, id: string, fecha: string) => ({
  periodization_id: plan,
  athlete_id: `a-${plan}`,
  icu_athlete_id: `i-${plan}`,
  external_id: id,
  fecha,
  evento: { category: "WORKOUT", external_id: id, start_date_local: `${fecha}T00:00:00`, type: "Run", name: "Rodaje" },
  preparado_en: "2026-12-20T10:00:00+00:00",
});

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  publicar.mockReset();
  rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const pedir = (auth?: string) => GET(new Request("https://x/api/cron/reloj", { headers: auth ? { authorization: auth } : {} }));

describe("GET /api/cron/reloj", () => {
  it("sin el secreto del cron, 401 y no toca nada", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer otro")).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(publicar).not.toHaveBeenCalled();
  });

  it("sin configurar, 500", async () => {
    vi.stubEnv("RELOJ_CRON_DB_SECRET", "");
    expect((await pedir("Bearer cron-xyz")).status).toBe(500);
  });

  it("manda lo preparado plan a plan con el TOKEN de cada atleta y lo apunta", async () => {
    rpc.mockImplementation(async (fn: string, args: { p_athlete_id?: string }) =>
      fn === "reloj_cron_por_enviar"
        ? { data: [fila("p1", "eo-a", "2026-12-21"), fila("p1", "eo-b", "2026-12-23"), fila("p2", "eo-c", "2026-12-22"), fila("p2", "eo-viejo", "2026-12-20")], error: null }
        : fn === "reloj_cron_token"
          ? { data: `tok-${args.p_athlete_id}`, error: null }
          : { data: 1, error: null },
    );
    publicar.mockResolvedValue({ ok: true, published: 1 });
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, planes: 2, enviadas: 3, fallidos: 0 });
    expect(rpc).toHaveBeenCalledWith("reloj_cron_por_enviar", { p_secret: "bd-xyz", p_hoy: "2026-12-21", p_limite: 300 });
    expect(rpc).toHaveBeenCalledWith("reloj_cron_token", { p_secret: "bd-xyz", p_athlete_id: "a-p1" });
    expect(publicar.mock.calls[0]![0]).toMatchObject({ athleteId: "i-p1", credential: { kind: "athlete-token", accessToken: "tok-a-p1" } });
    expect(publicar.mock.calls[1]![0]).toMatchObject({ credential: { kind: "athlete-token", accessToken: "tok-a-p2" } });
    expect(publicar.mock.calls[0]![0].events.map((e: { external_id: string }) => e.external_id)).toEqual(["eo-a", "eo-b"]);
    // Lo de ayer no sale nunca.
    expect(publicar.mock.calls[1]![0].events.map((e: { external_id: string }) => e.external_id)).toEqual(["eo-c"]);
    expect(rpc).toHaveBeenCalledWith("reloj_cron_enviados", {
      p_secret: "bd-xyz",
      p_periodization_id: "p1",
      p_external_ids: ["eo-a", "eo-b"],
      p_preparado_hasta: "2026-12-20T10:00:00+00:00",
    });
  });

  it("un atleta sin token no se manda (ni con la clave del entrenador) y cuenta como fallido", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "reloj_cron_por_enviar" ? { data: [fila("p1", "eo-a", "2026-12-21")], error: null } : { data: null, error: null },
    );
    const r = await pedir("Bearer cron-xyz");
    expect(await r.json()).toMatchObject({ ok: true, planes: 1, enviadas: 0, fallidos: 1 });
    expect(publicar).not.toHaveBeenCalled();
  });

  it("sin la migración del token, sigue con la clave del entrenador como hasta ahora", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockImplementation(async (fn: string) =>
      fn === "reloj_cron_por_enviar"
        ? { data: [fila("p1", "eo-a", "2026-12-21")], error: null }
        : fn === "reloj_cron_token"
          ? { data: null, error: { code: "PGRST202", message: "Could not find the function public.reloj_cron_token" } }
          : { data: 1, error: null },
    );
    publicar.mockResolvedValue({ ok: true, published: 1 });
    await pedir("Bearer cron-xyz");
    expect(publicar.mock.calls[0]![0]).toMatchObject({ credential: { kind: "coach-key", apiKey: "clave-xyz" } });
  });

  it("un atleta que intervals.icu rechaza no tumba la pasada ni se apunta", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "reloj_cron_por_enviar"
        ? { data: [fila("p1", "eo-a", "2026-12-21")], error: null }
        : fn === "reloj_cron_token"
          ? { data: "tok", error: null }
          : { data: 0, error: null },
    );
    publicar.mockResolvedValue({ ok: false, reason: "http-error", message: "401: token revocado" });
    const r = await pedir("Bearer cron-xyz");
    expect(await r.json()).toMatchObject({ ok: true, planes: 1, enviadas: 0, fallidos: 1 });
    expect(rpc).not.toHaveBeenCalledWith("reloj_cron_enviados", expect.anything());
  });

  it("sin la migración no hace nada y no es un fallo", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, sinMigracion: true });
    expect(publicar).not.toHaveBeenCalled();
  });
});
