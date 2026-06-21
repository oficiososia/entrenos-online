/**
 * Unit tests for buildMethodologyPromptSection (pure string-builder).
 *
 * Imports from the pure @/lib/ai/methodology-prompt module (no server-only
 * guard) so this test runs cleanly in the jsdom vitest environment.
 * fetchMethodologyAiContextByPeriodizationId is NOT tested here (requires
 * a real Supabase client — out of scope for unit tests).
 */
import { describe, it, expect } from "vitest";

import {
  buildMethodologyPromptSection,
  type MethodologyAiContext,
} from "@/lib/ai/methodology-prompt";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeCtx(overrides: Partial<MethodologyAiContext> = {}): MethodologyAiContext {
  return {
    methodology_code: "polarized_80_20",
    methodology_name: "80/20 Polarizada",
    ai_system_instructions: "Mantén el 80% en Z1-Z2.",
    phases: {
      base: {
        phase_focus: "Construcción aeróbica",
        ai_guidance: "Usa rodajes largos en Z1.",
        weekly_pattern: "5 sesiones: 4 Z1 + 1 Z3",
        warnings: ["Evitar sobreentrenar", "Descanso suficiente"],
        tss_weekly_min: 300,
        tss_weekly_max: 450,
      },
      build: {
        phase_focus: "Desarrollar capacidad de trabajo",
        ai_guidance: "Introduce intervalos Z4.",
        weekly_pattern: "5 sesiones: 3 Z1 + 2 Z4",
        warnings: [],
        tss_weekly_min: 400,
        tss_weekly_max: 600,
      },
      peak: {
        phase_focus: "Agudizar la forma",
        ai_guidance: "Reduce volumen, mantén intensidad.",
        weekly_pattern: "4 sesiones con un Z5",
        warnings: ["No añadir carga nueva"],
        tss_weekly_min: 250,
        tss_weekly_max: 350,
      },
      race: {
        phase_focus: "Competición",
        ai_guidance: "Solo activación.",
        weekly_pattern: "2-3 sesiones cortas",
        warnings: [],
        tss_weekly_min: null,
        tss_weekly_max: null,
      },
    },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("buildMethodologyPromptSection — content", () => {
  it("contains the methodology name in the output", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    expect(output).toContain("80/20 Polarizada");
  });

  it("contains all four legacy phase labels (BASE, BUILD, PEAK, RACE) for legacy ctx", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    expect(output).toContain("BASE");
    expect(output).toContain("BUILD");
    expect(output).toContain("PEAK");
    expect(output).toContain("RACE");
  });

  it("contains ai_system_instructions for the methodology", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    expect(output).toContain("Mantén el 80% en Z1-Z2.");
  });

  it("includes weekly_pattern for each phase", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    expect(output).toContain("5 sesiones: 4 Z1 + 1 Z3"); // base
    expect(output).toContain("5 sesiones: 3 Z1 + 2 Z4"); // build
    expect(output).toContain("4 sesiones con un Z5"); // peak
    expect(output).toContain("2-3 sesiones cortas"); // race
  });

  it("includes TSS range for phases with numeric values", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    expect(output).toContain("300"); // tss_weekly_min base
    expect(output).toContain("450"); // tss_weekly_max base
  });

  it("includes warning items from phases that have warnings", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    expect(output).toContain("Evitar sobreentrenar");
    expect(output).toContain("Descanso suficiente");
    expect(output).toContain("No añadir carga nueva");
  });

  it("does not emit a stray '- ' line for phases with empty warnings array", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    // Build and race have no warnings — there should be no bare '- ' bullet
    // We check the build section: between BUILD and PEAK should have no stray "- "
    const buildSection = output.split("#### PEAK")[0].split("#### BUILD")[1] ?? "";
    // No warnings lines starting with "- " should appear
    expect(buildSection).not.toMatch(/^- /m);
  });

  it("uses '?' for null tss_weekly_min and tss_weekly_max", () => {
    const output = buildMethodologyPromptSection(makeCtx());
    // race phase has null min/max
    const raceSection = output.split("#### RACE")[1] ?? "";
    expect(raceSection).toContain("?–?");
  });
});

// ---------------------------------------------------------------------------
// Tests: new 6-phase real codes rendering
// ---------------------------------------------------------------------------

