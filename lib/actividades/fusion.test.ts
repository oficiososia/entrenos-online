import { describe, expect, it } from "vitest";

import { cargaDiaria, computeTSS } from "@/lib/strava/metrics";
import {
  agruparFuentes,
  deporteComoStrava,
  detectarGemelas,
  entradaTss,
  etiquetaOrigen,
  familiaDeporte,
  fusionar,
  pareceLaMisma,
  resolverActividades,
  type FilaIntervals,
  type FilaStrava,
} from "./fusion";
import { TOLERANCIA_INICIO_MIN } from "./reglas";

const ATLETA = "a1";

const strava = (over: Partial<FilaStrava> = {}): FilaStrava => ({
  id: 999,
  athlete_id: ATLETA,
  start_date_local: "2026-08-20T07:00:00Z",
  sport_type: "Ride",
  moving_time_s: 3600,
  distance_m: 30000,
  tss: null,
  matched_assignment_id: null,
  manual_pair: false,
  ...over,
});

const icu = (over: Partial<FilaIntervals> = {}): FilaIntervals => ({
  id: "i1",
  athlete_id: ATLETA,
  source: "GARMIN_CONNECT",
  external_id: null,
  start_date_local: "2026-08-20T07:00:00",
  type: "Ride",
  moving_time_s: 3600,
  distance_m: 30000,
  matched_strava_id: null,
  matched_assignment_id: null,
  ...over,
});

const UMBRALES = {
  ftpWatts: 250,
  thresholdHr: 170,
  maxHr: 190,
  thresholdPaceSPerKm: 270,
  cssSwimSPer100m: 95,
};

describe("familiaDeporte y deporteComoStrava", () => {
  it("reduce las variantes de cada plataforma a la familia", () => {
    expect(familiaDeporte("VirtualRide")).toBe("ride");
    expect(familiaDeporte("TrailRun")).toBe("run");
    expect(familiaDeporte("OpenWaterSwim")).toBe("swim");
    expect(familiaDeporte(null)).toBeNull();
  });

  it("traduce los tipos que intervals.icu tiene y Strava no", () => {
    expect(deporteComoStrava("OpenWaterSwim")).toBe("Swim");
    expect(deporteComoStrava("TrackRide")).toBe("Ride");
    expect(deporteComoStrava("Run")).toBe("Run");
  });
});

describe("detección: ¿es la misma sesión?", () => {
  const c = (startLocal: string, movingTimeS: number | null, type: string | null) => ({
    startLocal,
    movingTimeS,
    type,
  });

  it("misma hora, mismo deporte y misma duración → la misma", () => {
    expect(pareceLaMisma(c("2026-08-20T07:00:00", 3600, "Ride"), c("2026-08-20T07:04:00Z", 3500, "VirtualRide"))).toBe(true);
  });

  it(`más de ${TOLERANCIA_INICIO_MIN} min de separación → dos sesiones`, () => {
    expect(pareceLaMisma(c("2026-08-20T07:00:00", 3600, "Ride"), c("2026-08-20T07:30:00", 3600, "Ride"))).toBe(false);
  });

  it("deporte distinto → dos sesiones (un ladrillo bici + carrera)", () => {
    expect(pareceLaMisma(c("2026-08-20T07:00:00", 3600, "Ride"), c("2026-08-20T07:05:00", 3600, "Run"))).toBe(false);
  });

  it("duración más de un 10% distinta → dos sesiones", () => {
    expect(pareceLaMisma(c("2026-08-20T07:00:00", 3600, "Ride"), c("2026-08-20T07:00:00", 3000, "Ride"))).toBe(false);
  });

  it("sin deporte en una no se descarta por eso", () => {
    expect(pareceLaMisma(c("2026-08-20T07:00:00", 3600, null), c("2026-08-20T07:00:00", 3600, "Ride"))).toBe(true);
  });

  it("el enlace guardado manda aunque las horas no casen", () => {
    const m = detectarGemelas([icu({ matched_strava_id: 5, start_date_local: "2026-08-21T10:00:00" })], [strava({ id: 5 })]);
    expect(m.get("i1")).toBe(5);
  });

  it("el id exacto (intervals.icu la importó de Strava) casa sin mirar horas", () => {
    const m = detectarGemelas(
      [icu({ source: "STRAVA", external_id: "77", start_date_local: "2026-08-21T10:00:00" })],
      [strava({ id: 77 })],
    );
    expect(m.get("i1")).toBe(77);
  });

  it("una de Strava se empareja UNA sola vez (doble sesión el mismo día)", () => {
    const m = detectarGemelas(
      [icu({ id: "iA", start_date_local: "2026-08-20T07:00:00" }), icu({ id: "iB", start_date_local: "2026-08-20T07:10:00" })],
      [strava({ id: 1, start_date_local: "2026-08-20T07:08:00Z" })],
    );
    // Gana la más cercana (iB, a 2 min); iA se queda sola.
    expect(m.get("iB")).toBe(1);
    expect(m.get("iA")).toBeNull();
  });

  it("enlazada con una de Strava que no está en el lote → «fuera», no es actividad", () => {
    expect(detectarGemelas([icu({ matched_strava_id: 404 })], []).get("i1")).toBe("fuera");
    expect(agruparFuentes([], [icu({ matched_strava_id: 404 })])).toHaveLength(0);
  });
});

