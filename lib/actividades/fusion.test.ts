// ESPEJO de entrenos-atleta/lib/actividades/fusion.test.ts — idéntico (24-oct-2026: las dos apps sin Strava, solo intervals.icu y TrainingPeaks). Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { cargaDiaria, computeTSS } from "@/lib/actividades/metrics";
import {
  agruparFuentes,
  deporteComun,
  emparejarTp,
  entradaTss,
  esIdConTraza,
  esIdIntervals,
  esIdTp,
  etiquetaOrigen,
  familiaDeporte,
  fusionar,
  resolverActividades,
  type FilaIntervals,
  type FilaTp,
} from "./fusion";

const ATLETA = "a1";

let contadorIcu = 0;
const icu = (over: Partial<FilaIntervals> = {}): FilaIntervals => {
  contadorIcu++;
  return {
    id: `i${contadorIcu}`,
    athlete_id: ATLETA,
    source: "GARMIN_CONNECT",
    external_id: null,
    start_date_local: "2026-08-20T07:00:00",
    type: "Ride",
    moving_time_s: 3600,
    distance_m: 30000,
    matched_assignment_id: null,
    ...over,
  };
};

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

const SIN_UMBRALES = { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };

describe("familiaDeporte y deporteComun", () => {
  it("agrupa por familia", () => {
    expect(familiaDeporte("VirtualRide")).toBe("ride");
    expect(familiaDeporte("TrailRun")).toBe("run");
    expect(familiaDeporte("OpenWaterSwim")).toBe("swim");
    expect(familiaDeporte(null)).toBeNull();
  });

  it("pliega los tipos propios de intervals.icu al vocabulario común", () => {
    expect(deporteComun("OpenWaterSwim")).toBe("Swim");
    expect(deporteComun("TrackRide")).toBe("Ride");
    expect(deporteComun("Run")).toBe("Run");
    expect(deporteComun(null)).toBeNull();
  });
});

describe("intervals.icu: cada fila es una actividad", () => {
  it("cuenta con su id, su deporte plegado y su origen", () => {
    const acts = resolverActividades([icu({ id: "i9", type: "OpenWaterSwim" })]);
    expect(acts).toHaveLength(1);
    expect(acts[0].id).toBe("i9");
    expect(acts[0].intervals_id).toBe("i9");
    expect(acts[0].sport_type).toBe("Swim");
    expect(acts[0].fuentes).toEqual(["intervals"]);
    expect(acts[0].origen).toBe("GARMIN_CONNECT");
    expect(acts[0].sin_hora).toBe(false);
  });

  it("dos filas de intervals.icu casi a la misma hora siguen siendo dos (su id es la sesión)", () => {
    const acts = resolverActividades([
      icu({ id: "i1", start_date_local: "2026-08-20T07:00:00" }),
      icu({ id: "i2", start_date_local: "2026-08-20T07:02:00" }),
    ]);
    expect(acts).toHaveLength(2);
  });

  it("más recientes primero", () => {
    const acts = resolverActividades([
      icu({ id: "i1", start_date_local: "2026-08-19T07:00:00" }),
      icu({ id: "i2", start_date_local: "2026-08-21T07:00:00" }),
    ]);
    expect(acts.map((a) => a.id)).toEqual(["i2", "i1"]);
  });

  it("el pulso medio da `has_heartrate` aunque la fila no lo marque", () => {
    const a = fusionar({ intervals: icu({ average_heartrate: 142, max_heartrate: 171 }) });
    expect(a.average_heartrate).toBe(142);
    expect(a.max_heartrate).toBe(171);
    expect(a.has_heartrate).toBe(true);
    expect(a.procedencia.average_heartrate).toBe("intervals");
  });

  it("el detalle pedido sale de intervals.icu, campo a campo", () => {
    const zonas = [{ min: 0, max: 130, time: 600 }];
    const a = fusionar({ intervals: icu({ detalle: { hr_zone_buckets: zonas } }) });
    expect(a.detalle?.hr_zone_buckets).toEqual(zonas);
    expect(a.detalle?.streams).toBeNull();
    expect(a.procedencia.hr_zone_buckets).toBe("intervals");
  });

  it("sin detalle pedido, `detalle: null`", () => {
    expect(fusionar({ intervals: icu() }).detalle).toBeNull();
  });

  it("el emparejado con el plan sale de la fila de intervals.icu", () => {
    const a = fusionar({ intervals: icu({ matched_assignment_id: "wa1", manual_pair: true }) });
    expect(a.matched_assignment_id).toBe("wa1");
    expect(a.manual_pair).toBe(true);
  });

  it("descasada A MANO (`manual_pair` sin sesión): sigue diciéndolo, o se volvería a casar sola", () => {
    const suelta = fusionar({ intervals: icu({ matched_assignment_id: null, manual_pair: true }) });
    expect(suelta.matched_assignment_id).toBeNull();
    expect(suelta.manual_pair).toBe(true);
    // También con la misma sesión traída por TrainingPeaks al lado.
    expect(fusionar({ intervals: icu({ manual_pair: true }), tp: tp() }).manual_pair).toBe(true);
    // Y la que nadie ha tocado, o la que solo trae TrainingPeaks, no.
    expect(fusionar({ intervals: icu() }).manual_pair).toBe(false);
    expect(fusionar({ intervals: null, tp: tp() }).manual_pair).toBe(false);
  });

  it("etiqueta discreta del origen", () => {
    expect(etiquetaOrigen({ fuentes: ["intervals"], origen: "GARMIN_CONNECT" })).toBe("intervals.icu (Garmin)");
    expect(etiquetaOrigen({ fuentes: ["intervals"], origen: "PLATAFORMA_RARA" })).toBe("intervals.icu");
    expect(etiquetaOrigen({ fuentes: ["intervals"], origen: "NEXO_FIT" })).toBe("subida a mano (.FIT)");
  });
});

