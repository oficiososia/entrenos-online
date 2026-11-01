import { describe, expect, it, vi } from "vitest";

import { buildChatPushPayload } from "@/lib/push/payload";
import { isGoneStatus, sendToTargets, type PushTarget } from "@/lib/push/send-core";

const PAYLOAD = buildChatPushPayload({ coachName: "B", body: "hola", attachmentKind: null });

function target(n: number): PushTarget {
  return { athlete_id: "a1", endpoint: `https://push.example/${n}`, p256dh: "k", auth: "s" };
}

describe("isGoneStatus", () => {
  it("404 y 410 son «el dispositivo ya no existe»", () => {
    expect(isGoneStatus({ statusCode: 404 })).toBe(true);
    expect(isGoneStatus({ statusCode: 410 })).toBe(true);
    expect(isGoneStatus({ statusCode: 429 })).toBe(false);
    expect(isGoneStatus(new Error("boom"))).toBe(false);
    expect(isGoneStatus(null)).toBe(false);
  });
});

describe("sendToTargets", () => {
  it("manda a todos los dispositivos con el mismo payload", async () => {
    const send = vi.fn(async () => undefined);
    const drop = vi.fn(async () => undefined);
    const res = await sendToTargets([target(1), target(2)], PAYLOAD, { send, drop });
    expect(res).toEqual({ sent: 2, dropped: 0, failed: 0 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(target(1), PAYLOAD);
    expect(drop).not.toHaveBeenCalled();
  });

  it("410 borra la suscripción y 404 también; los demás siguen enviándose", async () => {
    const send = vi.fn(async (t: PushTarget) => {
      if (t.endpoint.endsWith("/1")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      if (t.endpoint.endsWith("/2")) throw Object.assign(new Error("nf"), { statusCode: 404 });
    });
    const drop = vi.fn(async () => undefined);
    const res = await sendToTargets([target(1), target(2), target(3)], PAYLOAD, { send, drop });
    expect(res).toEqual({ sent: 1, dropped: 2, failed: 0 });
    expect(drop).toHaveBeenCalledWith("https://push.example/1");
    expect(drop).toHaveBeenCalledWith("https://push.example/2");
  });

  it("otro error (429, 500, red) se registra, NO borra y no tumba a los demás", async () => {
    const log = vi.fn();
    const send = vi.fn(async (t: PushTarget) => {
      if (t.endpoint.endsWith("/1")) throw Object.assign(new Error("rate"), { statusCode: 429 });
      if (t.endpoint.endsWith("/2")) throw new Error("ECONNRESET");
    });
    const drop = vi.fn(async () => undefined);
    const res = await sendToTargets([target(1), target(2), target(3)], PAYLOAD, { send, drop, log });
    expect(res).toEqual({ sent: 1, dropped: 0, failed: 2 });
    expect(drop).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("si borrar la suscripción falla, se cuenta como fallo y no lanza", async () => {
    const log = vi.fn();
    const send = vi.fn(async () => {
      throw Object.assign(new Error("gone"), { statusCode: 410 });
    });
    const drop = vi.fn(async () => {
      throw new Error("rpc caída");
    });
    await expect(sendToTargets([target(1)], PAYLOAD, { send, drop, log })).resolves.toEqual({
      sent: 0,
      dropped: 0,
      failed: 1,
    });
  });

  it("sin dispositivos no hace nada", async () => {
    const send = vi.fn();
    await expect(
      sendToTargets([], PAYLOAD, { send, drop: vi.fn() }),
    ).resolves.toEqual({ sent: 0, dropped: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });
});
