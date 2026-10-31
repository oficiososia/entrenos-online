// ESPEJO de entrenos-atleta/lib/meteo/open-meteo.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { calcularVentana, mapearRespuesta, redondearCoordenada } from "./open-meteo";

describe("redondearCoordenada", () => {
  it("redondea a 2 decimales", () => {
    expect(redondearCoordenada(40.416823)).toBe(40.42);
    expect(redondearCoordenada(-3.703556)).toBe(-3.7);
  });

  it("dos vecinos comparten la misma coordenada redondeada — misma URL, misma caché", () => {
    expect(redondearCoordenada(40.4168)).toBe(redondearCoordenada(40.4171));
  });
});

describe("mapearRespuesta", () => {
  const capturadoEn = "2026-08-15T10:00:00.000Z";

  it("mapea una respuesta real de Open-Meteo (forma verificada en vivo el 2026-08-15)", () => {
    const json = {
      hourly: {
        time: ["2026-08-15T10:00", "2026-08-15T11:00"],
        temperature_2m: [29.6, 31.3],
        relative_humidity_2m: [34, 32],
        dew_point_2m: [12.0, 12.6],
        wind_speed_10m: [9.4, 7.6],
        wind_direction_10m: [94, 93],
        wind_gusts_10m: [24.5, 24.8],
        shortwave_radiation: [641.0, 724.0],
        direct_radiation: [481.0, 488.0],
        diffuse_radiation: [160.0, 236.0],
        surface_pressure: [941.2, 940.9],
        cloud_cover: [100, 72],
      },
    };

    const mapeado = mapearRespuesta(json, capturadoEn);
    expect(mapeado).not.toBeNull();
    expect(mapeado!.horas).toEqual(["2026-08-15T10:00", "2026-08-15T11:00"]);
    expect(mapeado!.condiciones).toHaveLength(2);
    expect(mapeado!.condiciones[0]).toMatchObject({
      temperaturaC: 29.6,
      humedadPct: 34,
      puntoRocioC: 12.0,
      vientoKmh: 9.4,
      vientoDirGrados: 94,
      rachaKmh: 24.5,
      radiacionGlobalWm2: 641,
      radiacionDirectaWm2: 481,
      radiacionDifusaWm2: 160,
      presionHpa: 941.2,
      nubosidadPct: 100,
      capturadoEn,
    });
  });

  it("descarta una hora con un dato base ausente en vez de rellenar con 0", () => {
    const json = {
      hourly: {
        time: ["2026-08-15T10:00", "2026-08-15T11:00"],
        temperature_2m: [29.6, null],
        relative_humidity_2m: [34, 32],
        dew_point_2m: [12.0, 12.6],
        wind_speed_10m: [9.4, 7.6],
        wind_direction_10m: [94, 93],
        surface_pressure: [941.2, 940.9],
      },
    };
    const mapeado = mapearRespuesta(json, capturadoEn);
    expect(mapeado!.condiciones).toHaveLength(1);
    expect(mapeado!.horas).toEqual(["2026-08-15T10:00"]);
  });

  it("radiación/nubosidad/racha ausentes quedan en null, no en 0 ni descartan la hora", () => {
    const json = {
      hourly: {
        time: ["2026-08-15T10:00"],
        temperature_2m: [10],
        relative_humidity_2m: [50],
        dew_point_2m: [2],
        wind_speed_10m: [5],
        wind_direction_10m: [180],
        surface_pressure: [1000],
        // sin shortwave_radiation, direct_radiation, diffuse_radiation, cloud_cover, wind_gusts_10m
      },
    };
    const mapeado = mapearRespuesta(json, capturadoEn);
    expect(mapeado!.condiciones[0].radiacionGlobalWm2).toBeNull();
    expect(mapeado!.condiciones[0].radiacionDirectaWm2).toBeNull();
    expect(mapeado!.condiciones[0].radiacionDifusaWm2).toBeNull();
    expect(mapeado!.condiciones[0].nubosidadPct).toBeNull();
    expect(mapeado!.condiciones[0].rachaKmh).toBeNull();
    expect(mapeado!.condiciones[0].precipitacionMm).toBeNull();
    expect(mapeado!.condiciones[0].probPrecipitacionPct).toBeNull();
    expect(mapeado!.condiciones[0].codigoTiempo).toBeNull();
  });

  it("lee la lluvia y el código del tiempo (2026-10-31)", () => {
    const json = {
      hourly: {
        time: ["2026-11-02T10:00"],
        temperature_2m: [12],
        relative_humidity_2m: [80],
        dew_point_2m: [8],
        wind_speed_10m: [10],
        wind_direction_10m: [270],
        surface_pressure: [940],
        precipitation: [0.4],
        precipitation_probability: [65],
        weather_code: [61],
      },
    };
    const c = mapearRespuesta(json, capturadoEn)!.condiciones[0];
    expect(c).toMatchObject({ precipitacionMm: 0.4, probPrecipitacionPct: 65, codigoTiempo: 61 });
  });

  it("una respuesta sin `hourly` o con forma inesperada es un fallo, no una lista vacía", () => {
    expect(mapearRespuesta({}, capturadoEn)).toBeNull();
    expect(mapearRespuesta({ hourly: {} }, capturadoEn)).toBeNull();
    expect(mapearRespuesta(null, capturadoEn)).toBeNull();
    expect(mapearRespuesta("no es json", capturadoEn)).toBeNull();
  });
});

describe("calcularVentana", () => {
  const ahora = "2026-08-15T10:00:00.000Z";

  it("instante futuro: solo forecast_hours, sin past_hours", () => {
    const r = calcularVentana(ahora, "2026-08-15T15:30:00.000Z"); // +5,5 h
    expect(r).toMatchObject({ ok: true, pastHours: 0 });
    if (r.ok) expect(r.forecastHours).toBeGreaterThanOrEqual(6);
  });

  it("instante pasado (dentro de 92 días): solo past_hours", () => {
    const r = calcularVentana(ahora, "2026-08-14T10:00:00.000Z"); // -24 h
    expect(r).toMatchObject({ ok: true, forecastHours: 1 });
    if (r.ok) expect(r.pastHours).toBeGreaterThanOrEqual(24);
  });

  it("instante a más de 16 días vista: fuera de rango, con motivo explícito", () => {
    const r = calcularVentana(ahora, "2026-09-15T10:00:00.000Z"); // +31 días
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/16 d[ií]as/);
  });

  it("instante a más de 92 días en el pasado: fuera de rango y menciona la API Histórica", () => {
    const r = calcularVentana(ahora, "2026-01-01T10:00:00.000Z"); // ~227 días atrás
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/92 d[ií]as|Hist[oó]rica/);
  });

  it("fecha ilegible es un fallo explícito, no un NaN silencioso", () => {
    const r = calcularVentana(ahora, "no-es-una-fecha");
    expect(r.ok).toBe(false);
  });
});
