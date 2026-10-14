import { describe, expect, it } from "vitest";

import {
  fourPhaseFromMotorPhase,
  motorPhaseFromTrainingPhaseCode,
  motorPhaseFromTrainingPhaseCodeOrNull,
  isTrainingPhaseCode,
  TRAINING_PHASE_CODES,
  type MotorPhase,
} from "./phase-map";

describe("motorPhaseFromTrainingPhaseCode", () => {
  it("mapea los codigos reales de fase (espanol) a la meta-fase del motor", () => {
    // Los 6 training_phases.code que existen en la DB.
    expect(motorPhaseFromTrainingPhaseCode("base")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode("especifico")).toBe("build");
    expect(motorPhaseFromTrainingPhaseCode("pico")).toBe("peak");
    expect(motorPhaseFromTrainingPhaseCode("descarga")).toBe("taper");
    expect(motorPhaseFromTrainingPhaseCode("transicion")).toBe("recovery");
    expect(motorPhaseFromTrainingPhaseCode("mantenimiento")).toBe("base");
  });

  it("normaliza mayusculas", () => {
    expect(motorPhaseFromTrainingPhaseCode("PICO")).toBe("peak");
    expect(motorPhaseFromTrainingPhaseCode("Especifico")).toBe("build");
  });

  it("cae a 'base' ante codigo desconocido", () => {
    expect(motorPhaseFromTrainingPhaseCode("cualquiera")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode("")).toBe("base");
  });

  it("cae a 'base' ante null o undefined", () => {
    expect(motorPhaseFromTrainingPhaseCode(null)).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode(undefined)).toBe("base");
  });

  it("no confunde la meta-fase ya en ingles que no es codigo real (build/peak/race/recovery)", () => {
    // Estos NO son codigos de training_phases.code, asi que caen a base.
    expect(motorPhaseFromTrainingPhaseCode("build")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode("peak")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode("race")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode("recovery")).toBe("base");
  });
});

describe("motorPhaseFromTrainingPhaseCodeOrNull", () => {
  it("devuelve la meta-fase para codigos reales", () => {
    expect(motorPhaseFromTrainingPhaseCodeOrNull("descarga")).toBe("taper");
    expect(motorPhaseFromTrainingPhaseCodeOrNull("mantenimiento")).toBe("base");
  });

  it("distingue 'desconocido' de 'mapea a base'", () => {
    // "base" y "mantenimiento" mapean a base; "afilamiento" es desconocido.
    expect(motorPhaseFromTrainingPhaseCodeOrNull("base")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCodeOrNull("afilamiento")).toBeNull();
    expect(motorPhaseFromTrainingPhaseCodeOrNull("")).toBeNull();
    expect(motorPhaseFromTrainingPhaseCodeOrNull(null)).toBeNull();
    expect(motorPhaseFromTrainingPhaseCodeOrNull(undefined)).toBeNull();
  });
});

describe("fourPhaseFromMotorPhase", () => {
  it("colapsa las 6 meta-fases a las 4 del modelo de zonas", () => {
    const collapsed: Record<MotorPhase, string> = {
      base: fourPhaseFromMotorPhase("base"),
      build: fourPhaseFromMotorPhase("build"),
      peak: fourPhaseFromMotorPhase("peak"),
      race: fourPhaseFromMotorPhase("race"),
      taper: fourPhaseFromMotorPhase("taper"),
      recovery: fourPhaseFromMotorPhase("recovery"),
    };

    expect(collapsed).toEqual({
      base: "base",
      build: "build",
      peak: "peak",
      race: "race",
      taper: "race", // volumen recortado MANTENIENDO intensidad (Bosquet/Mujika)
      recovery: "base", // transicion post-competicion: carga baja
    });
  });
});

describe("TRAINING_PHASE_CODES (vocabulario cerrado de training_phases.code)", () => {
  it("son los seis canónicos y todos tienen traducción", () => {
    expect([...TRAINING_PHASE_CODES]).toEqual([
      "base", "especifico", "pico", "descarga", "transicion", "mantenimiento",
    ]);
    for (const c of TRAINING_PHASE_CODES) {
      expect(isTrainingPhaseCode(c)).toBe(true);
      expect(motorPhaseFromTrainingPhaseCodeOrNull(c)).not.toBeNull();
    }
    expect(isTrainingPhaseCode("build")).toBe(false);
    expect(isTrainingPhaseCode("constructor")).toBe(false);
  });
});
