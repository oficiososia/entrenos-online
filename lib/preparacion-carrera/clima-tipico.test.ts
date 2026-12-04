import { describe, expect, it } from "vitest";

import { climaTipicoDeLasRespuestas, consultasDelClimaTipico, FUENTE_DEL_CLIMA_TIPICO } from "./clima-tipico";

/*
 * EL CLIMA TÍPICO DE LA FECHA DE LA CARRERA (3-dic, la media de Sevilla movida al
 * 13-dic sin `clima_tipico`): el archivo de Open-Meteo (ERA5), los mismos días
 * alrededor de la fecha en los años de antes, a las horas de la carrera.
 */

describe("consultasDelClimaTipico: una petición por año, ±7 días de la fecha, en hora de Madrid", () => {
  const q = consultasDelClimaTipico({ lat: 37.3886303, lon: -5.9953403, fecha: "2026-12-13", hoy: "2026-12-03", anios: 3, clave: null });

  it("los años de antes de hoy (el archivo va con días de retraso), del más viejo al más nuevo", () => {
    expect(q.map((x) => x.anio)).toEqual([2023, 2024, 2025]);
  });

  it("el archivo gratuito, coordenadas a 2 decimales, solo las 3 variables y la ventana de ±7 días", () => {
    const u = new URL(q[2]!.url);
    expect(u.origin).toBe("https://archive-api.open-meteo.com");
    expect(u.pathname).toBe("/v1/archive");
    expect(u.searchParams.get("latitude")).toBe("37.39");
    expect(u.searchParams.get("longitude")).toBe("-6.00");
    expect(u.searchParams.get("start_date")).toBe("2025-12-06");
    expect(u.searchParams.get("end_date")).toBe("2025-12-20");
    expect(u.searchParams.get("hourly")).toBe("temperature_2m,relative_humidity_2m,wind_speed_10m");
    expect(u.searchParams.get("timezone")).toBe("Europe/Madrid");
  });

  it("el 29 de febrero, en un año que no lo tiene, cae en el 28", () => {
    const b = consultasDelClimaTipico({ lat: 40, lon: -3, fecha: "2028-02-29", hoy: "2028-01-10", anios: 2, clave: null });
    expect(b.map((x) => new URL(x.url).searchParams.get("start_date"))).toEqual(["2026-02-21", "2027-02-21"]);
  });
});

/** Una respuesta del archivo: `dias` días desde `desde`, 24 h cada uno, con la temperatura que dé `t(h)`. */
function respuesta(desde: string, dias: number, t: (dia: number, h: number) => number, hr = 80, viento = 10) {
  const time: string[] = [];
  const temperature_2m: Array<number | null> = [];
  const relative_humidity_2m: number[] = [];
  const wind_speed_10m: number[] = [];
  const base = Date.parse(`${desde}T00:00:00Z`);
  for (let d = 0; d < dias; d++) {
    const dia = new Date(base + d * 86_400_000).toISOString().slice(0, 10);
    for (let h = 0; h < 24; h++) {
      time.push(`${dia}T${String(h).padStart(2, "0")}:00`);
      temperature_2m.push(t(d, h));
      relative_humidity_2m.push(hr);
      wind_speed_10m.push(viento + (h === 11 ? 6 : 0));
    }
  }
  return { hourly: { time, temperature_2m, relative_humidity_2m, wind_speed_10m } };
}

describe("climaTipicoDeLasRespuestas: la mediana de los días, en la ventana de la carrera", () => {
  const ventana = { fecha: "2026-12-13", hora: "09:00", duracionMin: 150 };

  it("de 09:00 a 11:30 (las horas 9, 10 y 11): mín, máx y media de cada día, y la mediana de todos los días; humedad y viento máximo", () => {
    // Cada día: a las h, 3 + h grados (9 → 12, 11 → 14); el día d suma d % 3 (medianas: +1).
    const r = [respuesta("2024-12-06", 15, (d, h) => 3 + h + (d % 3)), respuesta("2025-12-06", 15, (d, h) => 3 + h + (d % 3))];
    const c = climaTipicoDeLasRespuestas(r, ventana)!;
    expect(c).toMatchObject({ mes: "diciembre", aire_min_c: 13, aire_max_c: 15, aire_medio_c: 14, agua_c: null, humedad_pct: 80, viento_kmh: 16 });
    expect(c.nota).toMatch(/2024–2025/);
    expect(c.nota).toMatch(/09:00 a 11:30/);
    expect(c.nota).toMatch(/no es una previsión/i);
  });

  it("sin horas en la ventana, o con menos de la mitad de los días, nada (nunca un típico inventado)", () => {
    expect(climaTipicoDeLasRespuestas([], ventana)).toBeNull();
    expect(climaTipicoDeLasRespuestas([{ error: true, reason: "x" }], ventana)).toBeNull();
    expect(climaTipicoDeLasRespuestas([respuesta("2025-12-06", 5, () => 10)], ventana)).toBeNull();
    expect(climaTipicoDeLasRespuestas([respuesta("2025-12-06", 15, () => null as unknown as number)], ventana)).toBeNull();
  });

  it("la fuente es la del archivo de Open-Meteo (la licencia CC BY pide citarla)", () => {
    expect(FUENTE_DEL_CLIMA_TIPICO).toMatch(/^https:\/\/open-meteo\.com\//);
  });
});
