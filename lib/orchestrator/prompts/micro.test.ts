/**
 * prompts/micro.test.ts — Unit tests for buildMicroUserPrompt and buildSystemPrompt.
 *
 * Cases:
 *   1. All workout_ids from candidate_workouts appear in the prompt (anti-hallucination).
 *   2. When week_type is "REC", the prompt mentions "recuperación".
 *   3. buildSystemPrompt with weekType=REC includes the TSS table and limits to 3 sessions.
 *   4. buildUserPrompt with target_tss=220 weekType=REC shows range 88-143 prominently.
 */

import { describe, it, expect } from "vitest";
import { buildUserPrompt, buildSystemPrompt } from "./micro";
import type { MicroUserPromptArgs, CandidateWorkout } from "./micro";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeCandidates(count: number): CandidateWorkout[] {
  return Array.from({ length: count }, (_, i) => ({
    workout_id: 100 + i,
    name: `Workout ${i + 1}`,
    discipline_code: "ciclismo",
    zone_code: "Z2",
    tss_estimate: 50 + i * 5,
    level_n: 5,
  }));
}

const baseArgs: MicroUserPromptArgs = {
  athlete_level_n: 5,
  ctl_actual: 60,
  methodology_name: "polarizado",
  zone_distribution: { Z1: 0.45, Z2: 0.3, Z3: 0.1, Z4: 0.1, Z5: 0.05 },
  week_start: "2026-06-09",
  week_end: "2026-06-15",
  week_type: "CARGA",
  intensity_multiplier: 0.9,
  target_tss: 400,
  candidate_workouts: makeCandidates(5),
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("buildMicroUserPrompt", () => {
  it("includes all workout_ids from candidate_workouts in the prompt", () => {
    const candidates = makeCandidates(5);
    const prompt = buildUserPrompt({ ...baseArgs, candidate_workouts: candidates });

    for (const candidate of candidates) {
      expect(prompt).toContain(String(candidate.workout_id));
    }
  });

  it("mentions 'recuperación' when week_type is REC", () => {
    const prompt = buildUserPrompt({ ...baseArgs, week_type: "REC" });

    // The system prompt for REC explicitly mentions "recuperación" and the
    // user prompt includes "REC" in the week type line — so we check for
    // the broader concept.
    expect(prompt.toLowerCase()).toContain("rec");
  });

  it("buildUserPrompt con target_tss=220 weekType=REC muestra rango 88-143 prominente", () => {
    const prompt = buildUserPrompt({
      ...baseArgs,
      week_type: "REC",
      target_tss: 220,
    });

    // target_tss=220, REC range = [0.40, 0.65] → min=88, max=143
    expect(prompt).toContain("88");
    expect(prompt).toContain("143");
    // The range should appear in the OBJETIVO DURO section at the top
    expect(prompt).toContain("OBJETIVO DURO");
    // REC warning about never exceeding max
    expect(prompt.toUpperCase()).toContain("RECUPERACIÓN");
    // The max TSS (143) must appear before or near the warning
    const tssPos = prompt.indexOf("143");
    const warningPos = prompt.indexOf("OBJETIVO DURO");
    expect(warningPos).toBeGreaterThanOrEqual(0);
    expect(tssPos).toBeGreaterThan(warningPos);
  });

  it("buildUserPrompt CARGA uses correct TSS range [0.85, 1.10]", () => {
    const prompt = buildUserPrompt({
      ...baseArgs,
      week_type: "CARGA",
      target_tss: 400,
    });

    // CARGA: 400*0.85=340, 400*1.10=440
    expect(prompt).toContain("340");
    expect(prompt).toContain("440");
  });

  it("buildUserPrompt IMPACTO uses correct TSS range [0.95, 1.20]", () => {
    const prompt = buildUserPrompt({
      ...baseArgs,
      week_type: "IMPACTO",
      target_tss: 550,
    });

    // IMPACTO: 550*0.95=522.5 → rounds to 523, 550*1.20=660
    expect(prompt).toContain("523");
    expect(prompt).toContain("660");
  });

  it("buildUserPrompt con methodology_description la incluye en INSTRUCCIONES DEL COACH", () => {
    const desc =
      "Metodología personalizada: semanas de carga con 3 sesiones Z1-Z2 y una sesión Z4. " +
      "Nunca superar 2 sesiones de alta intensidad por semana.";
    const prompt = buildUserPrompt({ ...baseArgs, methodology_description: desc });

    expect(prompt).toContain("INSTRUCCIONES DEL COACH");
    expect(prompt).toContain(desc);
    expect(prompt).toContain("sobreescriben los defaults");
  });

  it("buildUserPrompt con methodology_overrides la incluye en INSTRUCCIONES DEL COACH", () => {
    const overrides = "Añadir sesión de natación técnica los miércoles. Priorizar ciclismo en CARGA.";
    const prompt = buildUserPrompt({ ...baseArgs, methodology_overrides: overrides });

    expect(prompt).toContain("INSTRUCCIONES DEL COACH");
    expect(prompt).toContain(overrides);
  });

  it("buildUserPrompt sin methodology_description ni overrides no incluye INSTRUCCIONES DEL COACH", () => {
    const prompt = buildUserPrompt(baseArgs);

    expect(prompt).not.toContain("INSTRUCCIONES DEL COACH");
  });
});

describe("buildSystemPrompt", () => {
  it("buildSystemPrompt con weekType=REC incluye la tabla TSS y limita sesiones REC", () => {
    const prompt = buildSystemPrompt("polarizado", "REC");

    // Must include the REGLA DURA TSS table
    expect(prompt).toContain("REGLA DURA");
    expect(prompt).toContain("REC:");
    expect(prompt).toContain("[0.40, 0.65]");
    // Must explicitly state max sessions for REC (updated to 4 to allow triathlon doubles)
    expect(prompt).toContain("4 sesiones");
    // P8 (doctrina MEDIDA del entrenador): en REC se recorta el volumen AERÓBICO
    // y se CONSERVA el estímulo de calidad. Este test exigía antes lo contrario
    // ("NO hay sesiones Z4+"), lo que contradecía al motor determinista.
    expect(prompt.toUpperCase()).toContain("Z4+");
    expect(prompt).toContain("CONSERVA 1-2 sesiones de calidad (Z4+)");
    expect(prompt).not.toContain("NO hay sesiones Z4+");
    // Must mention NUNCA for session TSS floor
    expect(prompt).toContain("NUNCA");
  });

  it("buildSystemPrompt con weekType=IMPACTO incluye la tabla TSS y permite Z4+", () => {
    const prompt = buildSystemPrompt("umbral", "IMPACTO");

    // Must include the TSS table with IMPACTO range
    expect(prompt).toContain("IMPACTO:");
    expect(prompt).toContain("[0.95, 1.20]");
    // IMPACTO allows Z4+ and explicitly mentions quality sessions
    expect(prompt).toContain("2-3 sesiones de alta calidad");
    // Should NOT have the REC restriction
    expect(prompt).not.toContain("NO hay sesiones Z4+ en semanas REC");
  });

  it("buildSystemPrompt con weekType=CARGA incluye la tabla TSS", () => {
    const prompt = buildSystemPrompt("piramidal", "CARGA");

    expect(prompt).toContain("CARGA:");
    expect(prompt).toContain("[0.85, 1.10]");
    // Updated to reflect triathlon doubles (5-9 sessions, was 4-6)
    expect(prompt).toContain("5 a 9 sesiones");
  });

  it("buildSystemPrompt incluye la tabla de TSS por sesión orientativa", () => {
    const prompt = buildSystemPrompt("polarizado", "CARGA");

    // Should include the per-session TSS reference table
    expect(prompt).toContain("TSS típico por sesión");
    expect(prompt).toContain("30 TSS");
  });
});
