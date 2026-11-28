/**
 * El borde del cron de la D-7: sin `Authorization: Bearer <CRON_SECRET>` no
 * hace nada; con él delega en `pasadaDeLaD7` con el secreto de la base Y con
 * el lector de lo entregado (`informe_d7_contexto`, la 33): sin él, ninguna
 * D-7 podría salir sola. La pasada se prueba en
 * lib/preparacion-carrera/regenerar-d7.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pasada = vi.fn();
vi.mock("@/lib/preparacion-carrera/regenerar-d7", async (original) => ({
  ...(await original<typeof import("@/lib/preparacion-carrera/regenerar-d7")>()),
  pasadaDeLaD7: (...a: unknown[]) => pasada(...a),
}));
vi.mock("@/lib/preparacion-carrera/redactar-con-ia", () => ({ redactorDelCron: () => null, costeDeLaProsa: () => null }));
const rpc = vi.fn();
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: (...a: unknown[]) => rpc(...a) }) }));

import { GET } from "./route";

const SECRETO_BD = "b".repeat(24);

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "cron-xyz");
  vi.stubEnv("PREPARAR_CARRERA_DB_SECRET", SECRETO_BD);
  pasada.mockReset();
  pasada.mockResolvedValue({ ok: true });
  rpc.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const pedir = (auth?: string) => GET(new Request("https://x/api/cron/preparar-carrera", { headers: auth ? { authorization: auth } : {} }));

describe("GET /api/cron/preparar-carrera", () => {
  it("sin el secreto del cron, 401 y no rehace nada", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer otro")).status).toBe(401);
    expect(pasada).not.toHaveBeenCalled();
  });

  it("delega con el secreto de la base y con el lector de lo entregado, que llama a informe_d7_contexto con ese secreto", async () => {
    expect((await pedir("Bearer cron-xyz")).status).toBe(200);
    const dep = pasada.mock.calls[0]![0] as { secreto: string; leerLoEntregado?: (id: string) => Promise<unknown> };
    expect(dep.secreto).toBe(SECRETO_BD);
    expect(typeof dep.leerLoEntregado).toBe("function");
    rpc.mockResolvedValue({ data: null, error: null });
    await dep.leerLoEntregado!("inf-1");
    expect(rpc).toHaveBeenCalledWith("informe_d7_contexto", { p_secreto: SECRETO_BD, p_informe_id: "inf-1" });
  });

  it("sin el secreto de la base, 200 «sin_configurar» y no rehace nada", async () => {
    vi.stubEnv("PREPARAR_CARRERA_DB_SECRET", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await pedir("Bearer cron-xyz");
    expect(await r.json()).toEqual({ ok: true, sin_configurar: true });
    expect(pasada).not.toHaveBeenCalled();
  });
});