describe("buildMethodologyPromptSection — 6-phase real codes", () => {
  function make6PhaseCtx(): MethodologyAiContext {
    return {
      methodology_code: "polarized_80_20",
      methodology_name: "80/20 Polarizada",
      ai_system_instructions: "Mantén el 80% en Z1-Z2.",
      phases: {
        base: {
          phase_focus: "Base aeróbica",
          ai_guidance: "Rodajes largos Z1.",
          weekly_pattern: "5 sesiones Z1",
          warnings: [],
          tss_weekly_min: 300,
          tss_weekly_max: 450,
        },
        especifico: {
          phase_focus: "Capacidad específica",
          ai_guidance: "Intervalos Z4 dos veces.",
          weekly_pattern: "5 sesiones: 3 Z1 + 2 Z4",
          warnings: [],
          tss_weekly_min: 450,
          tss_weekly_max: 600,
        },
        pico: {
          phase_focus: "Agudeza competitiva",
          ai_guidance: "Reducir volumen, intervalos cortos Z5.",
          weekly_pattern: "4 sesiones: 2 Z1 + 2 Z5",
          warnings: ["No añadir carga nueva"],
          tss_weekly_min: 350,
          tss_weekly_max: 500,
        },
        descarga: {
          phase_focus: "Taper pre-carrera",
          ai_guidance: "Un activador semanal, resto Z1.",
          weekly_pattern: "3 sesiones: 2 Z1 + 1 activador",
          warnings: [],
          tss_weekly_min: 180,
          tss_weekly_max: 280,
        },
        transicion: {
          phase_focus: "Recuperación activa",
          ai_guidance: "Actividad libre sin estructura.",
          weekly_pattern: "3-4 sesiones libres",
          warnings: [],
          tss_weekly_min: 100,
          tss_weekly_max: 200,
        },
        mantenimiento: {
          phase_focus: "Retener base aeróbica",
          ai_guidance: "1 sesión HIT, resto Z1.",
          weekly_pattern: "4 sesiones: 3 Z1 + 1 HIT",
          warnings: [],
          tss_weekly_min: 250,
          tss_weekly_max: 400,
        },
      },
    };
  }

  it("renders all 6 real phase labels in the output", () => {
    const output = buildMethodologyPromptSection(make6PhaseCtx());
    expect(output).toContain("#### BASE");
    expect(output).toContain("#### ESPECIFICO");
    expect(output).toContain("#### PICO");
    expect(output).toContain("#### DESCARGA");
    expect(output).toContain("#### TRANSICION");
    expect(output).toContain("#### MANTENIMIENTO");
  });

  it("renders real phases before any legacy phases when both are present", () => {
    const ctx: MethodologyAiContext = {
      ...make6PhaseCtx(),
      phases: {
        ...make6PhaseCtx().phases,
        build: {
          phase_focus: "legacy build",
          ai_guidance: "Legacy build guidance.",
          weekly_pattern: "legacy",
          warnings: [],
          tss_weekly_min: null,
          tss_weekly_max: null,
        },
      },
    };
    const output = buildMethodologyPromptSection(ctx);
    const especificoIdx = output.indexOf("#### ESPECIFICO");
    const buildIdx = output.indexOf("#### BUILD");
    // When real phases are present, legacy phases should not be rendered
    // (they would duplicate the content). build should not appear.
    expect(buildIdx).toBe(-1);
    expect(especificoIdx).toBeGreaterThan(-1);
  });

  it("renders phase focus from especifico", () => {
    const output = buildMethodologyPromptSection(make6PhaseCtx());
    expect(output).toContain("Capacidad específica");
  });

  it("renders warnings for pico", () => {
    const output = buildMethodologyPromptSection(make6PhaseCtx());
    expect(output).toContain("No añadir carga nueva");
  });

  it("renders TSS range for descarga", () => {
    const output = buildMethodologyPromptSection(make6PhaseCtx());
    const descargaSection = output.split("#### DESCARGA")[1]?.split("####")[0] ?? "";
    expect(descargaSection).toContain("180");
    expect(descargaSection).toContain("280");
  });

  it("includes system instructions even with 6-phase context", () => {
    const output = buildMethodologyPromptSection(make6PhaseCtx());
    expect(output).toContain("Mantén el 80% en Z1-Z2.");
  });
});
