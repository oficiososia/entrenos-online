/**
 * El borde del cron RGPD: sin `Authorization: Bearer <CRON_SECRET>` no hace
 * nada, y con él delega en `pasadaDeLaPurga` con el secreto de la base. La
 * pasada se prueba en lib/rgpd/purga.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pasada = vi.fn();
vi.mock("@/lib/rgpd/purga", () => ({ pasadaDeLaPurga: (...a: unknown[]) => pasada(...a) }));
vi.mock("@/lib/rgpd/purga-chat-grupo", () => ({ pasadaDelChatDelGrupo: async () => ({ ok: false, sinActivar: true }) }));
const prepararCarrera = vi.fn();
vi.mock("@/lib/rgpd/purga-preparar-carrera", () => ({ pasadaDePrepararCarrera: (...a: unknown[]) => prepararCarrera(...a) }));
const chatCarrera = vi.fn();
vi.mock("@/lib/rgpd/purga-chat-carrera", () => ({ pasadaDelChatDeLaCarrera: (...a: unknown[]) => chatCarrera(...a) }));
const decisiones = vi.fn();
vi.mock("@/lib/rgpd/purga-decisiones", () => ({ pasadaDeLasDecisiones: (...a: unknown[]) => decisiones(...a) }));
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: vi.fn() }) }));

import { GET } from "./route";

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "cron-xyz");
  vi.stubEnv("RGPD_PURGA_DB_SECRET", "bd-xyz");
  pasada.mockReset();
  prepararCarrera.mockReset();
  prepararCarrera.mockResolvedValue({ ok: false, sinActivar: true });
  chatCarrera.mockReset();
  chatCarrera.mockResolvedValue({ ok: false, sinActivar: true });
  decisiones.mockReset();
  decisiones.mockResolvedValue({ ok: false, sinActivar: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const pedir = (auth?: string) =>
  GET(new Request("https://x/api/cron/rgpd", { headers: auth ? { authorization: auth } : {} }));

describe("GET /api/cron/rgpd", () => {
  it("sin el secreto del cron, 401 y no purga nada", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("Bearer otro")).status).toBe(401);
    expect(pasada).not.toHaveBeenCalled();
  });

  it("con el secreto, delega con el secreto de la base", async () => {
    pasada.mockResolvedValue({ ok: true, altasVaciadas: 1, atletasBorrados: 0, pendientes: [] });
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(200);
    expect(pasada.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz" });
    // «Preparar carrera» va en la misma pasada, con el mismo secreto; sin su migración no la tumba.
    expect(prepararCarrera.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz" });
    expect(chatCarrera.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz" });
    expect(decisiones.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz" });
    expect(await r.json()).toMatchObject({
      prepararCarrera: { ok: false, sinActivar: true },
      chatCarrera: { ok: false, sinActivar: true },
      decisiones: { ok: false, sinActivar: true },
    });
  });

  it("sin configurar, 500 sin nombrar variables ni valores", async () => {
    vi.stubEnv("RGPD_PURGA_DB_SECRET", "");
    const r = await pedir("Bearer cron-xyz");
    expect(r.status).toBe(500);
    expect(await r.text()).not.toMatch(/RGPD_PURGA|xyz/);
    expect(pasada).not.toHaveBeenCalled();
  });

  it("si la purga falla, 500", async () => {
    pasada.mockResolvedValue({ ok: false, mensaje: "La purga no ha podido hacerse." });
    expect((await pedir("Bearer cron-xyz")).status).toBe(500);
  });
});
