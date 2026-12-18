/**
 * Tests de las actions de escritura de la bandeja: lo que se valida del adjunto
 * en servidor y que cada mensaje del entrenador programa su aviso Web Push.
 * Las capas de abajo (mutations, push) se simulan: aquí solo se prueba la
 * orquestación.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ fake: true })) }));
vi.mock("@/lib/ai/messages/draft", () => ({ draftCoachReply: vi.fn() }));
vi.mock("./fetch-inbox", () => ({ fetchInbox: vi.fn() }));

const insertMessageToChannel = vi.fn();
const broadcastToAthletes = vi.fn();
vi.mock("@/lib/messages/mutations", () => ({
  insertMessageToChannel: (...a: unknown[]) => insertMessageToChannel(...a),
  broadcastToAthletes: (...a: unknown[]) => broadcastToAthletes(...a),
  markChannelReadAsCoach: vi.fn(),
}));

const scheduleChatPush = vi.fn();
vi.mock("@/lib/push/chat-push", () => ({
  scheduleChatPush: (...a: unknown[]) => scheduleChatPush(...a),
}));

const decidir = vi.fn(async (..._a: unknown[]) => "editada");
vi.mock("@/lib/ai/retroalimentacion/registro-queries", () => ({
  decidir: (...a: unknown[]) => decidir(...a),
  registrarPropuesta: vi.fn(async () => null),
}));

import { postToChannel, sendBroadcast } from "./actions";

const ATHLETE = "22222222-2222-4222-8222-222222222222";
const OTHER = "44444444-4444-4444-8444-444444444444";
const FILE = "33333333-3333-4333-8333-333333333333";

const ATTACHMENT = {
  path: `${ATHLETE}/${FILE}.m4a`,
  kind: "audio" as const,
  mime: "audio/mp4",
  bytes: 5000,
  durationS: 9,
};

beforeEach(() => {
  insertMessageToChannel.mockReset();
  broadcastToAthletes.mockReset();
  scheduleChatPush.mockReset();
  insertMessageToChannel.mockResolvedValue({
    ok: true,
    messageId: "m1",
    periodizationId: null,
    athleteId: ATHLETE,
  });
});

describe("postToChannel", () => {
  it("texto: guarda y programa el aviso con el texto", async () => {
    const res = await postToChannel({ athleteId: ATHLETE, assignmentId: null, body: " hola " });
    expect(res).toEqual({ ok: true });
    expect(scheduleChatPush).toHaveBeenCalledWith(
      { fake: true },
      { athleteIds: [ATHLETE], coachUserId: "coach-1", body: "hola", attachmentKind: null },
    );
  });

  it("sin texto y sin adjunto: error y nada guardado", async () => {
    const res = await postToChannel({ athleteId: ATHLETE, assignmentId: null, body: "  " });
    expect(res.ok).toBe(false);
    expect(insertMessageToChannel).not.toHaveBeenCalled();
    expect(scheduleChatPush).not.toHaveBeenCalled();
  });

  it("adjunto sin texto: guarda con body vacío y el aviso lleva el tipo", async () => {
    const res = await postToChannel({
      athleteId: ATHLETE,
      assignmentId: null,
      body: "",
      attachment: ATTACHMENT,
    });
    expect(res).toEqual({ ok: true });
    expect(insertMessageToChannel.mock.calls[0][1]).toMatchObject({
      body: "",
      attachment: { path: ATTACHMENT.path, kind: "audio", durationS: 9 },
    });
    expect(scheduleChatPush.mock.calls[0][1]).toMatchObject({ body: "", attachmentKind: "audio" });
  });

  it("rechaza un path de la carpeta de OTRO atleta", async () => {
    const res = await postToChannel({
      athleteId: ATHLETE,
      assignmentId: null,
      body: "",
      attachment: { ...ATTACHMENT, path: `${OTHER}/${FILE}.m4a` },
    });
    expect(res).toEqual({ ok: false, error: "El adjunto no es de este atleta." });
    expect(insertMessageToChannel).not.toHaveBeenCalled();
  });

  it("rechaza mime fuera de lista y más de 10 MB", async () => {
    const badMime = await postToChannel({
      athleteId: ATHLETE,
      assignmentId: null,
      body: "",
      attachment: { ...ATTACHMENT, mime: "video/mp4" },
    });
    const tooBig = await postToChannel({
      athleteId: ATHLETE,
      assignmentId: null,
      body: "",
      attachment: { ...ATTACHMENT, bytes: 11 * 1024 * 1024 },
    });
    expect(badMime.ok).toBe(false);
    expect(tooBig.ok).toBe(false);
    expect(insertMessageToChannel).not.toHaveBeenCalled();
  });

  it("salido de un borrador de la IA: mide cuánto lo cambió, sin guardar ningún texto", async () => {
    const ID = "55555555-5555-4555-8555-555555555555";
    await postToChannel({ athleteId: ATHLETE, assignmentId: null, body: "Buen trabajo hoy, descansa", borrador: { decisionId: ID, texto: "Buen trabajo hoy" } });
    expect(decidir).toHaveBeenCalledTimes(1);
    const [, id, d] = decidir.mock.calls[0]! as [unknown, string, { diferencia: Record<string, unknown>; guardado?: unknown }];
    expect(id).toBe(ID);
    expect(d.guardado).toBeUndefined();
    expect(d.diferencia).toMatchObject({ tipo: "texto", palabras_de: 3, palabras_a: 4 });
    expect(JSON.stringify(d)).not.toContain("Buen trabajo");
  });

  it("si el guardado falla, no hay aviso", async () => {
    insertMessageToChannel.mockResolvedValue({ ok: false, error: "x" });
    await postToChannel({ athleteId: ATHLETE, assignmentId: null, body: "hola" });
    expect(scheduleChatPush).not.toHaveBeenCalled();
  });
});

describe("sendBroadcast", () => {
  it("avisa solo a los atletas a los que el mensaje SÍ llegó", async () => {
    broadcastToAthletes.mockResolvedValue({ sent: 1, failed: [OTHER], broadcastId: "b1" });
    const res = await sendBroadcast({ athleteIds: [ATHLETE, OTHER], body: "Cambio de piscina" });
    expect(res).toEqual({ ok: true, sent: 1, failed: 1 });
    expect(scheduleChatPush.mock.calls[0][1]).toMatchObject({
      athleteIds: [ATHLETE],
      body: "Cambio de piscina",
      attachmentKind: null,
    });
  });

  it("si no llegó a nadie, no hay aviso", async () => {
    broadcastToAthletes.mockResolvedValue({ sent: 0, failed: [ATHLETE], broadcastId: "b1" });
    const res = await sendBroadcast({ athleteIds: [ATHLETE], body: "x" });
    expect(res.ok).toBe(false);
    expect(scheduleChatPush).not.toHaveBeenCalled();
  });
});