describe("fusión", () => {
  it("misma sesión en las dos fuentes → UNA actividad, con el id de Strava", () => {
    const acts = resolverActividades([strava({ id: 42 })], [icu({ start_date_local: "2026-08-20T07:03:00" })]);
    expect(acts).toHaveLength(1);
    expect(acts[0].id).toBe("42");
    expect(acts[0].strava_id).toBe(42);
    expect(acts[0].intervals_id).toBe("i1");
    expect(acts[0].fuentes).toEqual(["strava", "intervals"]);
  });

  it("solo intervals.icu → cuenta: es una actividad con su id", () => {
    const acts = resolverActividades([], [icu({ id: "i9", type: "OpenWaterSwim" })]);
    expect(acts).toHaveLength(1);
    expect(acts[0].id).toBe("i9");
    expect(acts[0].sport_type).toBe("Swim");
    expect(acts[0].fuentes).toEqual(["intervals"]);
    expect(acts[0].origen).toBe("GARMIN_CONNECT");
  });

  it("pulso solo en intervals.icu → se toma de allí", () => {
    const a = fusionar({ strava: strava({ average_heartrate: null }), intervals: icu({ average_heartrate: 142, max_heartrate: 171 }) });
    expect(a.average_heartrate).toBe(142);
    expect(a.max_heartrate).toBe(171);
    expect(a.has_heartrate).toBe(true);
    expect(a.procedencia.average_heartrate).toBe("intervals");
  });

  it("pulso solo en Strava → se toma de allí", () => {
    const a = fusionar({ strava: strava({ average_heartrate: 150 }), intervals: icu({ average_heartrate: null }) });
    expect(a.average_heartrate).toBe(150);
    expect(a.procedencia.average_heartrate).toBe("strava");
  });

  it("lo medido manda intervals.icu; el nombre, Strava", () => {
    const a = fusionar({
      strava: strava({ average_watts: 200, name: "Rodaje con Ana" }),
      intervals: icu({ average_watts: 205, name: "Morning Ride" }),
    });
    expect(a.average_watts).toBe(205);
    expect(a.procedencia.average_watts).toBe("intervals");
    expect(a.name).toBe("Rodaje con Ana");
    expect(a.procedencia.name).toBe("strava");
  });

  it("el detalle se funde campo a campo: zonas de intervals, mejores esfuerzos de Strava", () => {
    const zonas = [{ min: 0, max: 130, time: 600 }];
    const esfuerzos = [{ name: "1k", distance: 1000, moving_time: 240 }];
    const a = fusionar({
      strava: strava({ detalle: { hr_zone_buckets: null, best_efforts: esfuerzos } }),
      intervals: icu({ detalle: { hr_zone_buckets: zonas } }),
    });
    expect(a.detalle?.hr_zone_buckets).toEqual(zonas);
    expect(a.detalle?.best_efforts).toEqual(esfuerzos);
    expect(a.procedencia.hr_zone_buckets).toBe("intervals");
    expect(a.procedencia.best_efforts).toBe("strava");
  });

  it("sin detalle pedido, `detalle: null`", () => {
    expect(fusionar({ strava: strava(), intervals: null }).detalle).toBeNull();
  });

  it("el emparejado con el plan sale de la fila que lo tenga", () => {
    const a = fusionar({ strava: strava({ matched_assignment_id: null }), intervals: icu({ matched_assignment_id: "wa1", manual_pair: true }) });
    expect(a.matched_assignment_id).toBe("wa1");
    expect(a.manual_pair).toBe(true);
  });

  it("solo_strava: Strava sola, o intervals.icu reenviando lo de Strava", () => {
    expect(fusionar({ strava: strava(), intervals: null }).solo_strava).toBe(true);
    expect(fusionar({ strava: strava(), intervals: icu({ source: "STRAVA" }) }).solo_strava).toBe(true);
    expect(fusionar({ strava: strava(), intervals: icu({ source: "COROS" }) }).solo_strava).toBe(false);
  });

  it("etiqueta discreta del origen", () => {
    expect(etiquetaOrigen({ fuentes: ["strava"], origen: "STRAVA" })).toBe("Strava");
    expect(etiquetaOrigen({ fuentes: ["intervals"], origen: "GARMIN_CONNECT" })).toBe("intervals.icu (Garmin)");
    expect(etiquetaOrigen({ fuentes: ["strava", "intervals"], origen: "COROS" })).toBe("Strava + intervals.icu (COROS)");
  });
});

