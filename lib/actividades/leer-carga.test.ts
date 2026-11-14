// ESPEJO de entrenos-atleta/lib/actividades/leer-carga.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * `soloCarga` (`leer.ts`, 14-nov-2026): el PMC lee solo `ICU_CARGA` y
 * `TP_CARGA`. Esto comprueba que, con SOLO esas columnas, la fusión da las
 * MISMAS actividades y los mismos campos que usan la carga (`cargaDiaria`) y
 * el «hecho del día» (`aActividadDelDia`) que con las filas enteras: si un día
 * la pareja intervals.icu ↔ TrainingPeaks o el TSS dependieran de otra
 * columna, el CTL cambiaría en silencio y este test caería.
 */
import { describe, expect, it } from "vitest";

import { resolverActividades, type Actividad, type FilaIntervals, type FilaTp } from "./fusion";
import { ICU_CARGA, ICU_CARGA_EXTRA, TP_CARGA } from "./leer";

const solo = <T extends object>(fila: T, columnas: readonly string[]): T =>
  Object.fromEntries(Object.entries(fila).filter(([k]) => columnas.includes(k))) as T;

const CAMPOS_DE_LA_CARGA = [
  "id", "start_date_local", "sport_type", "tss", "matched_assignment_id",
  "moving_time_s", "elapsed_time_s", "manual_pair",
] as const;
const deLaCarga = (a: Actividad) => Object.fromEntries(CAMPOS_DE_LA_CARGA.map((c) => [c, a[c] ?? null]));

const icu = (o: Partial<FilaIntervals> & { id: string; start_date_local: string }): FilaIntervals =>
  ({
    athlete_id: "a1", source: "GARMIN_CONNECT", external_id: "x", start_date: o.start_date_local + "Z",
    type: "Ride", name: "Rodaje", description: "texto", distance_m: 30000, moving_time_s: 3600,
    elapsed_time_s: 3700, total_elevation_gain: 200, average_speed: 8, average_heartrate: 140,
    max_heartrate: 170, average_watts: 180, weighted_average_watts: 190, average_cadence: 85,
    calories: 700, pool_length: null, trainer: false, device_name: "Edge", matched_assignment_id: null,
    max_speed: 15, max_watts: 600, kilojoules: 650, has_heartrate: true, device_watts: true,
    commute: false, tss: 60, if_factor: 0.8, manual_pair: false, ...o,
  }) as FilaIntervals;

const tp = (o: Partial<FilaTp> & { id: string; workout_day: string }): FilaTp =>
  ({
    athlete_id: "a1", start_date_local: `${o.workout_day}T00:00:00`, sport_type: "Bike", name: "Rodaje TP",
    moving_time_s: 3550, distance_m: 29500, average_heartrate: 141, max_heartrate: 171, average_watts: 181,
    max_watts: 590, kilojoules: 640, average_speed_ms: 8.1, max_speed: 14, average_cadence: 84,
    max_cadence: 110, rpe: 6, sensacion: 3, tss: 58, if_factor: 0.79, tss_tp: 61, if_tp: 0.8,
    comentario_atleta: null, comentario_entrenador: null, ...o,
  }) as FilaTp;

const INTERVALS: FilaIntervals[] = [
  icu({ id: "i1", start_date_local: "2026-10-01T08:00:00" }),
  icu({ id: "i2", start_date_local: "2026-10-02T07:00:00", type: "Run", moving_time_s: 2400, tss: null, matched_assignment_id: "s1", manual_pair: true }),
  icu({ id: "i3", start_date_local: "2026-10-02T19:00:00", type: "Swim", moving_time_s: 1800, tss: 30 }),
  icu({ id: "i4", start_date_local: "2026-10-03T09:00:00", moving_time_s: null, elapsed_time_s: 5000, tss: 80 }),
  icu({ id: "i5", start_date_local: "2026-10-04T09:00:00", type: "WeightTraining", moving_time_s: 2700, tss: null }),
];
const TRAININGPEAKS: FilaTp[] = [
  tp({ id: "tp-00000000-0000-0000-0000-000000000001", workout_day: "2026-10-01" }),
  tp({ id: "tp-00000000-0000-0000-0000-000000000002", workout_day: "2026-10-02", sport_type: "Run", moving_time_s: 2450, tss: 41 }),
  tp({ id: "tp-00000000-0000-0000-0000-000000000003", workout_day: "2026-10-02", sport_type: "Swim", moving_time_s: 9000 }),
  tp({ id: "tp-00000000-0000-0000-0000-000000000004", workout_day: "2026-10-03", moving_time_s: 4900, tss: null }),
  tp({ id: "tp-00000000-0000-0000-0000-000000000005", workout_day: "2026-10-05", sport_type: "Strength", tss: null }),
  tp({ id: "tp-00000000-0000-0000-0000-000000000006", workout_day: "2026-10-06", sport_type: null, moving_time_s: null }),
];

describe("soloCarga: la fusión con las columnas de la carga es la de siempre", () => {
  it("mismas actividades y mismos campos de carga (con las columnas de la migración)", () => {
    const enteras = resolverActividades(INTERVALS, TRAININGPEAKS).map(deLaCarga);
    const estrechas = resolverActividades(
      INTERVALS.map((f) => solo(f, [...ICU_CARGA, ...ICU_CARGA_EXTRA])),
      TRAININGPEAKS.map((f) => solo(f, TP_CARGA)),
    ).map(deLaCarga);
    expect(estrechas).toEqual(enteras);
    expect(enteras.length).toBeGreaterThan(5);
  });

  it("y sin las columnas de la migración (sin `tss` ni `manual_pair` en intervals.icu)", () => {
    const sinExtra = (f: FilaIntervals) => ({ ...f, tss: undefined, manual_pair: undefined, if_factor: undefined, max_speed: undefined, max_watts: undefined, kilojoules: undefined, has_heartrate: undefined, device_watts: undefined, commute: undefined });
    const enteras = resolverActividades(INTERVALS.map(sinExtra), TRAININGPEAKS).map(deLaCarga);
    const estrechas = resolverActividades(
      INTERVALS.map((f) => solo(sinExtra(f), ICU_CARGA)),
      TRAININGPEAKS.map((f) => solo(f, TP_CARGA)),
    ).map(deLaCarga);
    expect(estrechas).toEqual(enteras);
  });
});
