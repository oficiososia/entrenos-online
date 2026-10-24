// ESPEJO de entrenos-atleta/lib/meteo/historico.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { climaDeRespuesta, consultaHistorica, horaEnPunto, leerClimaDeActividad, obtenerClimaHistorico } from "./historico";

const RESPUESTA = {
  hourly: {
    time: ["2026-08-15T09:00", "2026-08-15T10:00"],
    temperature_2m: [27.1, 29.6],
    relative_humidity_2m: [40, 34],
    dew_point_2m: [12.4, 12.0],
    wind_speed_10m: [8.1, 9.4],
    wind_direction_10m: [90, 94],
    wind_gusts_10m: [20.0, 24.5],
    shortwave_radiation: [520, 641],
    direct_radiation: [380, 481],
    diffuse_radiation: [140, 160],
    surface_pressure: [941.5, 941.2],
    cloud_cover: [90, 100],
  },
};

describe("horaEnPunto", () => {
  it("redondea a la hora más cercana, en UTC", () => {
    expect(horaEnPunto("2026-08-15T09:50:00Z")).toBe("2026-08-15T10:00");
    expect(horaEnPunto("2026-08-15T10:20:00+02:00")).toBe("2026-08-15T08:00");
    expect(horaEnPunto("x")).toBeNull();
  });
});

describe("consultaHistorica", () => {
  const ahora = "2026-10-25T12:00:00Z";
  it("lo reciente va a la previsión; lo viejo, al archivo; y la posición redondeada", () => {
    const r = consultaHistorica(40.416823, -3.703556, "2026-10-01T08:10:00Z", ahora, null);
    expect(r.ok && r.api).toBe("forecast");
    expect(r.ok && r.url).toContain("https://api.open-meteo.com/v1/forecast?");
    expect(r.ok && r.url).toContain("latitude=40.42&longitude=-3.70");
    expect(r.ok && r.url).toContain("start_date=2026-10-01&end_date=2026-10-01");
    const v = consultaHistorica(40.4, -3.7, "2025-03-01T08:00:00Z", ahora, null);
    expect(v.ok && v.url).toContain("https://archive-api.open-meteo.com/v1/archive?");
  });

  it("con la clave de la suscripción, el host de cliente y `apikey`", () => {
    const r = consultaHistorica(40.4, -3.7, "2026-10-01T08:00:00Z", ahora, "CLAVE");
    expect(r.ok && r.url).toContain("https://customer-api.open-meteo.com/v1/forecast?");
    expect(r.ok && r.url).toContain("apikey=CLAVE");
  });

  it("lo futuro o ilegible no se pide", () => {
    expect(consultaHistorica(40, -3, "2026-11-01T08:00:00Z", ahora, null).ok).toBe(false);
    expect(consultaHistorica(95, -3, "2026-10-01T08:00:00Z", ahora, null).ok).toBe(false);
  });
});

describe("climaDeRespuesta y leerClimaDeActividad", () => {
  it("toma la hora pedida, calcula el WBGT y vuelve igual de la base", () => {
    const c = climaDeRespuesta(RESPUESTA, "2026-08-15T10:00", 40.4168, -3.7035, "forecast", "2026-10-25T12:00:00Z")!;
    expect(c).toMatchObject({ temperaturaC: 29.6, humedadPct: 34, vientoDirGrados: 94, lat: 40.42, lng: -3.7 });
    expect(c.wbgtC).toBeGreaterThan(20);
    expect(c.wbgtC).toBeLessThan(c.temperaturaC);
    expect(leerClimaDeActividad(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(climaDeRespuesta(RESPUESTA, "2026-08-15T11:00", 40, -3, "forecast", "")).toBeNull();
    expect(leerClimaDeActividad({ v: 1 })).toBeNull();
  });

  it("un error del servicio es un error, no «sin clima»", async () => {
    const mal = (async () => new Response("no", { status: 403 })) as unknown as typeof fetch;
    const r = await obtenerClimaHistorico(40.4, -3.7, "2025-01-01T08:00:00Z", mal);
    expect(r).toEqual({ ok: false, error: "El servicio meteorológico ha respondido 403." });
    const bien = (async () => new Response(JSON.stringify(RESPUESTA), { status: 200 })) as unknown as typeof fetch;
    const r2 = await obtenerClimaHistorico(40.4, -3.7, "2026-08-15T10:00:00Z", bien);
    expect(r2.ok && r2.clima?.temperaturaC).toBe(29.6);
  });
});
