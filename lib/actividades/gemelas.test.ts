// ESPEJO de entrenos-atleta/lib/actividades/gemelas.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { fusionar, resolverActividades, type FilaIntervals } from "./fusion";
import { emparejarSubidas, FUENTE_SUBIDA, fundirSubida, laMisma, parecido, sesionQueQueda } from "./gemelas";

const base = (x: Partial<FilaIntervals> = {}): FilaIntervals => ({
  id: "i100",
  athlete_id: "a",
  source: "GARMIN_CONNECT",
  type: "Ride",
  start_date: "2026-12-20T09:00:00+00:00",
  start_date_local: "2026-12-20T10:00:00+00:00",
  moving_time_s: 3600,
  elapsed_time_s: 3720,
  ...x,
});
const subida = (x: Partial<FilaIntervals> = {}) => base({ id: "i8000000000000001", source: FUENTE_SUBIDA, ...x });

describe("parecido — la misma salida por dos caminos", () => {
  it("la misma, idéntica o con las pausas contadas de otra manera", () => {
    expect(parecido(subida(), base())).toBe(0);
    // intervals.icu descuenta 8 minutos de semáforos; el total cuadra.
    expect(parecido(subida(), base({ moving_time_s: 3100 }))).not.toBeNull();
    expect(parecido(subida(), base({ start_date: "2026-12-20T09:03:00+00:00" }))).not.toBeNull();
  });
  it("otro deporte, otra hora u otra duración: no", () => {
    expect(parecido(subida(), base({ type: "Run" }))).toBeNull();
    expect(parecido(subida(), base({ start_date: "2026-12-20T09:06:00+00:00" }))).toBeNull();
    expect(parecido(subida(), base({ moving_time_s: 1800, elapsed_time_s: 1800 }))).toBeNull();
  });
  it("sin deporte en el fichero, vale con cualquiera; aguas abiertas y piscina son nado", () => {
    expect(parecido(subida({ type: "Workout" }), base({ type: "Run" }))).not.toBeNull();
    expect(parecido(subida({ type: null }), base())).not.toBeNull();
    expect(parecido(subida({ type: "OpenWaterSwim" }), base({ type: "Swim" }))).not.toBeNull();
  });
  it("de viaje: manda el instante real, aunque la hora local no coincida", () => {
    expect(parecido(subida({ start_date_local: "2026-12-20T10:00:00" }), base({ start_date_local: "2026-12-20T04:00:00+00:00" }))).toBe(0);
    // Sin instante en una de las dos, la hora local.
    expect(parecido(subida({ start_date: null }), base({ start_date_local: "2026-12-20T04:00:00+00:00" }))).toBeNull();
  });
  it("dos tramos cortos seguidos no son la misma", () => {
    const t = (id: string, min: number) => base({ id, start_date: `2026-12-20T09:0${min}:00Z`, moving_time_s: 240, elapsed_time_s: 240 });
    expect(parecido(t("i1", 0), t("i2", 4))).toBeNull();
  });
  it("sin duración, solo si empezaron casi a la vez", () => {
    const sin = { moving_time_s: null, elapsed_time_s: null };
    expect(parecido(subida(), base({ ...sin, start_date: "2026-12-20T09:01:30Z" }))).not.toBeNull();
    expect(parecido(subida(), base({ ...sin, start_date: "2026-12-20T09:03:00Z" }))).toBeNull();
  });
  it("laMisma elige la más próxima", () => {
    const cerca = base({ id: "i2", start_date: "2026-12-20T09:00:30Z" });
    expect(laMisma(subida(), [base({ start_date: "2026-12-20T09:04:00Z" }), cerca])?.id).toBe("i2");
  });
});

describe("emparejarSubidas", () => {
  it("una con una, y nunca dos importadas ni la de otro atleta", () => {
    expect(emparejarSubidas([base(), base({ id: "i101" })]).size).toBe(0);
    expect(emparejarSubidas([subida(), base({ athlete_id: "b" })]).size).toBe(0);
    const p = emparejarSubidas([subida(), subida({ id: "i8000000000000002", start_date: "2026-12-20T09:01:00Z" }), base()]);
    expect([...p]).toEqual([["i8000000000000001", "i100"]]);
  });
});

describe("fundir", () => {
  it("la sesión: gana la elegida a mano; si no, la de la subida", () => {
    const S = (m: string | null, a = false) => ({ matched_assignment_id: m, manual_pair: a });
    expect(sesionQueQueda(S("x", true), S("y", true))).toEqual({ matched_assignment_id: "x", manual_pair: true });
    expect(sesionQueQueda(S("x"), S("y", true))).toEqual({ matched_assignment_id: "y", manual_pair: true });
    expect(sesionQueQueda(S("x"), S("y"))).toEqual({ matched_assignment_id: "y", manual_pair: false });
    expect(sesionQueQueda(S("x"), S(null))).toEqual({ matched_assignment_id: "x", manual_pair: false });
    // La descasó a mano en la importada: sigue descasada.
    expect(sesionQueQueda(S(null, true), S("y"))).toEqual({ matched_assignment_id: null, manual_pair: true });
  });

  it("manda la importada; la subida rellena huecos, y la carga entera o nada", () => {
    const f = fundirSubida(
      base({ name: "Vuelta por el Iregua", average_watts: 180, tss: null }),
      subida({ name: "Bici · 20 dic", average_watts: 200, max_watts: 700, tss: 71, if_factor: 0.84, description: "Con viento" }),
    );
    expect(f).toMatchObject({ id: "i100", source: "GARMIN_CONNECT", name: "Vuelta por el Iregua", average_watts: 180, max_watts: 700, tss: 71, if_factor: 0.84, description: "Con viento", subida_id: "i8000000000000001" });
    expect(fundirSubida(base({ tss: 60, if_factor: null }), subida({ tss: 71, if_factor: 0.84 }))).toMatchObject({ tss: 60, if_factor: null });
  });

  it("el recorrido de la subida, si la importada no lo trae", () => {
    const s = (lat?: number[]) => ({ bucket_s: 1, sampled_at_s: [0, 1], ...(lat ? { lat, lng: lat } : {}) });
    const f = fundirSubida(base({ detalle: { streams: s(), laps: [{ a: 1 }] } }), subida({ detalle: { streams: s([42, 42]), laps: [{ b: 1 }] } }));
    expect(f.detalle?.streams?.lat).toEqual([42, 42]);
    expect(f.detalle?.laps).toEqual([{ a: 1 }]);
  });

  it("en las listas sale UNA, con el id de la importada; sin gemela, la subida va sola", () => {
    const una = resolverActividades([subida({ matched_assignment_id: "s1", tss: 70 }), base()]);
    expect(una).toHaveLength(1);
    expect(una[0]).toMatchObject({ id: "i100", intervals_id: "i100", subida_id: "i8000000000000001", matched_assignment_id: "s1", tss: 70 });
    const dos = resolverActividades([subida(), base({ start_date: "2026-12-20T17:00:00Z", start_date_local: "2026-12-20T18:00:00Z" })]);
    expect(dos).toHaveLength(2);
    expect("subida_id" in fusionar({ intervals: base() })).toBe(false);
  });
});