describe("el TSS de la actividad", () => {
  it("el NUESTRO de la representante manda sobre la carga de intervals.icu", () => {
    const a = fusionar({ strava: strava({ tss: 55, if_factor: 0.7 }), intervals: icu({ training_load: 80 }) });
    expect(a.tss).toBe(55);
    expect(a.tss_procedencia).toBe("propio");
    expect(a.carga_intervals).toBe(80);
  });

  it("sin TSS propio, la carga de intervals.icu (una actividad solo de intervals cuenta)", () => {
    const a = fusionar({ strava: null, intervals: icu({ training_load: 64, intensity: 82.5 }) });
    expect(a.tss).toBe(64);
    expect(a.if_factor).toBe(0.825);
    expect(a.tss_procedencia).toBe("intervals");
  });

  it("sin nada, null", () => {
    expect(fusionar({ strava: strava(), intervals: null }).tss).toBeNull();
  });

  it("el hrTSS sale con el pulso que solo trae intervals.icu", () => {
    const a = fusionar({
      strava: strava({ sport_type: "Run", average_heartrate: null, distance_m: null }),
      intervals: icu({ type: "Run", average_heartrate: 153, distance_m: null }),
    });
    const r = computeTSS(entradaTss(a), { ...UMBRALES, thresholdPaceSPerKm: null });
    expect(r.basis).toBe("hr");
    expect(r.tss).toBeGreaterThan(0);
  });

  it("sin umbrales, computeTSS cae a la carga de intervals.icu antes que al Relative Effort", () => {
    const a = fusionar({ strava: strava({ suffer_score: 30 }), intervals: icu({ training_load: 70 }) });
    const r = computeTSS(entradaTss(a), { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null });
    expect(r.basis).toBe("intervals");
    expect(r.tss).toBe(70);
  });
});

describe("la misma sesión cuenta UNA vez en el PMC", () => {
  it("Strava + intervals.icu de la misma salida → una carga, no dos", () => {
    const acts = resolverActividades(
      [strava({ id: 1, tss: 60, matched_assignment_id: "wa1" })],
      [icu({ id: "i1", start_date_local: "2026-08-20T07:02:00", training_load: 62 })],
    );
    const carga = cargaDiaria(acts, []);
    expect(carga.get("2026-08-20")).toEqual({ 2: 60 });
  });

  it("solo intervals.icu → su carga entra en el PMC", () => {
    const acts = resolverActividades([], [icu({ id: "i7", training_load: 45 })]);
    expect(cargaDiaria(acts, []).get("2026-08-20")).toEqual({ 2: 45 });
  });

  it("la asignación queda hecha UNA vez: una actividad emparejada, aunque llegue por dos vías", () => {
    // Antes del enlace en la base: la de intervals tiene la asignación y la de
    // Strava no (la base no se la dio por estar ocupada).
    const acts = resolverActividades(
      [strava({ id: 1, tss: 60, matched_assignment_id: null })],
      [icu({ id: "i1", matched_assignment_id: "wa1", start_date_local: "2026-08-20T07:01:00" })],
    );
    const emparejadas = acts.filter((a) => a.matched_assignment_id === "wa1");
    expect(emparejadas).toHaveLength(1);
    expect(emparejadas[0].tss).toBe(60);
    // Una corrección del entrenador sobre esa sesión descarta la actividad (una sola).
    const carga = cargaDiaria(acts, [{ assignment_id: "wa1", scheduled_date: "2026-08-20", discipline_id: 2, actual_tss: 50 }]);
    expect(carga.get("2026-08-20")).toEqual({ 2: 50 });
  });
});
