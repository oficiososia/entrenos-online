import { describe, expect, it, vi } from "vitest";

import { publishWeekToIcu } from "@/lib/publish/icu-client";
import { basicAuthHeader } from "@/lib/intervals/auth";
import type { IcuEvent } from "@/lib/publish/icu-payload";

const EVENT: IcuEvent = {
  category: "WORKOUT",
  external_id: "eo-a1",
  start_date_local: "2026-09-08T00:00:00",
  type: "Ride",
  name: "Ciclismo · Desarrollo · 76' continuo Z1",
};

/** Respuesta mínima con la forma que consume el cliente. */
function response(status: number, body = "", headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (h: string) => headers[h] ?? null },
    text: async () => body,
  } as unknown as Response;
}

describe("basicAuthHeader", () => {
  it("usa el usuario literal API_KEY que exige su esquema", () => {
    // No es una convención nuestra: su OpenAPI declara username = "API_KEY".
    expect(basicAuthHeader("abc123")).toBe(`Basic ${btoa("API_KEY:abc123")}`);
  });
});

describe("publishWeekToIcu", () => {
  it("publica en el atleta indicado, con upsert y auth básica", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(200));

    const result = await publishWeekToIcu({
      athleteId: 2049151,
      events: [EVENT],
      apiKey: "clave",
      fetchImpl,
    });

    expect(result).toEqual({ ok: true, published: 1 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      "https://intervals.icu/api/v1/athlete/2049151/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false",
    );
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(basicAuthHeader("clave"));
    expect(JSON.parse(init.body)).toEqual([EVENT]);
  });

  it("con el token del atleta publica en su nombre, no con la clave del coach", async () => {
    // Es la diferencia entre el modo viejo (la clave del entrenador, que exige
    // que el atleta le haya aceptado como coach ALLÍ) y el nativo por OAuth.
    const fetchImpl = vi.fn().mockResolvedValue(response(200));

    const result = await publishWeekToIcu({
      athleteId: "i664334",
      events: [EVENT],
      apiKey: "clave-del-coach",
      credential: { kind: "athlete-token", accessToken: "tok-del-atleta" },
      fetchImpl,
    });

    expect(result).toEqual({ ok: true, published: 1 });
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer tok-del-atleta");
  });

  it("sin eventos no gasta una petición", async () => {
    const fetchImpl = vi.fn();
    const result = await publishWeekToIcu({ athleteId: 0, events: [], apiKey: "x", fetchImpl });
    expect(result).toEqual({ ok: true, published: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sin clave configurada avisa de dónde se saca, y no llama", async () => {
    const fetchImpl = vi.fn();
    const result = await publishWeekToIcu({
      athleteId: 0,
      events: [EVENT],
      apiKey: "   ",
      fetchImpl,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("no-api-key");
    expect(result.message).toContain("Developer Settings");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("en un 429 devuelve cuándo reintentar, no un 'más tarde'", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(response(429, "", { "Retry-After": "120" }));

    const result = await publishWeekToIcu({
      athleteId: 0,
      events: [EVENT],
      apiKey: "clave",
      fetchImpl,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("rate-limited");
    expect(result.retryAfterSeconds).toBe(120);
  });

  it("un error HTTP se devuelve con su cuerpo, no se traga", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(response(403, "athlete has not accepted you as coach"));

    const result = await publishWeekToIcu({
      athleteId: 999,
      events: [EVENT],
      apiKey: "clave",
      fetchImpl,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("http-error");
    expect(result.message).toContain("403");
    expect(result.message).toContain("has not accepted you as coach");
  });

  it("no lanza: un fallo publicando no debe tumbar la pantalla del plan", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(500, "boom"));
    await expect(
      publishWeekToIcu({ athleteId: 0, events: [EVENT], apiKey: "k", fetchImpl }),
    ).resolves.toMatchObject({ ok: false });
  });
});

describe("leerEventosDeIcu", () => {
  it("lee los entrenos de la semana con oldest/newest/category y no lanza en un 500", async () => {
    const { leerEventosDeIcu } = await import("@/lib/publish/icu-client");
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(200, JSON.stringify([{ external_id: "eo-a1", name: "x" }])))
      .mockResolvedValueOnce(response(500, "boom"));
    const ok = await leerEventosDeIcu({ athleteId: "i1", oldest: "2026-10-19", newest: "2026-10-25", apiKey: "k", fetchImpl });
    expect(ok).toEqual({ ok: true, eventos: [{ external_id: "eo-a1", name: "x" }] });
    const url = String(fetchImpl.mock.calls[0]![0]);
    expect(url).toBe("https://intervals.icu/api/v1/athlete/i1/events.json?oldest=2026-10-19&newest=2026-10-25&category=WORKOUT");
    expect(fetchImpl.mock.calls[0]![1].method).toBe("GET");
    const ko = await leerEventosDeIcu({ athleteId: "i1", oldest: "2026-10-19", newest: "2026-10-25", apiKey: "k", fetchImpl });
    expect(ko.ok).toBe(false);
  });

  it("publicar devuelve los eventos que su API respondió, para el estado de cada sesión", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(200, JSON.stringify([{ external_id: "eo-a1" }])));
    const r = await publishWeekToIcu({ athleteId: 1, events: [EVENT], apiKey: "k", fetchImpl });
    expect(r).toEqual({ ok: true, published: 1, eventos: [{ external_id: "eo-a1" }] });
  });
});
