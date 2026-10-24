/**
 * El borde del webhook de intervals.icu: verifica el `secret` del cuerpo,
 * responde en el acto y procesa después (`after`). El procesado se prueba en
 * lib/intervals/traida-automatica.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const procesar = vi.fn();
const despues: Array<() => Promise<void>> = [];
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: (fn: () => Promise<void>) => {
    despues.push(fn);
  },
}));
vi.mock("@/lib/intervals/traida-automatica", async (orig) => ({
  ...(await orig<typeof import("@/lib/intervals/traida-automatica")>()),
  procesarWebhook: (...a: unknown[]) => procesar(...a),
}));
vi.mock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({ rpc: vi.fn() }) }));

import { POST } from "./route";

beforeEach(() => {
  vi.stubEnv("INTERVALS_ICU_WEBHOOK_SECRET", "suyo-xyz");
  vi.stubEnv("ICU_TRAIDA_DB_SECRET", "bd-xyz");
  vi.stubEnv("INTERVALS_ICU_API_KEY", "clave-xyz");
  procesar.mockReset().mockResolvedValue([]);
  despues.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

const enviar = (cuerpo: unknown) =>
  POST(new Request("https://x/api/intervals/webhook", { method: "POST", body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }));

describe("POST /api/intervals/webhook", () => {
  it("con su secreto: 200 en el acto y procesa DESPUÉS", async () => {
    const cuerpo = { secret: "suyo-xyz", events: [{ athlete_id: "i9", type: "ACTIVITY_UPLOADED" }] };
    const r = await enviar(cuerpo);
    expect(r.status).toBe(200);
    expect(procesar).not.toHaveBeenCalled();
    expect(despues).toHaveLength(1);
    await despues[0]();
    expect(procesar.mock.calls[0][0]).toMatchObject({ secreto: "bd-xyz", cuerpo });
  });

  it("sin su secreto (o con otro), 401 y no procesa nada", async () => {
    expect((await enviar({ events: [] })).status).toBe(401);
    expect((await enviar({ secret: "otro", events: [] })).status).toBe(401);
    expect(despues).toHaveLength(0);
  });

  it("un cuerpo que no es JSON, 400", async () => {
    expect((await enviar("no es json")).status).toBe(400);
  });
});
