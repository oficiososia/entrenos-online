/**
 * prompts/macro.test.ts — Unit tests for buildUserPrompt and buildSystemPrompt (macro mode).
 *
 * Cases:
 *   1. buildUserPrompt con methodology_description la incluye en INSTRUCCIONES DEL COACH
 *   2. buildUserPrompt con methodology_overrides la incluye en INSTRUCCIONES DEL COACH
 *   3. buildUserPrompt sin description ni overrides no incluye INSTRUCCIONES DEL COACH
 *   4. buildSystemPrompt devuelve prompt en español con reglas estrictas
 */

import { describe, it, expect } from "vitest";
import { buildUserPrompt, buildSystemPrompt } from "./macro";
import type { MacroUserPromptArgs } from "./macro";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const baseArgs: MacroUserPromptArgs = {
  athlete: {
    level_n: 4,
    ctl_actual: 55,
    ctl_objetivo: 85,
  },
  methodology: "Polarizado",
  tssInverse: {
    tss_semanal_promedio: 420,
    ramp_rate_diario: 0.8,
    is_safe: true,
  },
  mesocycles: [
    {
      order_index: 0,
      phase_label: "base",
      loading_pattern: "4+1",
      start_date: "2026-09-01",
      end_date: "2026-12-28",
      duration_weeks: 17,
    },
    {
      order_index: 1,
      phase_label: "peak",
      loading_pattern: "2+1",
      start_date: "2026-12-29",
      end_date: "2027-04-30",
      duration_weeks: 18,
    },
  ],
  weekSlots: [
    {
      mesocycle_index: 0,
      week_number: 1,
      type: "CARGA",
      intensity_multiplier: 1.0,
      target_tss: 420,
    },
  ],
  goalEvents: [
    {
      event_date: "2027-05-15",
      priority: "A",
      distance: "ironman",
    },
  ],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("buildMacroUserPrompt — methodology instructions", () => {
  it("buildUserPrompt con methodology_description la incluye en INSTRUCCIONES DEL COACH", () => {
    const desc =
      "Entrenamiento polarizado puro: 80% volumen Z1-Z2, 20% alta intensidad Z4-Z5. " +
      "No trabajar Z3 salvo en técnica. Prioridad en recuperación activa los lunes.";
    const prompt = buildUserPrompt({ ...baseArgs, methodology_description: desc });

    expect(prompt).toContain("INSTRUCCIONES DEL COACH");
    expect(prompt).toContain(desc);
    expect(prompt).toContain("sobreescriben los defaults");
    expect(prompt).toContain("Síguelas estrictamente");
  });

  it("buildUserPrompt con methodology_overrides la incluye en INSTRUCCIONES DEL COACH", () => {
    const overrides =
      "Añadir sesiones de fuerza los martes. Reducir volumen en semanas de calor.";
    const prompt = buildUserPrompt({ ...baseArgs, methodology_overrides: overrides });

    expect(prompt).toContain("INSTRUCCIONES DEL COACH");
    expect(prompt).toContain(overrides);
    expect(prompt).toContain("sobreescriben los defaults");
  });

  it("buildUserPrompt sin description ni overrides no incluye INSTRUCCIONES DEL COACH", () => {
    const prompt = buildUserPrompt(baseArgs);

    expect(prompt).not.toContain("INSTRUCCIONES DEL COACH");
  });

  it("cuando ambos description y overrides presentes, usa description (tiene prioridad)", () => {
    const desc =
      "Metodología personalizada: enfoque en la natación durante las primeras 8 semanas " +
      "de base. Distribución: 50% nat, 35% cic, 15% car.";
    const overrides = "Overrides adicionales que no deben aparecer prioritariamente.";
    const prompt = buildUserPrompt({
      ...baseArgs,
      methodology_description: desc,
      methodology_overrides: overrides,
    });

    // description takes precedence via ?? operator
    expect(prompt).toContain("INSTRUCCIONES DEL COACH");
    expect(prompt).toContain(desc);
    // overrides text is secondary — description ?? overrides, so desc wins
    expect(prompt).not.toContain(overrides);
  });
});

describe("buildMacroSystemPrompt", () => {
  it("devuelve prompt en español con reglas estrictas", () => {
    const prompt = buildSystemPrompt();

    expect(prompt).toContain("español");
    expect(prompt).toContain("REGLAS ESTRICTAS");
    expect(prompt).toContain("rationale");
  });

  it("indica que no debe calcular TSS ni modificar fechas", () => {
    const prompt = buildSystemPrompt();

    expect(prompt.toLowerCase()).toContain("tss");
    expect(prompt.toLowerCase()).toContain("fijos");
  });
});
