import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchConTiempos, filasDelContentRange, lineaDePeticion, recursoDeLaUrl } from "./tiempos";

describe("recursoDeLaUrl", () => {
  it("quita host y valores de los filtros, deja las claves", () => {
    expect(
      recursoDeLaUrl(
        "https://x.supabase.co/rest/v1/trainingpeaks_activities?select=id%2Ctss&athlete_id=eq.123&order=start.desc&limit=1000",
      ),
    ).toBe("rest/v1/trainingpeaks_activities?select&athlete_id&order&limit");
  });
  it("sin consulta, la ruta", () => {
    expect(recursoDeLaUrl("https://x.supabase.co/auth/v1/user")).toBe("auth/v1/user");
  });
});

describe("filasDelContentRange", () => {
  it("cuenta el rango", () => {
    expect(filasDelContentRange("0-999/*")).toBe(1000);
    expect(filasDelContentRange("0-0/1")).toBe(1);
    expect(filasDelContentRange("*/0")).toBe(0);
    expect(filasDelContentRange(null)).toBeNull();
  });
});

describe("lineaDePeticion", () => {
  it("una línea con todo", () => {
    expect(
      lineaDePeticion({
        inicio: 1000,
        ms: 12.6,
        metodo: "GET",
        url: "https://x.supabase.co/rest/v1/athletes?select=id",
        estado: 200,
        contentRange: "0-4/*",
      }),
    ).toBe("[perf-sb] inicio=1000 ms=13 GET 200 filas=5 rest/v1/athletes?select");
  });
});

describe("fetchConTiempos", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("apagado sin PERF_SUPABASE=1: el cliente usa su fetch", () => {
    vi.stubEnv("PERF_SUPABASE", "");
    expect(fetchConTiempos()).toBeUndefined();
  });
  it("encendido: devuelve la misma respuesta y escribe la línea", async () => {
    vi.stubEnv("PERF_SUPABASE", "1");
    const respuesta = new Response("[]", { status: 200, headers: { "content-range": "0-1/*" } });
    vi.stubGlobal("fetch", vi.fn(async () => respuesta));
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const f = fetchConTiempos()!;
    const res = await f("https://x.supabase.co/rest/v1/athletes?select=id");
    expect(res).toBe(respuesta);
    expect(log.mock.calls[0]?.[0]).toMatch(/^\[perf-sb\] inicio=\d+ ms=\d+ GET 200 filas=2 rest\/v1\/athletes\?select$/);
    log.mockRestore();
  });
});
