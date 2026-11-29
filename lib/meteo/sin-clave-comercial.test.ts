import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { obtenerClimaHistorico } from "./historico";
import { hostOpenMeteo, obtenerPrevisionHoraria } from "./open-meteo";

/**
 * M-6, riesgo aceptado por el dueño el 29-nov (VALIDACION-SALUD-CONSUMO §6.1): sin
 * `OPEN_METEO_API_KEY`, también en producción, se llama al plan GRATUITO, como
 * antes; con la clave, a `customer-*` con `apikey=`. Ningún «sin clave = sin previsión».
 */
describe("Open-Meteo sin la clave comercial", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("el host: el gratuito sin clave, el de la suscripción con ella", () => {
    expect(hostOpenMeteo("api", null)).toBe("https://api.open-meteo.com");
    expect(hostOpenMeteo("archive-api", null)).toBe("https://archive-api.open-meteo.com");
    expect(hostOpenMeteo("api", "k")).toBe("https://customer-api.open-meteo.com");
  });

  it("en producción sin clave, la previsión y el histórico SÍ piden al gratuito (sin apikey)", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("OPEN_METEO_API_KEY", "");
    const red = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", red);
    await obtenerPrevisionHoraria(37.39, -5.99, 24);
    await obtenerClimaHistorico(37.39, -5.99, "2026-11-01T08:00:00Z", red as unknown as typeof fetch);
    const urls = red.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls).toHaveLength(2);
    for (const u of urls) {
      expect(u).toMatch(/^https:\/\/(api|archive-api)\.open-meteo\.com\//);
      expect(u).not.toContain("apikey=");
    }
  });

  it("con la clave, a la suscripción con su apikey", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("OPEN_METEO_API_KEY", "clave-de-prueba");
    const red = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", red);
    await obtenerPrevisionHoraria(37.39, -5.99, 24);
    const u = String((red.mock.calls[0] as unknown[])[0]);
    expect(u).toMatch(/^https:\/\/customer-api\.open-meteo\.com\//);
    expect(u).toContain("apikey=clave-de-prueba");
  });
});
