/**
 * Tests de insignia-push.ts — UN aviso por atleta con sus insignias nuevas,
 * destinos y caducadas por las RPC del cron con el secreto. `web-push` se simula.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendNotification = vi.fn<(...args: unknown[]) => Promise<undefined>>(async () => undefined);
const setVapidDetails = vi.fn();
vi.mock("web-push", () => ({
  default: { sendNotification, setVapidDetails },
  sendNotification,
  setVapidDetails,
}));

import { avisarDeInsignias } from "@/lib/push/insignia-push";

const CONFIG = { subject: "mailto:c@example.com", publicKey: "pub", privateKey: "priv" };
const A1 = { athlete_id: "a1", endpoint: "https://push.example/1", p256dh: "k", auth: "s" };
const A1b = { athlete_id: "a1", endpoint: "https://push.example/1b", p256dh: "k", auth: "s" };
const A2 = { athlete_id: "a2", endpoint: "https://push.example/2", p256dh: "k", auth: "s" };

function cliente(targets: unknown[], error: { message: string } | null = null) {
  return {
    rpc: vi.fn(async (fn: string) => (fn === "grupo_push_destinos_cron" ? { data: targets, error } : { data: null, error: null })),
  };
}

beforeEach(() => {
  sendNotification.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("avisarDeInsignias", () => {
  it("pide los destinos con el secreto y manda a cada uno SU aviso", async () => {
    const c = cliente([A1, A1b, A2]);
    const r = await avisarDeInsignias(
      c,
      "sec",
      new Map([
        ["a1", ["Semana cumplida", "4 semanas seguidas"]],
        ["a2", ["Mes récord"]],
      ]),
      CONFIG,
    );
    expect(c.rpc).toHaveBeenCalledWith("grupo_push_destinos_cron", { p_secreto: "sec", p_athlete_ids: ["a1", "a2"] });
    expect(sendNotification).toHaveBeenCalledTimes(3);
    const porEndpoint = new Map(
      sendNotification.mock.calls.map((c) => [(c[0] as { endpoint: string }).endpoint, JSON.parse(c[1] as string)]),
    );
    expect(porEndpoint.get(A1.endpoint)).toEqual({
      title: "2 insignias nuevas",
      body: "Semana cumplida · 4 semanas seguidas",
      url: "/grupo",
      tag: "grupo-insignia",
    });
    expect(porEndpoint.get(A2.endpoint).title).toBe("Nueva insignia");
    expect(r).toEqual({ sent: 3, dropped: 0, failed: 0 });
  });

  it("404 → grupo_push_soltar_cron con el secreto", async () => {
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 404 }));
    const c = cliente([A2]);
    const r = await avisarDeInsignias(c, "sec", new Map([["a2", ["Mes récord"]]]), CONFIG);
    expect(c.rpc).toHaveBeenCalledWith("grupo_push_soltar_cron", { p_secreto: "sec", p_endpoint: A2.endpoint });
    expect(r).toEqual({ sent: 0, dropped: 1, failed: 0 });
  });

  it("sin atletas no consulta; si los destinos fallan, null sin lanzar", async () => {
    const vacio = cliente([]);
    expect(await avisarDeInsignias(vacio, "sec", new Map(), CONFIG)).toEqual({ sent: 0, dropped: 0, failed: 0 });
    expect(vacio.rpc).not.toHaveBeenCalled();
    expect(await avisarDeInsignias(cliente([], { message: "x" }), "sec", new Map([["a1", ["x"]]]), CONFIG)).toBeNull();
  });
});
