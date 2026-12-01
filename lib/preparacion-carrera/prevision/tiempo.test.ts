import { describe, expect, it } from "vitest";

import type { ClimaDelInforme, HoraDelClima } from "../modelo";

import { filasDelTiempo, MARGEN_DE_LLEGADA_MIN, tiempoDeLaVentana, ventanaParaPedir } from "./tiempo";

const hora = (h: string, t: number, extra: Partial<HoraDelClima> = {}): HoraDelClima => ({
  hora: h,
  temp_c: t,
  sensacion_c: t - 1,
  humedad_pct: 70,
  viento_kmh: 10,
  racha_kmh: 20,
  viento_dir: 90,
  lluvia_mm: 0,
  lluvia_prob: 10,
  ...extra,
});

const PREVISION: ClimaDelInforme = {
  origen: "prevision",
  aire_max_c: 22,
  aire_min_c: 11,
  agua_c: null,
  humedad_pct: 70,
  viento_kmh: 25,
  wbgt_c: 19.5,
  consultado_at: "2026-12-04T05:45:00Z",
  fuente: "Open-Meteo",
  horas: [hora("08:00", 11), hora("09:00", 13, { lluvia_mm: 0.4, lluvia_prob: 40 }), hora("10:00", 15, { viento_kmh: 18, racha_kmh: 31 }), hora("11:00", 18, { lluvia_mm: 1.2 }), hora("12:00", 20), hora("13:00", 22, { viento_kmh: 25 })],
};

const TIPICO: ClimaDelInforme = { origen: "tipico", aire_max_c: 17, aire_min_c: 8, agua_c: null, humedad_pct: 65, viento_kmh: 12, wbgt_c: 14, consultado_at: null, fuente: "AEMET" };

const VENTANA = { salida: "08:35", llegada: "11:50", duracion_min: 180, oleada: 3 };

describe("ventanaParaPedir", () => {
  it("con su ventana: de su salida a su llegada más lenta, más el margen", () => {
    expect(ventanaParaPedir(VENTANA, { hora_salida: "08:15" }, null)).toEqual({ hora: "08:35", duracionMin: 195 + MARGEN_DE_LLEGADA_MIN });
  });
  it("sin ventana (la guía), la de la carrera: de la primera salida a la última llegada", () => {
    const c = { hora_salida: "08:15", logistica: { cajones: { oleadas: [{ hora: "08:15" }, { hora: "09:35" }] } } };
    expect(ventanaParaPedir(null, c, null)).toEqual({ hora: "08:15", duracionMin: 240 + 80 });
  });
});

describe("tiempoDeLaVentana", () => {
  it("con horas: solo las suyas (de las 8:00 a su llegada)", () => {
    const t = tiempoDeLaVentana(PREVISION, VENTANA)!;
    expect(t).toMatchObject({ horas: 4, aire_min_c: 11, aire_max_c: 18, sensacion_max_c: 17, viento_max_kmh: 18, racha_max_kmh: 31, lluvia_mm: 1.6, lluvia_prob_max: 40, wbgt_c: 19.5 });
  });
  it("sin ventana, todas las horas", () => {
    expect(tiempoDeLaVentana(PREVISION, null)).toMatchObject({ horas: 6, aire_max_c: 22, viento_max_kmh: 25 });
  });
  it("lo típico (sin horas): los agregados, sin sensación ni lluvia", () => {
    expect(tiempoDeLaVentana(TIPICO, VENTANA)).toEqual({
      horas: 0,
      aire_min_c: 8,
      aire_max_c: 17,
      sensacion_max_c: null,
      viento_max_kmh: 12,
      racha_max_kmh: null,
      lluvia_mm: null,
      lluvia_prob_max: null,
      humedad_max_pct: 65,
      wbgt_c: 14,
    });
    expect(tiempoDeLaVentana(null, VENTANA)).toBeNull();
  });
});

describe("filasDelTiempo", () => {
  it("antes → ahora, con «cambia» solo si los dos existen y se mueven su umbral", () => {
    const f = filasDelTiempo(tiempoDeLaVentana(TIPICO, VENTANA), tiempoDeLaVentana(PREVISION, VENTANA));
    const de = (k: string) => f.find((x) => x.clave === k)!;
    expect(de("aire")).toMatchObject({ antes: 17, ahora: 18, antes_min: 8, ahora_min: 11, cambia: true });
    expect(de("wbgt")).toMatchObject({ antes: 14, ahora: 19.5, cambia: true });
    expect(de("viento")).toMatchObject({ antes: 12, ahora: 18, cambia: true });
    // Lo típico no tiene sensación ni lluvia: se enseña, pero no es «un cambio».
    expect(de("sensacion")).toMatchObject({ antes: null, ahora: 17, cambia: false });
    expect(de("lluvia")).toMatchObject({ antes: null, ahora: 1.6, cambia: false });
    expect(f.map((x) => x.clave)).toEqual(["aire", "sensacion", "wbgt", "viento", "racha", "lluvia", "lluvia_prob", "humedad"]);
  });
  it("por debajo del umbral no cambia; sin nada, sin fila", () => {
    const a = tiempoDeLaVentana(PREVISION, VENTANA)!;
    const b = { ...a, aire_max_c: 18.6, viento_max_kmh: 21, racha_max_kmh: null };
    const f = filasDelTiempo(a, b);
    expect(f.every((x) => !x.cambia)).toBe(true);
    expect(f.find((x) => x.clave === "racha")).toMatchObject({ antes: 31, ahora: null, cambia: false });
    expect(filasDelTiempo(null, null)).toEqual([]);
  });
});
