import { describe, expect, it } from "vitest";

import { amanecerYPuesta, desfaseMin, fmtDiferencia, horaLocal, luzDeLaCarrera, zonaHoraria } from "./luz";

/** Minutos entre dos HH:MM. */
const dif = (a: string | null, b: string) => {
  const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  return Math.abs(m(a!) - m(b));
};

/*
 * Valores conocidos: las tablas de timeanddate.com (cálculo propio de la
 * USNO/NOAA, hora local), consultadas el 28-nov-2026:
 *   · Sevilla, 21-feb-2027: sale 8:06, se pone 19:09;
 *   · Arrecife (Lanzarote), 2-oct-2027: sale 7:47, se pone 19:39;
 *   · Barcelona, 3-oct-2027: sale 7:49, se pone 19:30.
 * Tolerancia: 2 min (la ciudad de la tabla y el punto exacto no coinciden).
 */
describe("amanecer y puesta (NOAA) contra las tablas publicadas", () => {
  it.each([
    ["Sevilla", "2027-02-21", 37.3891, -5.9845, "Europe/Madrid", "08:06", "19:09"],
    ["Arrecife", "2027-10-02", 28.963, -13.5477, "Atlantic/Canary", "07:47", "19:39"],
    ["Barcelona", "2027-10-03", 41.3874, 2.1686, "Europe/Madrid", "07:49", "19:30"],
  ])("%s", (_n, fecha, lat, lon, zona, sale, sePone) => {
    const { amanecer, puesta } = amanecerYPuesta(fecha, lat, lon);
    expect(dif(horaLocal(zona, amanecer!), sale)).toBeLessThanOrEqual(2);
    expect(dif(horaLocal(zona, puesta!), sePone)).toBeLessThanOrEqual(2);
  });

  it("sin amanecer en la noche polar", () => {
    expect(amanecerYPuesta("2027-12-21", 78.22, 15.65).amanecer).toBeNull();
  });
});

describe("zona horaria y diferencia con la península", () => {
  it("España: Canarias aparte; Portugal por islas; un país sin zona conocida, null", () => {
    expect(zonaHoraria("España", 28.92, -13.67)).toBe("Atlantic/Canary");
    expect(zonaHoraria("España", 41.6, 2.6)).toBe("Europe/Madrid");
    expect(zonaHoraria("Portugal", 32.65, -16.9)).toBe("Atlantic/Madeira");
    expect(zonaHoraria("Francia", 43.7, 7.26)).toBe("Europe/Paris");
    expect(zonaHoraria("Estados Unidos", 21.3, -157.8)).toBeNull();
  });

  it("el horario de verano cuenta", () => {
    expect(desfaseMin("Europe/Madrid", Date.UTC(2027, 1, 21, 12))).toBe(60);
    expect(desfaseMin("Europe/Madrid", Date.UTC(2027, 9, 3, 12))).toBe(120);
    expect(desfaseMin("Atlantic/Canary", Date.UTC(2027, 9, 3, 12))).toBe(60);
  });

  it("Lanzarote va una hora menos; se pinta «−1 h»", () => {
    const l = luzDeLaCarrera({ fecha: "2027-10-02", pais: "España", salida: null, sede: { lat: 28.92, lon: -13.67 }, hora_salida: "07:00", duracion_min: null });
    expect(l?.diferencia_peninsula_min).toBe(-60);
    expect(fmtDiferencia(l!.diferencia_peninsula_min!)).toBe("−1 h");
  });
});

describe("luzDeLaCarrera", () => {
  it("un IRONMAN largo acaba de noche; la salida antes del amanecer se marca", () => {
    const l = luzDeLaCarrera({
      fecha: "2027-10-03",
      pais: "España",
      salida: { lat: 41.61, lon: 2.65 },
      sede: { lat: 41.6, lon: 2.6 },
      hora_salida: "07:30",
      duracion_min: { min: 700, max: 780 },
    })!;
    expect(l.punto).toBe("salida");
    expect(l.diferencia_peninsula_min).toBeNull();
    expect(l.salida_antes_del_amanecer).toBe(true);
    expect(l.llegada_desde).toBe("19:10");
    expect(l.llegada_hasta).toBe("20:30");
    expect(l.llegada_despues_de_la_puesta).toBe(true);
  });

  it("sin coordenadas o sin fecha, nada; sin hora de salida, sin llegada", () => {
    expect(luzDeLaCarrera({ fecha: "2027-02-21", pais: "España", salida: null, sede: { lat: null, lon: null }, hora_salida: "08:30", duracion_min: null })).toBeNull();
    expect(luzDeLaCarrera({ fecha: null, pais: "España", salida: null, sede: { lat: 37.4, lon: -6 }, hora_salida: "08:30", duracion_min: null })).toBeNull();
    const l = luzDeLaCarrera({ fecha: "2027-02-21", pais: "España", salida: null, sede: { lat: 37.4, lon: -6 }, hora_salida: null, duracion_min: { min: 200, max: 220 } })!;
    expect(l.llegada_hasta).toBeNull();
    expect(l.salida_antes_del_amanecer).toBeNull();
    expect(l.punto).toBe("sede");
  });

  it("un IRONMAN cuya llegada más lenta pasa de medianoche: llega de noche, con la primera hora y sin la última", () => {
    const l = luzDeLaCarrera({ fecha: "2027-10-03", pais: "España", salida: null, sede: { lat: 41.6, lon: 2.6 }, hora_salida: "07:00", duracion_min: { min: 900, max: 1100 } })!;
    expect(l.llegada_desde).toBe("22:00");
    expect(l.llegada_hasta).toBeNull();
    expect(l.llegada_despues_de_la_puesta).toBe(true);
    // Si hasta la más rápida pasa de medianoche, tampoco hay primera hora (no es «las 01:10» del mismo día).
    const t = luzDeLaCarrera({ fecha: "2027-10-03", pais: "España", salida: null, sede: { lat: 41.6, lon: 2.6 }, hora_salida: "07:00", duracion_min: { min: 1100, max: 1200 } })!;
    expect(t.llegada_desde).toBeNull();
    expect(t.llegada_despues_de_la_puesta).toBe(true);
  });
});
