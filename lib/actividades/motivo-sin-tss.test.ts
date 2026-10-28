import { describe, expect, it } from "vitest";

import { computeTSS, type ActivityForTss, type PhysiologyThresholds } from "@/lib/actividades/metrics";
import { MOTIVO_FUERZA, motivoSinTss } from "./motivo-sin-tss";

const NADA: PhysiologyThresholds = { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };
const sesion = (extra: Partial<ActivityForTss>): ActivityForTss => ({
  sportType: "Ride",
  movingTimeS: 3600,
  distanceM: null,
  averageHeartrate: null,
  weightedAverageWatts: null,
  averageWatts: null,
  ...extra,
});

describe("motivoSinTss — el porqué en palabras del entrenador", () => {
  it("bici con potencia y pulso, atleta sin umbrales: con cualquiera de los dos habría TSS", () => {
    expect(motivoSinTss(sesion({ averageWatts: 200, averageHeartrate: 140 }), NADA)).toBe("falta FTP o FC umbral");
  });

  it("bici con potencia y solo FC umbral: SÍ hay TSS (por pulso) y el motivo es null", () => {
    const t = { ...NADA, thresholdHr: 170 };
    expect(motivoSinTss(sesion({ averageWatts: 200, averageHeartrate: 140 }), t)).toBeNull();
  });

  it("bici con potencia y sin pulso: solo el FTP la desbloquea", () => {
    expect(motivoSinTss(sesion({ averageWatts: 200 }), { ...NADA, thresholdHr: 170 })).toBe("falta FTP");
  });

  it("carrera: ritmo umbral o FC umbral, y la distancia mínima cuenta como dato", () => {
    const run = sesion({ sportType: "Run", distanceM: 10000, averageHeartrate: 150 });
    expect(motivoSinTss(run, NADA)).toBe("falta ritmo umbral o FC umbral");
    // Menos de 100 m es GPS basura: sin esa base, solo el pulso sirve.
    expect(motivoSinTss({ ...run, distanceM: 50 }, NADA)).toBe("falta FC umbral");
  });

  it("nado: el CSS", () => {
    expect(motivoSinTss(sesion({ sportType: "Swim", distanceM: 2000 }), NADA)).toBe("falta CSS (ritmo umbral de nado)");
  });

  it("el resto: solo el pulso", () => {
    expect(motivoSinTss(sesion({ sportType: "Workout", averageHeartrate: 120 }), NADA)).toBe("falta FC umbral");
  });

  it("fuerza: no suma TSS por doctrina, con o sin umbrales y con o sin pulso", () => {
    const todo = { ftpWatts: 250, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 270, cssSwimSPer100m: 90 };
    expect(motivoSinTss(sesion({ sportType: "WeightTraining", averageHeartrate: 120 }), NADA)).toBe(MOTIVO_FUERZA);
    expect(motivoSinTss(sesion({ sportType: "WeightTraining", averageHeartrate: 120 }), todo)).toBe(MOTIVO_FUERZA);
    expect(motivoSinTss(sesion({ sportType: "Crossfit" }), todo)).toBe(MOTIVO_FUERZA);
  });

  it("aguas abiertas es nado: el CSS", () => {
    expect(motivoSinTss(sesion({ sportType: "OpenWaterSwim", distanceM: 2000 }), NADA)).toBe("falta CSS (ritmo umbral de nado)");
  });

  it("si es la SESIÓN la que no trae datos, el motivo es de la sesión y no del atleta", () => {
    const todo = { ftpWatts: 250, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 270, cssSwimSPer100m: 90 };
    expect(motivoSinTss(sesion({ sportType: "Ride" }), todo)).toBe("la sesión no trae pulso ni potencia");
    expect(motivoSinTss(sesion({ sportType: "Run" }), todo)).toBe("la sesión no trae pulso ni distancia");
    expect(motivoSinTss(sesion({ sportType: "Workout" }), todo)).toBe("la sesión no trae pulso");
    expect(motivoSinTss(sesion({ movingTimeS: null, averageHeartrate: 130 }), todo)).toBe("la sesión no trae duración");
  });

  it("coincide con computeTSS: hay motivo SI Y SOLO SI computeTSS no da TSS", () => {
    const umbrales: PhysiologyThresholds[] = [
      NADA,
      { ...NADA, ftpWatts: 250 },
      { ...NADA, thresholdHr: 170 },
      { ...NADA, thresholdPaceSPerKm: 270 },
      { ...NADA, cssSwimSPer100m: 90 },
      { ftpWatts: 250, thresholdHr: 170, maxHr: 190, thresholdPaceSPerKm: 270, cssSwimSPer100m: 90 },
    ];
    const deportes = ["Ride", "Run", "Swim", "WeightTraining", "Workout", null];
    const datos: Array<Partial<ActivityForTss>> = [
      {},
      { averageWatts: 200 },
      { averageHeartrate: 140 },
      { distanceM: 8000 },
      { averageWatts: 200, averageHeartrate: 140, distanceM: 8000 },
      { movingTimeS: null, averageHeartrate: 140 },
    ];
    for (const t of umbrales)
      for (const sportType of deportes)
        for (const d of datos) {
          const a = sesion({ sportType, ...d });
          const hayTss = computeTSS(a, t).tss != null;
          expect(motivoSinTss(a, t) === null, JSON.stringify({ t, sportType, d })).toBe(hayTss);
        }
  });
});
