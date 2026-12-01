/**
 * El borde del cron de la previsión de D-2: sin `Authorization: Bearer
 * <CRON_SECRET>` no hace nada; con él delega en `pasadaDeLaPrevision` con el
 * secreto de la base y el lector de lo entregado (`informe_d7_contexto`). La
 * pasada se prueba en lib/preparacion-carrera/prevision/pasada.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pasada = vi.fn();
vi.mock("@/lib/preparacion-carrera/prevision/pasada", () => ({ pasadaDeLaPrevision: (...a: unknown[]) => pasada(...a) }));
const rpc = vi.fn();
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: (...a: unknown[]) => rpc(...a) }) }));
vi.mock("server-only", () => ({}));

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

const pedir = (auth?: string, q = "") => GET(new Request(`https://x/api/cron/prevision-carrera${q}`, { headers: auth ? { authorization: auth } : {} }));

describe("GET /api/cron/prevision-carrera", () => {
  it("sin el secreto del cron, 401 y no mira nada", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer otro")).status).toBe(401);
    expect(pasada).not.toHaveBeenCalled();
  });

  it("delega con el secreto de la base y el lector de lo entregado; escribe salvo con ?seco=1", async () => {
    expect((await pedir("Bearer cron-xyz")).status).toBe(200);
    const dep = pasada.mock.calls[0]![0] as { secreto: string; seco: boolean; leerLoEntregado: (id: string) => Promise<unknown> };
    expect(dep.secreto).toBe(SECRETO_BD);
    expect(dep.seco).toBe(false);
    rpc.mockResolvedValue({ data: null, error: null });
    await dep.leerLoEntregado("inf-1");
    expect(rpc).toHaveBeenCalledWith("informe_d7_contexto", { p_secreto: SECRETO_BD, p_informe_id: "inf-1" });
    await pedir("Bearer cron-xyz", "?seco=1");
    expect((pasada.mock.calls[1]![0] as { seco: boolean }).seco).toBe(true);
  });

  it("sin el secreto de la base, 200 «sin_configurar» y no mira nada", async () => {
    vi.stubEnv("PREPARAR_CARRERA_DB_SECRET", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await pedir("Bearer cron-xyz");
    expect(await r.json()).toEqual({ ok: true, sin_configurar: true });
    expect(pasada).not.toHaveBeenCalled();
  });

  it("si la pasada falla, 500", async () => {
    pasada.mockResolvedValue({ ok: false });
    expect((await pedir("Bearer cron-xyz")).status).toBe(500);
  });
});
