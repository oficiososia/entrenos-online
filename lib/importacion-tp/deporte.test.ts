import { describe, expect, it } from "vitest";

import { sportToDiscipline } from "@/lib/actividades/discipline";
import { familiaDeporte } from "@/lib/actividades/fusion";
import { DEPORTE_GENERICO, deporteDeTp } from "./deporte";

describe("deporteDeTp", () => {
  it("traduce los tipos que TrainingPeaks tiene al vocabulario de Strava", () => {
    expect(deporteDeTp("Bike")).toBe("Ride");
    expect(deporteDeTp("Run")).toBe("Run");
    expect(deporteDeTp("Swim")).toBe("Swim");
    expect(deporteDeTp("Strength")).toBe("WeightTraining");
    expect(deporteDeTp("MTB")).toBe("MountainBikeRide");
    expect(deporteDeTp("Walk")).toBe("Walk");
    expect(deporteDeTp("XC-Ski")).toBe("NordicSki");
    expect(deporteDeTp("Rowing")).toBe("Rowing");
  });

  it("Brick, Custom, Other y lo desconocido entran como «Workout» (no se pierden)", () => {
    for (const tipo of ["Brick", "Custom", "Other", "X-Train", "Algo Nuevo", ""]) {
      expect(deporteDeTp(tipo)).toBe(DEPORTE_GENERICO);
    }
    expect(DEPORTE_GENERICO).toBe("Workout");
  });

  it("Day Off no es una sesión: null (con cualquier espaciado y mayúsculas)", () => {
    expect(deporteDeTp("Day Off")).toBeNull();
    expect(deporteDeTp("day off")).toBeNull();
    expect(deporteDeTp("DayOff")).toBeNull();
  });

  it("tolera mayúsculas y espacios alrededor", () => {
    expect(deporteDeTp("  bike ")).toBe("Ride");
    expect(deporteDeTp("SWIM")).toBe("Swim");
    expect(deporteDeTp("xc ski")).toBe("NordicSki");
  });

  it("encaja con lo de aguas abajo: disciplina del PMC y familia para casar con Strava", () => {
    // Bici, carrera y nado cuentan en el PMC; el resto, no (como con Strava).
    expect(sportToDiscipline(deporteDeTp("Bike"))).toBe("ciclismo");
    expect(sportToDiscipline(deporteDeTp("MTB"))).toBe("ciclismo");
    expect(sportToDiscipline(deporteDeTp("Run"))).toBe("carrera");
    expect(sportToDiscipline(deporteDeTp("Swim"))).toBe("natacion");
    expect(sportToDiscipline(deporteDeTp("Strength"))).toBeNull();
    expect(sportToDiscipline(deporteDeTp("Brick"))).toBeNull();
    // La misma familia que su equivalente de Strava: así se funden por día.
    expect(familiaDeporte(deporteDeTp("Bike"))).toBe(familiaDeporte("VirtualRide"));
    expect(familiaDeporte(deporteDeTp("MTB"))).toBe(familiaDeporte("Ride"));
    expect(familiaDeporte(deporteDeTp("Strength"))).toBe(familiaDeporte("WeightTraining"));
  });
});
