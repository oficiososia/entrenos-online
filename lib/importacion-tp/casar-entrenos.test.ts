import { describe, expect, it } from "vitest";

import { TOLERANCIA_DURACION_TP_S } from "@/lib/actividades/reglas";
import { casarEntrenos, type EntrenoACasar, type SesionACasar } from "./casar-entrenos";

const entreno = (dia: string, deporte: string | null, duracionS: number | null): EntrenoACasar => ({ dia, deporte, duracionS });
const sesion = (id: string, dia: string, deporte: string | null, duracionS: number | null): SesionACasar => ({ id, dia, deporte, duracionS });

describe("casarEntrenos — la regla de emparejarTp (día, familia, duración)", () => {
  it("mismo día, misma familia y duración a ±10 %: casa", () => {
    expect(casarEntrenos([entreno("2026-05-09", "Ride", 3600)], [sesion("s1", "2026-05-09", "Ride", 3500)])).toEqual(["s1"]);
    // La familia, no el tipo exacto: una de montaña es bici.
    expect(casarEntrenos([entreno("2026-05-09", "Ride", 3600)], [sesion("s1", "2026-05-09", "MountainBikeRide", 3600)])).toEqual(["s1"]);
  });

  it("otro día, otra familia o fuera de la tolerancia: no casa", () => {
    expect(casarEntrenos([entreno("2026-05-09", "Ride", 3600)], [sesion("s1", "2026-05-10", "Ride", 3600)])).toEqual([null]);
    expect(casarEntrenos([entreno("2026-05-09", "Ride", 3600)], [sesion("s1", "2026-05-09", "Run", 3600)])).toEqual([null]);
    expect(casarEntrenos([entreno("2026-05-09", "Ride", 3600)], [sesion("s1", "2026-05-09", "Ride", 2400)])).toEqual([null]);
  });

  it("en una sesión corta vale el margen absoluto de TrainingPeaks (180 s), aunque pase del 10 %", () => {
    const corta = 6 * 60;
    expect(casarEntrenos([entreno("2026-05-09", "Swim", corta)], [sesion("s1", "2026-05-09", "Swim", corta + TOLERANCIA_DURACION_TP_S)])).toEqual(["s1"]);
    expect(casarEntrenos([entreno("2026-05-09", "Swim", corta)], [sesion("s1", "2026-05-09", "Swim", corta + TOLERANCIA_DURACION_TP_S + 60)])).toEqual([null]);
  });

  it("un fichero sin deporte (multideporte) no descarta por deporte: casa por día y duración", () => {
    expect(casarEntrenos([entreno("2026-05-09", null, 7200)], [sesion("s1", "2026-05-09", "Workout", 7100)])).toEqual(["s1"]);
  });

  it("doble sesión del mismo deporte el mismo día: cada fichero con la de duración más cercana, uno a uno", () => {
    const r = casarEntrenos(
      [entreno("2026-05-09", "Ride", 3700), entreno("2026-05-09", "Ride", 5300)],
      [sesion("larga", "2026-05-09", "Ride", 5400), sesion("corta", "2026-05-09", "Ride", 3600)],
    );
    expect(r).toEqual(["corta", "larga"]);
  });

  it("dos copias del mismo fichero no reclaman la misma sesión: la segunda se queda sin casar", () => {
    const r = casarEntrenos(
      [entreno("2026-05-09", "Ride", 3600), entreno("2026-05-09", "Ride", 3600)],
      [sesion("s1", "2026-05-09", "Ride", 3600)],
    );
    expect(r.filter((x) => x === "s1")).toHaveLength(1);
    expect(r).toContain(null);
  });

  it("el resultado no depende del orden en que llegan", () => {
    const e = [entreno("2026-05-09", "Ride", 3700), entreno("2026-05-09", "Ride", 5300)];
    const s = [sesion("larga", "2026-05-09", "Ride", 5400), sesion("corta", "2026-05-09", "Ride", 3600)];
    expect(casarEntrenos([...e].reverse(), [...s].reverse())).toEqual(["larga", "corta"]);
  });
});
