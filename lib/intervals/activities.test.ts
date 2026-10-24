import { describe, expect, it } from "vitest";

import { deActividadIcu, zonasDePotencia, zonasDePulso } from "./activities";
import { compactarStreamsIcu, intervalosComoVueltas } from "./detalle";

/**
 * Nació como copia de `entrenos-atleta/lib/intervals-icu/traida.test.ts`: su
 * actividad entera → nuestras columnas, sus zonas → la forma común
 * `{min, max, time}`, y sus streams e intervalos → los del detalle.
 */
const RAW = {
  id: "i77181234",
  start_date_local: "2026-10-01T07:00:00",
  start_date: "2026-10-01T05:00:00Z",
  type: "Ride",
  name: "Rodaje",
  source: "GARMIN_CONNECT",
  external_id: "garmin-123",
  strava_id: "15500000001",
  distance: 40000,
  moving_time: 4800,
  elapsed_time: 5000,
  average_heartrate: 141.6,
  max_heartrate: 168,
  icu_average_watts: 182,
  icu_weighted_avg_watts: 195,
  icu_joules: 873600,
  icu_training_load: 88,
  icu_intensity: 78.5,
  has_heartrate: true,
  icu_hr_zones: [130, 145, 155, 165, 175],
  icu_hr_zone_times: [600, 2400, 1200, 500, 100],
  icu_ftp: 250,
  icu_power_zones: [55, 75, 90, 105, 120, 150, 999],
  icu_zone_times: [
    { id: "Z1", secs: 300 },
    { id: "Z2", secs: 3000 },
    { id: "Z3", secs: 900 },
    { id: "SS", secs: 400 },
    { id: "Z4", secs: 300 },
  ],
  pace_zone_times: [0, 0, 0],
  skyline_chart_bytes: ["AAAA"],
};

describe("deActividadIcu — la actividad entera", () => {
  it("columnas de siempre, columnas nuevas y la actividad completa en `datos`", () => {
    const t = deActividadIcu(RAW, "ath-1")!;
    expect(t.fila).toMatchObject({
      id: "i77181234",
      athlete_id: "ath-1",
      source: "GARMIN_CONNECT",
      average_heartrate: 142,
      average_watts: 182,
      weighted_average_watts: 195,
      training_load: 88,
      intensity: 78.5,
    });
    // El `strava_id` que trae su API ya no se guarda (Strava se retiró el 24-oct-2026).
    expect("strava_id" in t.extra).toBe(false);
    expect(t.extra.kilojoules).toBe(873.6);
    expect(t.extra.has_heartrate).toBe(true);
    // Todo entra en `datos` menos el gráfico ya pintado.
    expect(t.extra.datos.icu_hr_zones).toEqual(RAW.icu_hr_zones);
    expect("skyline_chart_bytes" in t.extra.datos).toBe(false);
  });

  it("sin id o sin fecha no se guarda a medias", () => {
    expect(deActividadIcu({ ...RAW, id: undefined }, "a")).toBeNull();
    expect(deActividadIcu({ ...RAW, start_date_local: null }, "a")).toBeNull();
  });
});

describe("las zonas, a la forma de las de Strava", () => {
  it("pulso: techos en lpm → {min, max, time}, la última abierta", () => {
    expect(zonasDePulso(RAW)).toEqual([
      { min: 0, max: 130, time: 600 },
      { min: 130, max: 145, time: 2400 },
      { min: 145, max: 155, time: 1200 },
      { min: 155, max: 165, time: 500 },
      { min: 165, max: -1, time: 100 },
    ]);
  });

  it("potencia: % del FTP → vatios; el sweet spot («SS») no es una zona de la escalera", () => {
    const z = zonasDePotencia(RAW)!;
    expect(z).toHaveLength(7);
    expect(z[0]).toEqual({ min: 0, max: 138, time: 300 });
    expect(z[1]).toEqual({ min: 138, max: 188, time: 3000 });
    expect(z[3].time).toBe(300);
    expect(z[6].max).toBe(-1);
    expect(z.reduce((s, b) => s + b.time, 0)).toBe(4500);
  });

  it("sin datos de zonas, null (no ceros inventados)", () => {
    expect(zonasDePulso({})).toBeNull();
    expect(zonasDePotencia({ icu_power_zones: [55, 75] })).toBeNull();
  });
});

describe("el detalle: streams y vueltas como los de Strava", () => {
  it("streams [{type, data}] → compactados a 1 s", () => {
    const c = compactarStreamsIcu([
      { type: "time", data: [0, 1, 2, 3] },
      { type: "watts", data: [100, 200, null, 300] },
      { type: "heartrate", data: [120, 121] }, // longitud distinta: se ignora
    ])!;
    expect(c.bucket_s).toBe(1);
    expect(c.sampled_at_s).toEqual([0, 1, 2, 3]);
    expect(c.watts?.slice(0, 2)).toEqual([100, 200]);
    expect(Number.isNaN(c.watts![2])).toBe(true);
    expect(c.heartrate).toBeUndefined();
  });

  it("sus intervalos → vueltas con lap_index, distance y moving_time", () => {
    const v = intervalosComoVueltas([
      { label: "4x8' Z4", distance: 5000, moving_time: 480, average_watts: 240, type: "WORK", zone: 4 },
      { distance: 1000, moving_time: 240, type: "RECOVERY" },
    ]);
    expect(v[0]).toMatchObject({ lap_index: 1, name: "4x8' Z4", distance: 5000, moving_time: 480, average_watts: 240, tipo_intervals: "WORK", zona_intervals: 4 });
    expect(v[1]).toMatchObject({ lap_index: 2, name: "Intervalo 2" });
  });
});
