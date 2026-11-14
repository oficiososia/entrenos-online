/**
 * El aviso del chat del grupo que recibe el ATLETA cuando escribe el
 * entrenador: el autor sale con el nombre bonito («Tu entrenador» si la base
 * manda un usuario o un email), nunca el `display_name` crudo. `web-push` y
 * `next/server` se simulan.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn<(...args: unknown[]) => Promise<undefined>>(async () => undefined);
vi.mock("web-push", () => ({
  default: { sendNotification, setVapidDetails: vi.fn() },
  sendNotification,
  setVapidDetails: vi.fn(),
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { avisarDelChat } from "@/lib/push/grupo-chat-push";

const CONFIG = { subject: "mailto:c@example.com", publicKey: "pub", privateKey: "priv" };

function destino(over: Record<string, unknown>) {
  return {
    athlete_id: "a1",
    endpoint: "https://push.example/1",
    p256dh: "k",
    auth: "s",
    grupo_nombre: "Tritones",
    cuerpo: "Mañana piscina",
    con_foto: false,
    es_sistema: false,
    ...over,
  };
}

async function avisoCon(fila: Record<string, unknown>, secreto: string | null = null) {
  const rpc = async () => ({ data: [destino(fila)], error: null });
  await avisarDelChat({ rpc }, "m1", CONFIG, secreto);
  const [, carga] = sendNotification.mock.calls[0] as [unknown, string];
  return JSON.parse(carga) as { title: string; body: string };
}

beforeEach(() => sendNotification.mockClear());

describe("aviso del chat del grupo — nombre del entrenador", () => {
  it.each(["miguelbenito2003", "ana@club.es"])("«%s» no sale en el aviso: «Tu entrenador»", async (crudo) => {
    const p = await avisoCon({ autor_nombre: crudo });
    expect(p.body).toBe("Tu entrenador: Mañana piscina");
    expect(p.body).not.toContain(crudo);
  });

  it("con un nombre real, sale el nombre", async () => {
    expect((await avisoCon({ autor_nombre: "Borja Gil" })).body).toBe("Borja Gil: Mañana piscina");
  });

  it("aviso del cron (sistema, con secreto): texto tal cual, sin autor", async () => {
    const p = await avisoCon({ autor_nombre: null, es_sistema: true, cuerpo: "Mañana: Piscina 7:00" }, "secreto");
    expect(p.body).toBe("Mañana: Piscina 7:00");
  });
});
