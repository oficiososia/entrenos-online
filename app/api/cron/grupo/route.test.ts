/**
 * El borde del cron de insignias: sin `Authorization: Bearer <CRON_SECRET>` no
 * hace nada; sin `GRUPO_CRON_DB_SECRET`, 500 claro; con todo, delega en
 * `pasadaDeInsignias` con el secreto de la base, y solo pasa el aviso si hay
 * claves VAPID. La pasada se prueba en lib/grupo-social/cron-insignias.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pasada = vi.fn();
vi.mock("@/lib/grupo-social/cron-insignias", () => ({
  pasadaDeInsignias: (...a: unknown[]) => pasada(...a),
}));
const abrir = vi.fn();
vi.mock("@/lib/grupo-social/metas-abrir-mes", () => ({
  abrirMetasDelMes: (...a: unknown[]) => abrir(...a),
}));
vi.mock("@/lib/push/insignia-push", () => ({ avisarDeInsignias: vi.fn() }));
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: vi.fn() }) }));

import { GET } from "./route";

const ENV = { CRON_SECRET: "cron-xyz", GRUPO_CRON_DB_SECRET: "bd-xyz" };
const VAPID = { NEXT_PUBLIC_VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", VAPID_SUBJECT: "mailto:c@example.com" };

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  for (const k of Object.keys(VAPID)) vi.stubEnv(k, "");
  pasada.mockReset();
  abrir.mockReset();
  abrir.mockResolvedValue({ ok: true, abiertos: 0 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const pedir = (auth?: string) => GET(new Request("https://x/api/cron/grupo", { headers: auth ? { authorization: auth } : {} }));

describe("GET /api/cron/grupo", () => {
  it("sin el secreto del cron, 401 y no hace nada", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer otro")).status).toBe(401);
    expect(pasada).not.toHaveBeenCalled();
    expect(abrir).not.toHaveBeenCalled();
  });

  it("sin GRUPO_CRON_DB_SECRET, 500 sin nombrar variables ni valores", async () => {
    vi.stubEnv("GRUPO_CRON_DB_SECRET", "");
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(500);
    expect(await r.text()).not.toMatch(/GRUPO_CRON|xyz/);
    expect(pasada).not.toHaveBeenCalled();
  });

  it("con el secreto, delega con el de la base; sin VAPID, sin aviso", async () => {
    pasada.mockResolvedValue({ ok: true, atletas: 3, propuestas: 2, otorgadas: 2, avisos: null, avisosDeMetas: null });
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, otorgadas: 2 });
    expect(pasada.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz", avisar: undefined });
  });

  it("abre el mes de las metas con el secreto de la base; si falla, la pasada sigue", async () => {
    abrir.mockResolvedValue({ ok: false, mensaje: "function does not exist" });
    pasada.mockResolvedValue({ ok: true, atletas: 0, propuestas: 0, otorgadas: 0, avisos: null, avisosDeMetas: null });
    const r = await pedir("Bearer cron-xyz");
    expect(abrir.mock.calls[0][1]).toBe("bd-xyz");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, metas: { ok: false } });
    expect(pasada).toHaveBeenCalledTimes(1);
  });

  it("con claves VAPID, pasa el aviso", async () => {
    for (const [k, v] of Object.entries(VAPID)) vi.stubEnv(k, v);
    pasada.mockResolvedValue({ ok: true, atletas: 0, propuestas: 0, otorgadas: 0, avisos: null, avisosDeMetas: null });
    await pedir("Bearer cron-xyz");
    expect(typeof pasada.mock.calls[0][0].avisar).toBe("function");
  });

  it("si la pasada falla, 500 con el motivo", async () => {
    pasada.mockResolvedValue({ ok: false, motivo: "estadisticas", mensaje: "No se pudieron leer las estadísticas." });
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(500);
    expect(await r.json()).toMatchObject({ ok: false, motivo: "estadisticas" });
  });
});
