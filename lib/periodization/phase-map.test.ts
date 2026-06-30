import { describe, expect, it } from "vitest";

import { motorPhaseFromTrainingPhaseCode } from "./phase-map";

describe("motorPhaseFromTrainingPhaseCode", () => {
  it("mapea los codigos reales de fase (espanol) a la meta-fase del motor", () => {
    expect(motorPhaseFromTrainingPhaseCode("base")).toBe("base");
    expect(motorPhaseFromTrainingPhaseCode("especifico")).toBe("build");
    expect(motorPhaseFromTrainingPhaseCode("pico")).toBe("peak");
    expect(motorPhaseFromTrainingPhaseCode("descarga")).toBe("taper");
    expect(motorPhaseFromTrainingPhaseCode("transicion")).toBe("recovery");
  });

  it("cae a 'base' ante codigo desconocido", () => {
    expect(motorPhaseFromTrainingPhaseCode("mantenimiento")).toBe("base");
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