describe("el TSS de la actividad", () => {
  it("el TSS es el NUESTRO, guardado en la fila", () => {
    const a = fusionar({ intervals: icu({ tss: 55, if_factor: 0.7 }) });
    expect(a.tss).toBe(55);
    expect(a.if_factor).toBe(0.7);
    expect(a.tss_procedencia).toBe("propio");
  });

  it("sin TSS propio NO se toma la carga de intervals.icu (28-oct-2026): null", () => {
    // La fila puede traer aún `training_load` en la base; la lectura ya ni lo pide.
    const a = fusionar({ intervals: icu({ training_load: 64, intensity: 82.5 } as Partial<FilaIntervals>) });
    expect(a.tss).toBeNull();
    expect(a.if_factor).toBeNull();
    expect(a.tss_procedencia).toBeNull();
  });

  it("sin nada, null", () => {
    expect(fusionar({ intervals: icu() }).tss).toBeNull();
  });

  it("el hrTSS sale con el pulso de intervals.icu", () => {
    const a = fusionar({ intervals: icu({ type: "Run", average_heartrate: 153, distance_m: null }) });
    const r = computeTSS(entradaTss(a), { ...UMBRALES, thresholdPaceSPerKm: null });
    expect(r.basis).toBe("hr");
    expect(r.tss).toBeGreaterThan(0);
  });

  it("sin umbrales, no hay TSS: ningún último recurso, tampoco la carga de intervals.icu", () => {
    const a = fusionar({ intervals: icu({ training_load: 70 } as Partial<FilaIntervals>) });
    const r = computeTSS(entradaTss(a), SIN_UMBRALES);
    expect(r).toEqual({ tss: null, ifFactor: null, basis: "none", fuente: null });
  });
});

describe("intervals.icu en el PMC", () => {
  it("su TSS (el nuestro, guardado) entra en el PMC; su carga, no", () => {
    const acts = resolverActividades([icu({ id: "i7", tss: 45 })]);
    expect(cargaDiaria(acts, []).get("2026-08-20")).toEqual({ 2: 45 });
    const soloSuya = resolverActividades([icu({ id: "i8", training_load: 45 } as Partial<FilaIntervals>)]);
    expect(cargaDiaria(soloSuya, []).get("2026-08-20")).toBeUndefined();
  });

  it("una corrección del entrenador sobre la sesión emparejada descarta la actividad (una sola carga)", () => {
    const acts = resolverActividades([icu({ id: "i1", tss: 60, matched_assignment_id: "wa1" })]);
    const carga = cargaDiaria(acts, [{ assignment_id: "wa1", scheduled_date: "2026-08-20", discipline_id: 2, actual_tss: 50 }]);
    expect(carga.get("2026-08-20")).toEqual({ 2: 50 });
  });
});

