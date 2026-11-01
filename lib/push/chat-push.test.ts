/**
 * Tests de chat-push.ts — el cableado del emisor: configuración, lectura de
 * destinatarios por RPC y que NADA de lo que falle llegue a quien escribió el
 * mensaje. `web-push` se simula; no sale ni un byte a la red.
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

import { notifyAthletesOfCoachMessage, scheduleChatPush } from "@/lib/push/chat-push";

const CONFIG = { subject: "mailto:c@example.com", publicKey: "pub", privateKey: "priv" };
const INPUT = {
  athleteIds: ["ath-1"],
  coachUserId: "coach-1",
  body: "Mañana rodaje suave",
  attachmentKind: null,
} as const;

type RpcResult = { data: unknown; error: { message?: string } | null };

function makeSupabase(over: { targets?: unknown[]; rpcError?: { message: string } | null } = {}) {
  const rpc = vi.fn(async (fn: string): Promise<RpcResult> => {
    if (fn === "coach_push_targets") {
      return { data: over.targets ?? [], error: over.rpcError ?? null };
    }
    return { data: null, error: null };
  });
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: { display_name: "Borja" }, error: null }) }),
    }),
  }));
  return { rpc, from };
}

const TARGET = { athlete_id: "ath-1", endpoint: "https://push.example/1", p256dh: "k", auth: "s" };

beforeEach(() => {
  sendNotification.mockClear();
  setVapidDetails.mockClear();
  afterMock.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("notifyAthletesOfCoachMessage", () => {
  it("sin claves VAPID: no consulta nada, no envía, no lanza", async () => {
    const supabase = makeSupabase({ targets: [TARGET] });
    await expect(notifyAthletesOfCoachMessage(supabase, INPUT, null)).resolves.toBeUndefined();
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("envía a cada dispositivo con el payload {title, body, url, tag}, urgency high y TTL", async () => {
    const supabase = makeSupabase({ targets: [TARGET] });
    await notifyAthletesOfCoachMessage(supabase, INPUT, CONFIG);

    expect(supabase.rpc).toHaveBeenCalledWith("coach_push_targets", { p_athlete_ids: ["ath-1"] });
    expect(setVapidDetails).toHaveBeenCalledWith(CONFIG.subject, CONFIG.publicKey, CONFIG.privateKey);
    expect(sendNotification).toHaveBeenCalledTimes(1);

    const [sub, body, options] = sendNotification.mock.calls[0] as [
      { endpoint: string; keys: { p256dh: string; auth: string } },
      string,
      { TTL: number; urgency: string },
    ];
    expect(sub).toEqual({ endpoint: TARGET.endpoint, keys: { p256dh: "k", auth: "s" } });
    expect(JSON.parse(body)).toEqual({
      title: "Borja",
      body: "Mañana rodaje suave",
      url: "/coach",
      tag: "chat",
    });
    expect(options.urgency).toBe("high");
    expect(options.TTL).toBe(24 * 60 * 60);
  });

  it("410 del servicio de push → coach_drop_push_subscription con ese endpoint", async () => {
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));
    const supabase = makeSupabase({ targets: [TARGET] });
    await notifyAthletesOfCoachMessage(supabase, INPUT, CONFIG);
    expect(supabase.rpc).toHaveBeenCalledWith("coach_drop_push_subscription", {
      p_endpoint: TARGET.endpoint,
    });
  });

  it("si la RPC de destinatarios falla (migración sin aplicar), no envía y no lanza", async () => {
    const supabase = makeSupabase({ rpcError: { message: "function does not exist" } });
    await expect(notifyAthletesOfCoachMessage(supabase, INPUT, CONFIG)).resolves.toBeUndefined();
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("un atleta sin dispositivos suscritos: nada que enviar", async () => {
    await notifyAthletesOfCoachMessage(makeSupabase({ targets: [] }), INPUT, CONFIG);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("difusión: UNA lectura de destinatarios para los N atletas", async () => {
    const supabase = makeSupabase({
      targets: [TARGET, { ...TARGET, athlete_id: "ath-2", endpoint: "https://push.example/2" }],
    });
    await notifyAthletesOfCoachMessage(
      supabase,
      { ...INPUT, athleteIds: ["ath-1", "ath-2"] },
      CONFIG,
    );
    expect(supabase.rpc).toHaveBeenCalledWith("coach_push_targets", {
      p_athlete_ids: ["ath-1", "ath-2"],
    });
    expect(sendNotification).toHaveBeenCalledTimes(2);
  });
});

describe("scheduleChatPush", () => {
  it("sin claves VAPID no programa nada (ni after)", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    scheduleChatPush(makeSupabase(), INPUT);
    expect(afterMock).not.toHaveBeenCalled();
  });

  it("con claves, lo programa con after() y no lanza", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:c@example.com");
    expect(() => scheduleChatPush(makeSupabase(), INPUT)).not.toThrow();
    expect(afterMock).toHaveBeenCalledTimes(1);
  });
});
