import { describe, it, expect } from "vitest";
import { toMethodologyPhaseCode } from "@/lib/methodologies/phase-mapping";

describe("toMethodologyPhaseCode — base phase", () => {
  it("'preparatorio_general' → 'base'", () => {
    expect(toMethodologyPhaseCode("preparatorio_general")).toBe("base");
  });

  it("'base' → 'base'", () => {
    expect(toMethodologyPhaseCode("base")).toBe("base");
  });

  it("'BASE' (uppercase) → 'base'", () => {
    expect(toMethodologyPhaseCode("BASE")).toBe("base");
  });

  it("unknown code → 'base' (default)", () => {
    expect(toMethodologyPhaseCode("unknown_code")).toBe("base");
  });

  it("empty string → 'base' (default)", () => {
    expect(toMethodologyPhaseCode("")).toBe("base");
  });

  it("'transicion' → 'base' (default)", () => {
    expect(toMethodologyPhaseCode("transicion")).toBe("base");
  });

  it("'descarga' → 'race' (taper: volumen recortado MANTENIENDO intensidad — Bosquet/Mujika)", () => {
    // buildDefaultMacro crea el meso descarga como taper pre-carrera: su
    // distribución de intensidad es la de competición; el recorte de volumen
    // lo ejecutan PHASE_VOLUME_FACTOR.taper + taperWeekPlan, no las zonas.
    expect(toMethodologyPhaseCode("descarga")).toBe("race");
  });
});

describe("toMethodologyPhaseCode — build phase", () => {
  it("'preparatorio_especial' → 'build'", () => {
    expect(toMethodologyPhaseCode("preparatorio_especial")).toBe("build");
  });

  it("'build' → 'build'", () => {
    expect(toMethodologyPhaseCode("build")).toBe("build");
  });

  it("'specific' → 'build'", () => {
    expect(toMethodologyPhaseCode("specific")).toBe("build");
  });

  it("'BUILD' (uppercase) → 'build'", () => {
    expect(toMethodologyPhaseCode("BUILD")).toBe("build");
  });
});

describe("toMethodologyPhaseCode — peak phase", () => {
  it("'peak' → 'peak'", () => {
    expect(toMethodologyPhaseCode("peak")).toBe("peak");
  });

  it("'pico' → 'peak'", () => {
    expect(toMethodologyPhaseCode("pico")).toBe("peak");
  });

  it("'afilamiento' → 'peak'", () => {
    expect(toMethodologyPhaseCode("afilamiento")).toBe("peak");
  });

  it("'pre_competicion' → 'peak'", () => {
    expect(toMethodologyPhaseCode("pre_competicion")).toBe("peak");
  });

  it("'pre_competi_X' → 'peak' (partial match)", () => {
    expect(toMethodologyPhaseCode("pre_competi_X")).toBe("peak");
  });
});

describe("toMethodologyPhaseCode — race phase", () => {
  it("'race' → 'race'", () => {
    expect(toMethodologyPhaseCode("race")).toBe("race");
  });

  it("'competicion' → 'race'", () => {
    expect(toMethodologyPhaseCode("competicion")).toBe("race");
  });

  it("'COMPETICION' (uppercase) → 'race'", () => {
    expect(toMethodologyPhaseCode("COMPETICION")).toBe("race");
  });
});
