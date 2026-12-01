import { describe, expect, it } from "vitest";

import type { HoraDelClima } from "./modelo";
import { horasDeLaVentana, resumenDeLasHoras, ventanaDeLaPersona, ventanaDelTiempo } from "./ventana-del-tiempo";

describe("ventanaDelTiempo", () => {
  it("sin oleadas: la salida y la duración, tal cual", () => {
    expect(ventanaDelTiempo({ hora_salida: "08:30", logistica: null }, 240)).toEqual({ hora: "08:30", duracionMin: 240 });
    expect(ventanaDelTiempo({ hora_salida: null }, null)).toEqual({ hora: null, duracionMin: null });
  });

  it("por oleadas (Valencia: nueve, de 08:15 a 09:35): de la primera a la llegada típica de la última", () => {
    const oleadas = ["08:15", "08:25", "08:35", "08:45", "08:55", "09:05", "09:15", "09:25", "09:35"].map((hora) => ({ hora }));
    expect(ventanaDelTiempo({ hora_salida: "08:15", logistica: { cajones: { oleadas } } }, 270)).toEqual({ hora: "08:15", duracionMin: 350 });
    // Sin duración, la de siempre (240) más lo que va de la primera a la última.
    expect(ventanaDelTiempo({ hora_salida: "08:15", logistica: { cajones: { oleadas } } }, null)).toEqual({ hora: "08:15", duracionMin: 320 });
  });
});

/** La previsión de Valencia que trae la v5 de Carla (de la primera salida a la última llegada típica). */
const MANANA: HoraDelClima[] = [
  ["08:00", 10.1, 5, 11, 84],
  ["09:00", 10.5, 6, 11, 81],
  ["10:00", 11.2, 5, 11, 78],
  ["11:00", 12.6, 6, 32, 74],
  ["12:00", 14.3, 11, 32, 70],
  ["13:00", 15.5, 15, 32, 68],
  ["14:00", 16, 17, 35, 67],
].map(([hora, temp_c, viento_kmh, racha_kmh, humedad_pct]) => ({
  hora: hora as string,
  temp_c: temp_c as number,
  sensacion_c: null,
  humedad_pct: humedad_pct as number,
  viento_kmh: viento_kmh as number,
  racha_kmh: racha_kmh as number,
  viento_dir: 50,
  lluvia_mm: 0,
  lluvia_prob: 15,
}));

/** Carla: oleada 8 (09:25) y 3:55:12–4:04:48. */
const CARLA = { salida: { hora: "09:25", oleada: { n: 8 } }, ritmo: { tiempo_s: { rapido: 14112, lento: 14688 } } };

describe("la ventana de UNA persona (juicio 30-nov, el A4 de Carla)", () => {
  it("de SU salida a SU llegada con el tiempo más lento; la media, para el viento", () => {
    expect(ventanaDeLaPersona(CARLA)).toEqual({ salida: "09:25", llegada: "13:30", duracion_min: 240, oleada: 8 });
    expect(ventanaDeLaPersona({ ...CARLA, ritmo: { tiempo_s: null } })).toBeNull();
    expect(ventanaDeLaPersona({ salida: { hora: null }, ritmo: CARLA.ritmo })).toBeNull();
    expect(ventanaDeLaPersona(null)).toBeNull();
  });

  it("sus horas: de la de su salida (en punto) a la de su llegada; ni las 08:00 ni las 14:00", () => {
    const v = ventanaDeLaPersona(CARLA);
    expect(horasDeLaVentana(MANANA, v).map((h) => h.hora)).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00"]);
    // Sin ventana, la mañana entera; sin horas, nada.
    expect(horasDeLaVentana(MANANA, null)).toHaveLength(7);
    expect(horasDeLaVentana(null, v)).toEqual([]);
  });

  it("el resumen de SUS horas (el recuadro): no el de la mañana entera (17 km/h y 84 % eran de las 14:00 y las 08:00)", () => {
    const r = resumenDeLasHoras(horasDeLaVentana(MANANA, ventanaDeLaPersona(CARLA)))!;
    expect(r).toEqual({ aire_min_c: 10.5, aire_max_c: 15.5, viento_max_kmh: 15, racha_max_kmh: 32, humedad_min_pct: 68, humedad_max_pct: 81 });
    expect(resumenDeLasHoras([])).toBeNull();
  });
});
