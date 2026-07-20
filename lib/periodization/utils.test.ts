import { describe, it, expect } from "vitest";

import {
  hasAthleteFeedback,
  formatAthleteRpe,
  formatAthleteFeeling,
  type AthleteFeedbackFields,
} from "./utils";

/**
 * Tests del formateo de "Feedback del atleta"
 * (docs/specs/app-atleta/mapa-y-divergencias.md §4.1 — el coach nunca
 * renderizaba athlete_rpe/athlete_feeling aunque ya se capturaban desde
 * entrenos-atleta). Puros, sin DB ni React — ver
 * components/periodization/assignment-detail-sheet.tsx y
 * components/periodization/assignment-card.tsx para dónde se consumen.
 */

function fields(overrides: Partial<AthleteFeedbackFields>): AthleteFeedbackFields {
  return {
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    ...overrides,
  };
}

describe("hasAthleteFeedback", () => {
  it("es false cuando los 3 campos son null (sin datos)", () => {
    expect(hasAthleteFeedback(fields({}))).toBe(false);
  });

  it("es true con solo athlete_feedback (nota libre)", () => {
    expect(hasAthleteFeedback(fields({ athlete_feedback: "Buenas sensaciones" }))).toBe(true);
  });

  it("es true con solo athlete_feeling", () => {
    expect(hasAthleteFeedback(fields({ athlete_feeling: "good" }))).toBe(true);
  });

  it("es true con solo athlete_rpe", () => {
    expect(hasAthleteFeedback(fields({ athlete_rpe: 7 }))).toBe(true);
  });

  it("RPE=0 (mínimo legítimo de la escala) cuenta como feedback presente, no se confunde con ausencia", () => {
    expect(hasAthleteFeedback(fields({ athlete_rpe: 0 }))).toBe(true);
  });

  it("un string vacío en athlete_feedback NO cuenta como feedback (tratado igual que null)", () => {
    expect(hasAthleteFeedback(fields({ athlete_feedback: "" }))).toBe(false);
  });
});

describe("formatAthleteRpe", () => {
  it("null -> null", () => {
    expect(formatAthleteRpe(null)).toBeNull();
  });

  it("undefined -> null", () => {
    expect(formatAthleteRpe(undefined)).toBeNull();
  });

  it("formatea un valor dentro de rango como '{n}/10'", () => {
    expect(formatAthleteRpe(7)).toBe("7/10");
  });

  it("RPE=0 se formatea como '0/10' (no se confunde con null)", () => {
    expect(formatAthleteRpe(0)).toBe("0/10");
  });

  it("RPE=10 (máximo) se formatea como '10/10'", () => {
    expect(formatAthleteRpe(10)).toBe("10/10");
  });

  it("un valor fuera de rango (por encima de 10) se muestra tal cual, no se clampa ni se oculta", () => {
    // La BD garantiza 0-10 (workout_assignments_rpe_chk), pero la función es
    // defensiva: preferible que el coach vea un dato raro a que desaparezca.
    expect(formatAthleteRpe(15)).toBe("15/10");
  });

  it("un valor fuera de rango (negativo) también se muestra tal cual", () => {
    expect(formatAthleteRpe(-3)).toBe("-3/10");
  });

  it("NaN se trata como ausencia (no es un RPE válido representable)", () => {
    expect(formatAthleteRpe(Number.NaN)).toBeNull();
  });
});

describe("formatAthleteFeeling", () => {
  it("null -> null", () => {
    expect(formatAthleteFeeling(null)).toBeNull();
  });

  it("undefined -> null", () => {
    expect(formatAthleteFeeling(undefined)).toBeNull();
  });

  it("string vacío -> null", () => {
    expect(formatAthleteFeeling("")).toBeNull();
  });

  it.each([
    ["very_bad", "😖", "Muy mal"],
    ["bad", "😕", "Mal"],
    ["normal", "😐", "Normal"],
    ["good", "🙂", "Bien"],
    ["very_good", "😄", "Muy bien"],
  ] as const)("mapea '%s' a { emoji: '%s', label: '%s' } (mismo vocabulario que entrenos-atleta)", (value, emoji, label) => {
    expect(formatAthleteFeeling(value)).toEqual({ emoji, label });
  });

  it("un valor inesperado (fuera del enum) se muestra crudo en vez de desaparecer en silencio", () => {
    expect(formatAthleteFeeling("bogus_value")).toEqual({
      emoji: "•",
      label: "bogus_value",
    });
  });
});