describe("TrainingPeaks como segunda fuente", () => {
  it("una sesión CORTA se funde aunque la diferencia pase del 10 %: el margen absoluto manda (prueba en vivo del 14-oct)", () => {
    // Nado de 6 min en TrainingPeaks y de 7 min en movimiento en el reloj: 14 %,
    // pero 60 s. Antes quedaba contado dos veces.
    const nado = icu({ id: "i7", type: "Swim", moving_time_s: 420, distance_m: 300 });
    const nadoTp = tp({ sport_type: "Swim", moving_time_s: 360, distance_m: 300 });
    const acts = resolverActividades([nado], [nadoTp]);
    expect(acts).toHaveLength(1);
    expect(acts[0].fuentes).toEqual(["intervals", "trainingpeaks"]);
  });

  it("el margen absoluto no junta dos sesiones distintas: 30 min y 60 min siguen siendo dos", () => {
    const rodaje = icu({ id: "i8", type: "Run", moving_time_s: 3600, distance_m: 10000 });
    const rodajeTp = tp({ sport_type: "Run", moving_time_s: 1800, distance_m: 5000 });
    expect(resolverActividades([rodaje], [rodajeTp])).toHaveLength(2);
  });

  it("una sesión que SOLO está en TrainingPeaks es una actividad con día y sin hora", () => {
    const acts = resolverActividades(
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

  it("TrainingPeaks + intervals.icu (mismo día, misma familia, ±10 %) → UNA actividad, representante intervals.icu", () => {
    const acts = resolverActividades(
      [icu({ id: "i5", moving_time_s: 3500 })],
      [tp({ moving_time_s: 3400, rpe: 4, sensacion: 6, comentario_atleta: "Todo ok" })],
    );
    expect(acts).toHaveLength(1);
    const a = acts[0];
    expect(a.id).toBe("i5");
    expect(a.trainingpeaks_id).toMatch(/^tp-/);
    expect(a.fuentes).toEqual(["intervals", "trainingpeaks"]);
    expect(a.sin_hora).toBe(false);
    // La hora es la del reloj, no la medianoche de TrainingPeaks.
    expect(a.start_date_local).toBe("2026-08-20T07:00:00");
    // Lo medido, de intervals.icu; lo que declara el atleta, de TrainingPeaks.
    expect(a.moving_time_s).toBe(3500);
    expect(a.rpe).toBe(4);
    expect(a.sensacion).toBe(6);
    expect(a.comentario_atleta).toBe("Todo ok");
    expect(a.procedencia.moving_time_s).toBe("intervals");
    expect(a.procedencia.rpe).toBe("trainingpeaks");
  });

  it("lo MEDIDO sale solo de la fuente viva: aunque a intervals.icu le falte el pulso y TrainingPeaks lo tenga", () => {
    const a = fusionar({
      intervals: icu({ average_heartrate: null, average_watts: null }),
      tp: tp({ average_heartrate: 151, max_heartrate: 178, average_watts: 210, kilojoules: 700, distance_m: 99999, rpe: 7 }),
    });
    expect(a.average_heartrate).toBeNull();
    expect(a.max_heartrate).toBeNull();
    expect(a.has_heartrate).toBe(false);
    expect(a.average_watts).toBeNull();
    expect(a.kilojoules).toBeNull();
    // Ni siquiera la distancia: la de intervals.icu (30 km) manda.
    expect(a.distance_m).toBe(30000);
    expect(a.procedencia.average_heartrate).toBeUndefined();
    // Lo que declara el atleta sí entra.
    expect(a.rpe).toBe(7);
  });

  it("…y el deporte tampoco lo cambia TrainingPeaks (decide la disciplina del TSS)", () => {
    const a = fusionar({ intervals: icu({ type: "Ride" }), tp: tp({ sport_type: "MountainBikeRide" }) });
    expect(a.sport_type).toBe("Ride");
  });

  it("el TSS de una actividad con fuente viva NO cambia por tener la fila de TrainingPeaks (deshacer devuelve el CTL)", () => {
    const sola = fusionar({ intervals: icu({ tss: 60 }) });
    const conTp = fusionar({ intervals: icu({ tss: 60 }), tp: tp({ average_heartrate: 150, rpe: 8 }) });
    expect(conTp.tss).toBe(sola.tss);
    // Y lo que entra en el cálculo del TSS es idéntico, campo a campo.
    expect(entradaTss(conTp)).toEqual(entradaTss(sola));
  });

  it("doble sesión el mismo día: TrainingPeaks casa con la de duración MÁS CERCANA", () => {
    const manana = icu({ id: "i1", start_date_local: "2026-08-20T07:00:00", moving_time_s: 3600 });
    const tarde = icu({ id: "i2", start_date_local: "2026-08-20T18:00:00", moving_time_s: 3300 });
    // 3290 s está a ±10 % de las dos (3600 y 3300), pero mucho más cerca de la de la tarde.
    const acts = resolverActividades([manana, tarde], [tp({ moving_time_s: 3290, rpe: 9 })]);
    expect(acts).toHaveLength(2);
    expect(acts.find((a) => a.intervals_id === "i2")!.rpe).toBe(9);
    expect(acts.find((a) => a.intervals_id === "i1")!.rpe).toBeNull();
  });

  it("doble sesión el mismo día con dos de TrainingPeaks: cada una con la suya, sin cruzarse", () => {
    const manana = icu({ id: "i1", start_date_local: "2026-08-20T07:00:00", moving_time_s: 3600 });
    const tarde = icu({ id: "i2", start_date_local: "2026-08-20T18:00:00", moving_time_s: 3300 });
    const tpManana = tp({ moving_time_s: 3620, rpe: 1 });
    const tpTarde = tp({ moving_time_s: 3310, rpe: 2 });
    // En los dos órdenes de lectura sale lo mismo.
    for (const filas of [[tpManana, tpTarde], [tpTarde, tpManana]]) {
      const acts = resolverActividades([manana, tarde], filas);
      expect(acts).toHaveLength(2);
      expect(acts.find((a) => a.intervals_id === "i1")!.rpe).toBe(1);
      expect(acts.find((a) => a.intervals_id === "i2")!.rpe).toBe(2);
    }
  });

  it("cada fila viva reclama como mucho UNA de TrainingPeaks: la otra va sola", () => {
    const viva = icu({ id: "i1", moving_time_s: 3600 });
    const cerca = tp({ moving_time_s: 3590, rpe: 1 });
    const lejos = tp({ moving_time_s: 3300, rpe: 2 });
    const acts = resolverActividades([viva], [lejos, cerca]);
    expect(acts).toHaveLength(2);
    const fundida = acts.find((a) => a.intervals_id === "i1")!;
    expect(fundida.rpe).toBe(1);
    expect(fundida.trainingpeaks_id).toBe(cerca.id);
    const sola = acts.find((a) => a.intervals_id === null)!;
    expect(sola.trainingpeaks_id).toBe(lejos.id);
    expect(sola.sin_hora).toBe(true);
  });

  it("dos filas de TrainingPeaks NUNCA se funden entre sí (eso lo resuelve la huella al importar)", () => {
    const acts = resolverActividades([], [tp({ rpe: 1 }), tp({ rpe: 2 })]);
    expect(acts).toHaveLength(2);
    expect(acts.every((a) => a.sin_hora)).toBe(true);
  });

  it("otra familia de deporte el mismo día → dos actividades (un ladrillo bici + carrera)", () => {
    const acts = resolverActividades([icu({ id: "i1", type: "Ride" })], [tp({ sport_type: "Run" })]);
    expect(acts).toHaveLength(2);
    expect(acts.find((a) => a.intervals_id === "i1")!.trainingpeaks_id).toBeNull();
  });

  it("familias que se escriben distinto sí casan (MTB con Ride, Ride con VirtualRide)", () => {
    expect(resolverActividades([icu({ type: "Ride" })], [tp({ sport_type: "MountainBikeRide" })])).toHaveLength(1);
    expect(resolverActividades([icu({ type: "VirtualRide" })], [tp({ sport_type: "Ride" })])).toHaveLength(1);
  });

  it("sin familia en alguna de las dos no se descarta por eso", () => {
    expect(resolverActividades([icu({ type: null })], [tp({ sport_type: "Run" })])).toHaveLength(1);
    expect(resolverActividades([icu({ type: "Ride" })], [tp({ sport_type: null })])).toHaveLength(1);
  });

  it("otro día → dos actividades, aunque la duración y el deporte coincidan", () => {
    const acts = resolverActividades([icu()], [tp({ workout_day: "2026-08-21", start_date_local: "2026-08-21T00:00:00+00:00" })]);
    expect(acts).toHaveLength(2);
  });

  it("duración fuera de la tolerancia → dos actividades (una sesión corta y otra larga)", () => {
    const acts = resolverActividades([icu({ moving_time_s: 3600 })], [tp({ moving_time_s: 1800 })]);
    expect(acts).toHaveLength(2);
  });

  it("sin duración en alguna de las dos casan, pero pierden ante una que sí la tiene", () => {
    expect(resolverActividades([icu({ moving_time_s: null })], [tp()])).toHaveLength(1);
    expect(resolverActividades([icu()], [tp({ moving_time_s: null })])).toHaveLength(1);
    const sinDuracion = icu({ id: "i1", moving_time_s: null, start_date_local: "2026-08-20T07:00:00" });
    const conDuracion = icu({ id: "i2", moving_time_s: 3600, start_date_local: "2026-08-20T18:00:00" });
    const acts = resolverActividades([sinDuracion, conDuracion], [tp({ moving_time_s: 3600, rpe: 8 })]);
    expect(acts.find((a) => a.intervals_id === "i2")!.rpe).toBe(8);
    expect(acts.find((a) => a.intervals_id === "i1")!.rpe).toBeNull();
  });

  it("el gimnasio casa con el gimnasio; una sesión «Workout» no casa con una salida de bici", () => {
    expect(resolverActividades([icu({ type: "WeightTraining" })], [tp({ sport_type: "WeightTraining" })])).toHaveLength(1);
    expect(resolverActividades([icu({ type: "Ride" })], [tp({ sport_type: "Workout" })])).toHaveLength(2);
  });

  it("emparejarTp: el resultado no depende del orden en que lleguen las filas", () => {
    const grupos = agruparFuentes([
      icu({ id: "i1", moving_time_s: 3600 }),
      icu({ id: "i2", start_date_local: "2026-08-20T18:00:00", moving_time_s: 3300 }),
    ]);
    const a = tp({ moving_time_s: 3590 });
    const b = tp({ moving_time_s: 3310 });
    const ab = emparejarTp(grupos, [a, b]);
    const ba = emparejarTp(grupos, [b, a]);
    expect(ab.get(a.id)).toBe(ba.get(a.id));
    expect(ab.get(b.id)).toBe(ba.get(b.id));
    expect(ab.get(a.id)).not.toBe(ab.get(b.id));
  });

  it("sin filas de TrainingPeaks, un grupo por fila de intervals.icu", () => {
    const grupos = agruparFuentes([icu({ id: "i1" }), icu({ id: "i9", start_date_local: "2026-08-20T10:00:00", moving_time_s: 600 })]);
    expect(grupos).toHaveLength(2);
    expect(grupos.every((g) => g.tp === null)).toBe(true);
  });

  it("detalle: pedido sale vacío (no ausente) para una de TrainingPeaks; el de intervals.icu se conserva", () => {
    const sola = fusionar({ intervals: null, tp: tp({ detalle: null }) });
    expect(sola.detalle).toEqual({
      hr_zone_buckets: null,
      power_zone_buckets: null,
      pace_zone_times: null,
      streams: null,
      laps: null,
    });
    const zonas = [{ min: 0, max: 130, time: 600 }];
    const fundida = fusionar({ intervals: icu({ detalle: { hr_zone_buckets: zonas } }), tp: tp({ detalle: null }) });
    expect(fundida.detalle?.hr_zone_buckets).toEqual(zonas);
    // Sin detalle pedido, `null` también con TrainingPeaks.
    expect(fusionar({ intervals: null, tp: tp() }).detalle).toBeNull();
  });

  it("esIdTp y esIdIntervals distinguen los ids de las dos fuentes (y rechazan lo demás)", () => {
    expect(esIdTp("tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe(true);
    expect(esIdTp("i77181234")).toBe(false);
    expect(esIdTp("tp-")).toBe(false);
    expect(esIdTp("xtp-1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe(false);
    expect(esIdIntervals("i77181234")).toBe(true);
    expect(esIdIntervals("16034977123")).toBe(false);
    expect(esIdIntervals("tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe(false);
    // Las dos pueden tener su traza guardada (de las dos se corta un segmento); lo demás, no.
    expect(["i77181234", "tp-1b4e28ba-2fa1-11d2-883f-0016d3cca427"].map(esIdConTraza)).toEqual([true, true]);
    expect(["16034977123", "tp-abc", "", "i12 or 1=1"].map(esIdConTraza)).toEqual([false, false, false, false]);
  });

  it("etiqueta discreta del origen nombra TrainingPeaks", () => {
    expect(etiquetaOrigen({ fuentes: ["trainingpeaks"], origen: "TRAININGPEAKS" })).toBe("TrainingPeaks");
    expect(etiquetaOrigen({ fuentes: ["intervals", "trainingpeaks"], origen: "COROS" })).toBe(
      "intervals.icu (COROS) + TrainingPeaks",
    );
  });
});

describe("el TSS de una sesión de TrainingPeaks", () => {
  it("el de TrainingPeaks (`tss_tp`) NUNCA entra en la carga", () => {
    const a = fusionar({ intervals: null, tp: tp({ tss: null, tss_tp: 120, if_tp: 0.9 }) });
    expect(a.tss).toBeNull();
    expect(a.tss_procedencia).toBeNull();
  });

  it("el NUESTRO (`tss`, el que escribe el recálculo) es el de la actividad cuando va sola", () => {
    const a = fusionar({ intervals: null, tp: tp({ tss: 55, if_factor: 0.7, tss_tp: 120 }) });
    expect(a.tss).toBe(55);
    expect(a.if_factor).toBe(0.7);
    expect(a.tss_procedencia).toBe("propio");
  });

  it("con fuente viva, manda el de la fila viva", () => {
    expect(fusionar({ intervals: icu({ tss: 58 }), tp: tp({ tss: 55 }) }).tss).toBe(58);
  });

  it("para el TSS entra lo que trae: deporte, tiempo, distancia, pulso y potencia media; sin normalizada ni carga de intervals.icu", () => {
    const a = fusionar({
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
    });
    // Sin umbral de ritmo, el pulso da el TSS.
    const r = computeTSS(entradaTss(a), { ...UMBRALES, thresholdPaceSPerKm: null });
    expect(r.basis).toBe("hr");
    expect(r.tss).toBeGreaterThan(0);
  });
});

describe("la sesión de TrainingPeaks cuenta UNA vez en el PMC", () => {
  it("una sesión sola de TrainingPeaks con TSS suma en SU día y su disciplina", () => {
    const acts = resolverActividades([], [tp({ tss: 50, sport_type: "Run" })]);
    expect(cargaDiaria(acts, []).get("2026-08-20")).toEqual({ 3: 50 });
  });

  it("la misma sesión en intervals.icu y en TrainingPeaks → una carga, la de intervals.icu", () => {
    const acts = resolverActividades([icu({ id: "i1", tss: 60 })], [tp({ tss: 55 })]);
    expect(acts).toHaveLength(1);
    expect(cargaDiaria(acts, []).get("2026-08-20")).toEqual({ 2: 60 });
  });

  it("la fila de TrainingPeaks que no casa con nada también cuenta (otro día)", () => {
    const acts = resolverActividades(
      [icu({ id: "i1", tss: 60 })],
      [tp({ workout_day: "2026-08-19", start_date_local: "2026-08-19T00:00:00+00:00", tss: 40 })],
    );
    const carga = cargaDiaria(acts, []);
    expect(carga.get("2026-08-20")).toEqual({ 2: 60 });
    expect(carga.get("2026-08-19")).toEqual({ 2: 40 });
  });

  it("sin TSS (nuestro) no cuenta: el de TrainingPeaks no es carga", () => {
    const acts = resolverActividades([], [tp({ tss: null, tss_tp: 200 })]);
    expect(cargaDiaria(acts, []).size).toBe(0);
  });
});
