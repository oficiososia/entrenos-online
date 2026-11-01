/**
 * Tests de comentario-push.ts — el aviso al dueño cuando comenta el
 * entrenador: destinos por `grupo_push_destinos_item(…, 'comentario')`, título
 * = el nombre que devuelve la RPC, caducadas por `grupo_push_soltar`, y nunca
 * lanza. `web-push` se simula.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendNotification = vi.fn<(...args: unknown[]) => Promise<undefined>>(async () => undefined);
const setVapidDetails = vi.fn();
vi.mock("web-push", () => ({
  default: { sendNotification, setVapidDetails },
  sendNotification,
  setVapidDetails,
}));

const afterMock = vi.fn((fn: () => unknown) => {
  void fn();
});
vi.mock("next/server", () => ({ after: (fn: () => unknown) => afterMock(fn) }));

import { avisarDeComentario, programarAvisoDeComentario } from "@/lib/push/comentario-push";

const CONFIG = { subject: "mailto:c@example.com", publicKey: "pub", privateKey: "priv" };
const AVISO = { tipo: "sesion" as const, itemId: "a1", cuerpo: "¡Qué buena serie!" };
// El título del ítem lo devuelve la BASE (titulo_item), nunca lo manda el cliente.
const T = { athlete_id: "a1", endpoint: "https://push.example/1", p256dh: "k", auth: "s", autores: ["Borja"], total_autores: 1, titulo_item: "Series 6x400" };

function cliente(targets: unknown[] = [T], error: { message: string } | null = null) {
  return {
    rpc: vi.fn(async (fn: string) => (fn === "grupo_push_destinos_item" ? { data: targets, error } : { data: null, error: null })),
    from: vi.fn(),
  };
}

beforeEach(() => {
  sendNotification.mockClear();
  afterMock.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("avisarDeComentario", () => {
  it("pide los destinos del ítem con motivo comentario y manda el formato común", async () => {
    const c = cliente();
    const r = await avisarDeComentario(c, AVISO, CONFIG);
    expect(c.rpc).toHaveBeenCalledWith("grupo_push_destinos_item", { p_item_tipo: "sesion", p_item_id: "a1", p_motivo: "comentario" });
    expect(JSON.parse(sendNotification.mock.calls[0]![1] as string)).toEqual({
      title: "Borja",
      body: "Comentó tu Series 6x400: ¡Qué buena serie!",
      url: "/grupo",
      tag: "grupo-comentario",
    });
    expect(r).toEqual({ sent: 1, dropped: 0, failed: 0 });
  });

  it("sin nombre en la RPC, «Tu entrenador»; sin título de la base, «entreno»", async () => {
    await avisarDeComentario(cliente([{ ...T, autores: null, titulo_item: null }]), AVISO, CONFIG);
    const p = JSON.parse(sendNotification.mock.calls[0]![1] as string);
    expect(p.title).toBe("Tu entrenador");
    expect(p.body).toBe("Comentó tu entreno: ¡Qué buena serie!");
  });

  it("410 → grupo_push_soltar con ese endpoint", async () => {
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));
    const c = cliente();
    expect(await avisarDeComentario(c, AVISO, CONFIG)).toEqual({ sent: 0, dropped: 1, failed: 0 });
    expect(c.rpc).toHaveBeenCalledWith("grupo_push_soltar", { p_endpoint: T.endpoint });
  });

  it("sin claves, sin destinos o con la RPC fallando: no envía y no lanza", async () => {
    const sinClaves = cliente();
    expect(await avisarDeComentario(sinClaves, AVISO, null)).toBeNull();
    expect(sinClaves.rpc).not.toHaveBeenCalled();
    expect(await avisarDeComentario(cliente([]), AVISO, CONFIG)).toBeNull();
    expect(await avisarDeComentario(cliente([], { message: "sin_accion" }), AVISO, CONFIG)).toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe("programarAvisoDeComentario", () => {
  it("con claves lo programa con after(); sin claves, nada", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:c@example.com");
    programarAvisoDeComentario(cliente([]), AVISO);
    expect(afterMock).toHaveBeenCalledTimes(1);

    afterMock.mockClear();
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    programarAvisoDeComentario(cliente(), AVISO);
    expect(afterMock).not.toHaveBeenCalled();
  });
});
