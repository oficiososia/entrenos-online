import { describe, expect, it } from "vitest";

import { fusionar } from "@/lib/actividades/fusion";
import { columnasDeActividad, filaParaLaFusion, soloLasColumnasFirmadas } from "./actividad-de-fila";
import { filaDeCrudo, COLUMNAS_TP } from "./filas";

const base = Object.fromEntries(COLUMNAS_TP.map((c) => [c, ""])) as Record<string, string>;

function hecha(extra: Record<string, string>) {
  const r = filaDeCrudo({ ...base, WorkoutDay: "2025-09-14", WorkoutType: "Bike", Title: "Larga", TimeTotalInHours: "3.4", ...extra });
  if (r.tipo !== "fila" || !r.fila.hecho) throw new Error("el fixture debería ser una fila hecha");
  return r.fila as typeof r.fila & { hecho: NonNullable<typeof r.fila.hecho> };
}

describe("columnasDeActividad — de la fila de TP a las columnas de la base", () => {
  it("convierte unidades: horas → segundos, la velocidad ya viene en m/s, la energía en kJ", () => {
    const c = columnasDeActividad(
      hecha({ DistanceInMeters: "96000", VelocityAverage: "7.84", VelocityMax: "14.1", Energy: "2100", PowerAverage: "195", PowerMax: "640" }),
    )!;
    expect(c).toMatchObject({
      workout_day: "2025-09-14",
      sport_type: "Ride",
      name: "Larga",
      moving_time_s: 12240, // 3,4 h
      distance_m: 96000,
      average_speed_ms: 7.84,
      max_speed: 14.1,
      kilojoules: 2100,
      average_watts: 195,
      max_watts: 640,
    });
  });

  it("el deporte sale de `deporteDeTp` (Strength → WeightTraining, Brick → Workout)", () => {
    expect(columnasDeActividad(hecha({ WorkoutType: "Strength" }))!.sport_type).toBe("WeightTraining");
    expect(columnasDeActividad(hecha({ WorkoutType: "Brick" }))!.sport_type).toBe("Workout");
    expect(columnasDeActividad(hecha({ WorkoutType: "Swim" }))!.sport_type).toBe("Swim");
  });

  it("un 0 en una medida es «no midió»: NULL, pero el 0 queda en `datos`", () => {
    const c = columnasDeActividad(
      hecha({ WorkoutType: "Strength", DistanceInMeters: "0", PowerAverage: "0", VelocityAverage: "0", CadenceAverage: "0", Rpe: "0" }),
    )!;
    expect(c.distance_m).toBeNull();
    expect(c.average_watts).toBeNull();
    expect(c.average_speed_ms).toBeNull();
    expect(c.average_cadence).toBeNull();
    expect(c.rpe).toBeNull();
    expect((c.datos as Record<string, string>).DistanceInMeters).toBe("0");
  });

  it("RPE, sensación, comentarios y el TSS/IF de TP (referencia)", () => {
    const c = columnasDeActividad(
      hecha({ Rpe: "6", Feeling: "3", AthleteComments: "  Buenas piernas ", CoachComments: "", TSS: "180.5", IF: "0.81" }),
    )!;
    expect(c).toMatchObject({ rpe: 6, sensacion: 3, comentario_atleta: "Buenas piernas", comentario_entrenador: null, tss_tp: 180.5, if_tp: 0.81 });
  });

  it("sin título, `name` es null; nunca escribe NUESTRO tss", () => {
    const c = columnasDeActividad(hecha({ Title: "" }))!;
    expect(c.name).toBeNull();
    expect(c).not.toHaveProperty("tss");
    expect(c).not.toHaveProperty("if_factor");
  });

  it("`datos` lleva solo las columnas de la lista firmada", () => {
    const f = hecha({ HeartRateAverage: "140" });
    const sucio = { ...f, crudo: { ...f.crudo, WeightKg: "70", SleepHours: "7" } };
    const c = columnasDeActividad(sucio)!;
    const d = c.datos as Record<string, string>;
    expect(Object.keys(d)).toHaveLength(45);
    expect(d).not.toHaveProperty("WeightKg");
    expect(d.HeartRateAverage).toBe("140");
    expect(soloLasColumnasFirmadas({ Title: "x", Otra: "y" })).toEqual({ Title: "x" });
  });

  it("un Day Off no es una sesión", () => {
    const f = hecha({});
    expect(columnasDeActividad({ ...f, tipo: "Day Off" })).toBeNull();
  });
});

describe("filaParaLaFusion — la misma sesión con la forma que lee la fusión", () => {
  it("funde como una actividad solo de TrainingPeaks: sin hora, con su pulso y su RPE", () => {
    const c = columnasDeActividad(hecha({ WorkoutType: "Run", HeartRateAverage: "150", Rpe: "7", TimeTotalInHours: "1" }))!;
    const a = fusionar({ strava: null, intervals: null, tp: filaParaLaFusion(c, { id: "tp-x", athleteId: "a1" }) });
    expect(a).toMatchObject({ fuentes: ["trainingpeaks"], sin_hora: true, sport_type: "Run", average_heartrate: 150, rpe: 7, moving_time_s: 3600 });
    expect(a.start_date_local.slice(0, 10)).toBe("2025-09-14");
  });
});
