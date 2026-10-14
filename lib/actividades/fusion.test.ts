import { describe, expect, it } from "vitest";

import { cargaDiaria, computeTSS } from "@/lib/strava/metrics";
import {
  agruparFuentes,
  deporteComoStrava,
  detectarGemelas,
  emparejarTp,
  entradaTss,
  esIdTp,
  etiquetaOrigen,
  familiaDeporte,
  fusionar,
  pareceLaMisma,
  resolverActividades,
  type FilaIntervals,
  type FilaStrava,
  type FilaTp,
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

/**
 * Una sesión de TrainingPeaks: tiene DÍA (`workout_day`) y no hora; la base
 * pone en `start_date_local` la medianoche UTC de ese día.
 */
let contadorTp = 0;
const tp = (over: Partial<FilaTp> = {}): FilaTp => {
  contadorTp++;
  return {
    id: `tp-00000000-0000-0000-0000-${String(contadorTp).padStart(12, "0")}`,
    athlete_id: ATLETA,
    workout_day: "2026-08-20",
    start_date_local: "2026-08-20T00:00:00+00:00",
    sport_type: "Ride",
    moving_time_s: 3600,
    distance_m: 30000,
    tss: null,
    ...over,
  };
};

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

describe("TrainingPeaks como tercera fuente", () => {
  it("una sesión CORTA se funde aunque la diferencia pase del 10 %: el margen absoluto manda (prueba en vivo del 14-oct)", () => {
    // Nado de 6 min en TrainingPeaks y de 7 min en movimiento en Strava: 14 %,
    // pero 60 s. Antes quedaba contado dos veces.
    const nadoStrava = strava({ id: 7, sport_type: "Swim", moving_time_s: 420, distance_m: 300 });
    const nadoTp = tp({ sport_type: "Swim", moving_time_s: 360, distance_m: 300 });
    const acts = resolverActividades([nadoStrava], [], [nadoTp]);
    expect(acts).toHaveLength(1);
    expect(acts[0].fuentes).toEqual(["strava", "trainingpeaks"]);
  });

  it("el margen absoluto no junta dos sesiones distintas: 30 min y 60 min siguen siendo dos", () => {
    const rodajeStrava = strava({ id: 8, sport_type: "Run", moving_time_s: 3600, distance_m: 10000 });
    const rodajeTp = tp({ sport_type: "Run", moving_time_s: 1800, distance_m: 5000 });
    expect(resolverActividades([rodajeStrava], [], [rodajeTp])).toHaveLength(2);
  });

  it("una sesión que SOLO está en TrainingPeaks es una actividad con día y sin hora", () => {
    const acts = resolverActividades(
      [],
      [],
      [
        tp({
          id: "tp-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          name: "Rodaje Z2",
          average_heartrate: 138,
          average_watts: 190,
          rpe: 6,
          sensacion: 7,
          comentario_atleta: "Piernas pesadas",
          comentario_entrenador: "Bien",
        }),
      ],
    );
    expect(acts).toHaveLength(1);
    const a = acts[0];
    expect(a.id).toBe("tp-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    expect(a.trainingpeaks_id).toBe(a.id);
    expect(a.strava_id).toBeNull();
    expect(a.intervals_id).toBeNull();
    expect(a.athlete_id).toBe(ATLETA);
    expect(a.fuentes).toEqual(["trainingpeaks"]);
    expect(a.origen).toBe("TRAININGPEAKS");
    expect(a.sin_hora).toBe(true);
    expect(a.start_date).toBeNull();
    expect(a.start_date_local.slice(0, 10)).toBe("2026-08-20");
    // Al ir sola, usa TODO lo suyo.
    expect(a.name).toBe("Rodaje Z2");
    expect(a.moving_time_s).toBe(3600);
    expect(a.average_heartrate).toBe(138);
    expect(a.has_heartrate).toBe(true);
    expect(a.average_watts).toBe(190);
    expect(a.rpe).toBe(6);
    expect(a.sensacion).toBe(7);
    expect(a.comentario_atleta).toBe("Piernas pesadas");
    expect(a.comentario_entrenador).toBe("Bien");
    expect(a.procedencia.average_heartrate).toBe("trainingpeaks");
    expect(a.matched_assignment_id).toBeNull();
  });

  it("solo_strava es false para una sesión solo de TrainingPeaks (es una fuente independiente)", () => {
    expect(fusionar({ strava: null, intervals: null, tp: tp() }).solo_strava).toBe(false);
  });

  it("TrainingPeaks + Strava (mismo día, misma familia, ±10 %) → UNA actividad, representante Strava", () => {
    const acts = resolverActividades(
      [strava({ id: 42, moving_time_s: 3600 })],
      [],
      [tp({ moving_time_s: 3400, rpe: 5, sensacion: 6, comentario_atleta: "Todo ok" })],
    );
    expect(acts).toHaveLength(1);
    const a = acts[0];
    expect(a.id).toBe("42");
    expect(a.strava_id).toBe(42);
    expect(a.trainingpeaks_id).toMatch(/^tp-/);
    expect(a.fuentes).toEqual(["strava", "trainingpeaks"]);
    expect(a.sin_hora).toBe(false);
    // La hora es la de Strava, no la medianoche de TrainingPeaks.
    expect(a.start_date_local).toBe("2026-08-20T07:00:00Z");
    // Lo medido, de Strava; lo que declara el atleta, de TrainingPeaks.
    expect(a.moving_time_s).toBe(3600);
    expect(a.rpe).toBe(5);
    expect(a.sensacion).toBe(6);
    expect(a.comentario_atleta).toBe("Todo ok");
    expect(a.procedencia.moving_time_s).toBe("strava");
    expect(a.procedencia.rpe).toBe("trainingpeaks");
  });

  it("lo MEDIDO sale solo de las fuentes vivas: aunque a Strava le falte el pulso y TrainingPeaks lo tenga", () => {
    const a = fusionar({
      strava: strava({ average_heartrate: null, average_watts: null }),
      intervals: null,
      tp: tp({ average_heartrate: 151, max_heartrate: 178, average_watts: 210, kilojoules: 700, distance_m: 99999, rpe: 7 }),
    });
    expect(a.average_heartrate).toBeNull();
    expect(a.max_heartrate).toBeNull();
    expect(a.has_heartrate).toBe(false);
    expect(a.average_watts).toBeNull();
    expect(a.kilojoules).toBeNull();
    // Ni siquiera la distancia: la de Strava (30 km) manda.
    expect(a.distance_m).toBe(30000);
    expect(a.procedencia.average_heartrate).toBeUndefined();
    // Lo que declara el atleta sí entra.
    expect(a.rpe).toBe(7);
  });

  it("…y el deporte tampoco lo cambia TrainingPeaks (decide la disciplina del TSS)", () => {
    const a = fusionar({ strava: strava({ sport_type: "Ride" }), intervals: null, tp: tp({ sport_type: "MountainBikeRide" }) });
    expect(a.sport_type).toBe("Ride");
  });

  it("el TSS de una actividad con fuente viva NO cambia por tener la fila de TrainingPeaks (deshacer devuelve el CTL)", () => {
    const sola = fusionar({ strava: strava({ tss: 60 }), intervals: null });
    const conTp = fusionar({ strava: strava({ tss: 60 }), intervals: null, tp: tp({ average_heartrate: 150, rpe: 8 }) });
    expect(conTp.tss).toBe(sola.tss);
    // Y lo que entra en el cálculo del TSS es idéntico, campo a campo.
    expect(entradaTss(conTp)).toEqual(entradaTss(sola));
  });

  it("TrainingPeaks + intervals.icu (sin Strava) → UNA actividad, representante intervals.icu", () => {
    const acts = resolverActividades([], [icu({ id: "i5", moving_time_s: 3500 })], [tp({ rpe: 4 })]);
    expect(acts).toHaveLength(1);
    expect(acts[0].id).toBe("i5");
    expect(acts[0].intervals_id).toBe("i5");
    expect(acts[0].fuentes).toEqual(["intervals", "trainingpeaks"]);
    expect(acts[0].rpe).toBe(4);
    expect(acts[0].sin_hora).toBe(false);
    expect(acts[0].start_date_local).toBe("2026-08-20T07:00:00");
  });

  it("las tres fuentes de la misma sesión → UNA actividad (orden: strava, intervals, trainingpeaks)", () => {
    const acts = resolverActividades(
      [strava({ id: 7 })],
      [icu({ start_date_local: "2026-08-20T07:03:00" })],
      [tp({ rpe: 3 })],
    );
    expect(acts).toHaveLength(1);
    expect(acts[0].fuentes).toEqual(["strava", "intervals", "trainingpeaks"]);
    expect(acts[0].id).toBe("7");
    expect(acts[0].rpe).toBe(3);
  });

  it("doble sesión el mismo día: TrainingPeaks casa con la de duración MÁS CERCANA", () => {
    const manana = strava({ id: 1, start_date_local: "2026-08-20T07:00:00Z", moving_time_s: 3600 });
    const tarde = strava({ id: 2, start_date_local: "2026-08-20T18:00:00Z", moving_time_s: 3300 });
    // 3290 s está a ±10 % de las dos (3600 y 3300), pero mucho más cerca de la de la tarde.
    const acts = resolverActividades([manana, tarde], [], [tp({ moving_time_s: 3290, rpe: 9 })]);
    expect(acts).toHaveLength(2);
    expect(acts.find((a) => a.strava_id === 2)!.rpe).toBe(9);
    expect(acts.find((a) => a.strava_id === 1)!.rpe).toBeNull();
  });

  it("doble sesión el mismo día con dos de TrainingPeaks: cada una con la suya, sin cruzarse", () => {
    const manana = strava({ id: 1, start_date_local: "2026-08-20T07:00:00Z", moving_time_s: 3600 });
    const tarde = strava({ id: 2, start_date_local: "2026-08-20T18:00:00Z", moving_time_s: 3300 });
    const tpManana = tp({ moving_time_s: 3620, rpe: 1 });
    const tpTarde = tp({ moving_time_s: 3310, rpe: 2 });
    // En los dos órdenes de lectura sale lo mismo.
    for (const filas of [[tpManana, tpTarde], [tpTarde, tpManana]]) {
      const acts = resolverActividades([manana, tarde], [], filas);
      expect(acts).toHaveLength(2);
      expect(acts.find((a) => a.strava_id === 1)!.rpe).toBe(1);
      expect(acts.find((a) => a.strava_id === 2)!.rpe).toBe(2);
    }
  });

  it("cada fuente viva reclama como mucho UNA de TrainingPeaks: la otra va sola", () => {
    const viva = strava({ id: 1, moving_time_s: 3600 });
    const cerca = tp({ moving_time_s: 3590, rpe: 1 });
    const lejos = tp({ moving_time_s: 3300, rpe: 2 });
    const acts = resolverActividades([viva], [], [lejos, cerca]);
    expect(acts).toHaveLength(2);
    const fundida = acts.find((a) => a.strava_id === 1)!;
    expect(fundida.rpe).toBe(1);
    expect(fundida.trainingpeaks_id).toBe(cerca.id);
    const sola = acts.find((a) => a.strava_id === null)!;
    expect(sola.trainingpeaks_id).toBe(lejos.id);
    expect(sola.sin_hora).toBe(true);
  });

  it("dos filas de TrainingPeaks NUNCA se funden entre sí (eso lo resuelve la huella al importar)", () => {
    const acts = resolverActividades([], [], [tp({ rpe: 1 }), tp({ rpe: 2 })]);
    expect(acts).toHaveLength(2);
    expect(acts.every((a) => a.sin_hora)).toBe(true);
  });

  it("otra familia de deporte el mismo día → dos actividades (un ladrillo bici + carrera)", () => {
    const acts = resolverActividades([strava({ id: 1, sport_type: "Ride" })], [], [tp({ sport_type: "Run" })]);
    expect(acts).toHaveLength(2);
    expect(acts.find((a) => a.strava_id === 1)!.trainingpeaks_id).toBeNull();
  });

  it("familias que TrainingPeaks y Strava escriben distinto sí casan (MTB con Ride, Bike con VirtualRide)", () => {
    expect(resolverActividades([strava({ sport_type: "Ride" })], [], [tp({ sport_type: "MountainBikeRide" })])).toHaveLength(1);
    expect(resolverActividades([strava({ sport_type: "VirtualRide" })], [], [tp({ sport_type: "Ride" })])).toHaveLength(1);
  });

  it("sin familia en alguna de las dos no se descarta por eso", () => {
    expect(resolverActividades([strava({ sport_type: null })], [], [tp({ sport_type: "Run" })])).toHaveLength(1);
    expect(resolverActividades([strava({ sport_type: "Ride" })], [], [tp({ sport_type: null })])).toHaveLength(1);
  });

  it("otro día → dos actividades, aunque la duración y el deporte coincidan", () => {
    const acts = resolverActividades([strava({ id: 1 })], [], [tp({ workout_day: "2026-08-21", start_date_local: "2026-08-21T00:00:00+00:00" })]);
    expect(acts).toHaveLength(2);
  });

  it("duración fuera de la tolerancia → dos actividades (una sesión corta y otra larga)", () => {
    const acts = resolverActividades([strava({ id: 1, moving_time_s: 3600 })], [], [tp({ moving_time_s: 1800 })]);
    expect(acts).toHaveLength(2);
  });

  it("sin duración en alguna de las dos casan, pero pierden ante una que sí la tiene", () => {
    expect(resolverActividades([strava({ moving_time_s: null })], [], [tp()])).toHaveLength(1);
    expect(resolverActividades([strava()], [], [tp({ moving_time_s: null })])).toHaveLength(1);
    const sinDuracion = strava({ id: 1, moving_time_s: null, start_date_local: "2026-08-20T07:00:00Z" });
    const conDuracion = strava({ id: 2, moving_time_s: 3600, start_date_local: "2026-08-20T18:00:00Z" });
    const acts = resolverActividades([sinDuracion, conDuracion], [], [tp({ moving_time_s: 3600, rpe: 8 })]);
    expect(acts.find((a) => a.strava_id === 2)!.rpe).toBe(8);
    expect(acts.find((a) => a.strava_id === 1)!.rpe).toBeNull();
  });

  it("el gimnasio de TrainingPeaks casa con el de Strava; una sesión «Workout» no casa con una salida de bici", () => {
    expect(
      resolverActividades([strava({ sport_type: "WeightTraining" })], [], [tp({ sport_type: "WeightTraining" })]),
    ).toHaveLength(1);
    expect(resolverActividades([strava({ sport_type: "Ride" })], [], [tp({ sport_type: "Workout" })])).toHaveLength(2);
  });

  it("emparejarTp: el resultado no depende del orden en que lleguen las filas", () => {
    const grupos = agruparFuentes(
      [strava({ id: 1, moving_time_s: 3600 }), strava({ id: 2, start_date_local: "2026-08-20T18:00:00Z", moving_time_s: 3300 })],
      [],
    );
    const a = tp({ moving_time_s: 3590 });
    const b = tp({ moving_time_s: 3310 });
    const ab = emparejarTp(grupos, [a, b]);
    const ba = emparejarTp(grupos, [b, a]);
    expect(ab.get(a.id)).toBe(ba.get(a.id));
    expect(ab.get(b.id)).toBe(ba.get(b.id));
    expect(ab.get(a.id)).not.toBe(ab.get(b.id));
  });

  it("sin filas de TrainingPeaks, el agrupado es el de siempre", () => {
    const grupos = agruparFuentes([strava({ id: 1 })], [icu({ id: "i9", start_date_local: "2026-08-20T10:00:00", moving_time_s: 600 })]);
    expect(grupos).toHaveLength(2);
    expect(grupos.every((g) => g.tp === null)).toBe(true);
  });

  it("detalle: pedido sale vacío (no ausente) para una de TrainingPeaks; el de Strava se conserva", () => {
    const sola = fusionar({ strava: null, intervals: null, tp: tp({ detalle: null }) });
    expect(sola.detalle).toEqual({
      hr_zone_buckets: null,
      power_zone_buckets: null,
      pace_zone_times: null,
      streams: null,
      laps: null,
      splits_metric: null,
      best_efforts: null,
    });
    const zonas = [{ min: 0, max: 130, time: 600 }];
    const fundida = fusionar({ strava: strava({ detalle: { hr_zone_buckets: zonas } }), intervals: null, tp: tp({ detalle: null }) });
    expect(fundida.detalle?.hr_zone_buckets).toEqual(zonas);
    // Sin detalle pedido, `null` también con TrainingPeaks.
    expect(fusionar({ strava: null, intervals: null, tp: tp() }).detalle).toBeNull();
  });

  it("esIdTp distingue los ids de las tres fuentes", () => {
    expect(esIdTp("tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe(true);
    expect(esIdTp("16034977123")).toBe(false);
    expect(esIdTp("i77181234")).toBe(false);
    expect(esIdTp("tp-")).toBe(false);
    expect(esIdTp("xtp-1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe(false);
  });

  it("etiqueta discreta del origen nombra TrainingPeaks", () => {
    expect(etiquetaOrigen({ fuentes: ["trainingpeaks"], origen: "TRAININGPEAKS" })).toBe("TrainingPeaks");
    expect(etiquetaOrigen({ fuentes: ["strava", "trainingpeaks"], origen: "STRAVA" })).toBe("Strava + TrainingPeaks");
    expect(etiquetaOrigen({ fuentes: ["strava", "intervals", "trainingpeaks"], origen: "COROS" })).toBe(
      "Strava + intervals.icu (COROS) + TrainingPeaks",
    );
  });

  it("solo_strava: Strava con los comentarios de TrainingPeaks sigue siendo de Strava; intervals.icu independiente lo deja de ser", () => {
    // Lo medido es de Strava (TrainingPeaks no rellena nada medido): la licencia lo sigue viendo.
    expect(fusionar({ strava: strava(), intervals: null, tp: tp() }).solo_strava).toBe(true);
    expect(fusionar({ strava: strava(), intervals: icu({ source: "COROS" }), tp: tp() }).solo_strava).toBe(false);
  });
});

describe("el TSS de una sesión de TrainingPeaks", () => {
  it("el de TrainingPeaks (`tss_tp`) NUNCA entra en la carga", () => {
    const a = fusionar({ strava: null, intervals: null, tp: tp({ tss: null, tss_tp: 120, if_tp: 0.9 }) });
    expect(a.tss).toBeNull();
    expect(a.tss_procedencia).toBeNull();
  });

  it("el NUESTRO (`tss`, el que escribe el recálculo) es el de la actividad cuando va sola", () => {
    const a = fusionar({ strava: null, intervals: null, tp: tp({ tss: 55, if_factor: 0.7, tss_tp: 120 }) });
    expect(a.tss).toBe(55);
    expect(a.if_factor).toBe(0.7);
    expect(a.tss_procedencia).toBe("propio");
  });

  it("con fuente viva, manda el de la fila viva", () => {
    const a = fusionar({ strava: strava({ tss: 60 }), intervals: null, tp: tp({ tss: 55 }) });
    expect(a.tss).toBe(60);
    const b = fusionar({ strava: null, intervals: icu({ tss: 58 }), tp: tp({ tss: 55 }) });
    expect(b.tss).toBe(58);
  });

  it("para el TSS entra lo que trae: deporte, tiempo, distancia, pulso y potencia media; sin normalizada, suffer ni carga de intervals.icu", () => {
    const a = fusionar({
      strava: null,
      intervals: null,
      tp: tp({ sport_type: "Run", moving_time_s: 3000, distance_m: 9000, average_heartrate: 150, average_watts: 0 }),
    });
    expect(entradaTss(a)).toEqual({
      sportType: "Run",
      movingTimeS: 3000,
      distanceM: 9000,
      averageHeartrate: 150,
      weightedAverageWatts: null,
      averageWatts: 0,
      sufferScore: null,
      cargaIntervals: null,
    });
    // Sin umbral de ritmo, el pulso da el TSS.
    const r = computeTSS(entradaTss(a), { ...UMBRALES, thresholdPaceSPerKm: null });
    expect(r.basis).toBe("hr");
    expect(r.tss).toBeGreaterThan(0);
  });
});

describe("la sesión de TrainingPeaks cuenta UNA vez en el PMC", () => {
  it("una sesión sola de TrainingPeaks con TSS suma en SU día y su disciplina", () => {
    const acts = resolverActividades([], [], [tp({ tss: 50, sport_type: "Run" })]);
    expect(cargaDiaria(acts, []).get("2026-08-20")).toEqual({ 3: 50 });
  });

  it("la misma sesión en Strava y en TrainingPeaks → una carga, la de Strava", () => {
    const acts = resolverActividades([strava({ id: 1, tss: 60 })], [], [tp({ tss: 55 })]);
    expect(acts).toHaveLength(1);
    expect(cargaDiaria(acts, []).get("2026-08-20")).toEqual({ 2: 60 });
  });

  it("la fila de TrainingPeaks que no casa con nada también cuenta (otro día)", () => {
    const acts = resolverActividades(
      [strava({ id: 1, tss: 60 })],
      [],
      [tp({ workout_day: "2026-08-19", start_date_local: "2026-08-19T00:00:00+00:00", tss: 40 })],
    );
    const carga = cargaDiaria(acts, []);
    expect(carga.get("2026-08-20")).toEqual({ 2: 60 });
    expect(carga.get("2026-08-19")).toEqual({ 2: 40 });
  });

  it("sin TSS (nuestro) no cuenta: el de TrainingPeaks no es carga", () => {
    const acts = resolverActividades([], [], [tp({ tss: null, tss_tp: 200 })]);
    expect(cargaDiaria(acts, []).size).toBe(0);
  });
});
