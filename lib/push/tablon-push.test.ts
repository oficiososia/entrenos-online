/**
 * Tests de tablon-push.ts — el aviso a todo el grupo al publicar en el tablón:
 * destinos por `grupo_push_destinos_grupo`, caducadas por `grupo_push_soltar`,
 * y que nada de lo que falle llegue al entrenador. `web-push` se simula.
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

import { avisarDelTablon, programarAvisoDelTablon } from "@/lib/push/tablon-push";

const CONFIG = { subject: "mailto:c@example.com", publicKey: "pub", privateKey: "priv" };
const GRUPO = "11111111-1111-4111-8111-111111111111";
const AVISO = { groupId: GRUPO, cuerpo: "Quedada el sábado a las 8", conFoto: false };
const T1 = { athlete_id: "a1", endpoint: "https://push.example/1", p256dh: "k", auth: "s" };
const T2 = { athlete_id: "a2", endpoint: "https://push.example/2", p256dh: "k", auth: "s" };

function cliente(over: { targets?: unknown[]; error?: { message: string } | null } = {}) {
  const rpc = vi.fn(async (fn: string) => {
    if (fn === "grupo_push_destinos_grupo") return { data: over.targets ?? [], error: over.error ?? null };
    return { data: null, error: null };
  });
  const from = vi.fn(() => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { name: "Tritones" }, error: null }) }) }),
  }));
  return { rpc, from };
}

beforeEach(() => {
  sendNotification.mockClear();
  setVapidDetails.mockClear();
  afterMock.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("avisarDelTablon", () => {
  it("sin claves VAPID: ni consulta ni envía", async () => {
    const c = cliente({ targets: [T1] });
    expect(await avisarDelTablon(c, AVISO, null)).toBeNull();
    expect(c.rpc).not.toHaveBeenCalled();
  });

  it("manda a cada miembro {title: grupo, body: texto, url: /grupo, tag: grupo-tablon}", async () => {
    const c = cliente({ targets: [T1, T2] });
    const r = await avisarDelTablon(c, AVISO, CONFIG);
    expect(c.rpc).toHaveBeenCalledWith("grupo_push_destinos_grupo", { p_group_id: GRUPO });
    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(JSON.parse(sendNotification.mock.calls[0]![1] as string)).toEqual({
      title: "Tritones",
      body: "Quedada el sábado a las 8",
      url: "/grupo",
      tag: "grupo-tablon",
    });
    expect(r).toEqual({ sent: 2, dropped: 0, failed: 0 });
  });

  it("solo foto: «📷 Foto»", async () => {
    await avisarDelTablon(cliente({ targets: [T1] }), { ...AVISO, cuerpo: "", conFoto: true }, CONFIG);
    expect(JSON.parse(sendNotification.mock.calls[0]![1] as string).body).toBe("📷 Foto");
  });

  it("410 → grupo_push_soltar con ese endpoint; los demás siguen", async () => {
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));
    const c = cliente({ targets: [T1, T2] });
    const r = await avisarDelTablon(c, AVISO, CONFIG);
    expect(c.rpc).toHaveBeenCalledWith("grupo_push_soltar", { p_endpoint: T1.endpoint });
    expect(r).toEqual({ sent: 1, dropped: 1, failed: 0 });
  });

  it("la RPC de destinos falla (migración sin aplicar): no envía y no lanza", async () => {
    const c = cliente({ error: { message: "function does not exist" } });
    await expect(avisarDelTablon(c, AVISO, CONFIG)).resolves.toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe("programarAvisoDelTablon", () => {
  it("con claves, lo programa con after(); sin claves, nada", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:c@example.com");
    programarAvisoDelTablon(cliente({ targets: [] }), AVISO);
    expect(afterMock).toHaveBeenCalledTimes(1);

    afterMock.mockClear();
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    programarAvisoDelTablon(cliente(), AVISO);
    expect(afterMock).not.toHaveBeenCalled();
  });
});
