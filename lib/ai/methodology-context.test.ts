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

  it("contains all four phase labels (BASE, BUILD, PEAK, RACE)", () => {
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
