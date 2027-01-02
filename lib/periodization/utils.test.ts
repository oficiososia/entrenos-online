import { describe, it, expect } from "vitest";

import {
  formatDate,
  hasAthleteFeedback,
  formatAthleteRpe,
  formatAthleteFeeling,
  parseDate,
  shiftIso,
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

/* -------------------------------------------------------------------------- */
/* Fechas ISO (cirugía de duplicación 2026-08-21)                             */
/* -------------------------------------------------------------------------- */

describe("parseDate (estricto: mata el 'NaN-NaN-NaN' silencioso)", () => {
  it("parsea una fecha bien formada a mediodía UTC y hace round-trip con formatDate", () => {
    const d = parseDate("2026-01-05");
    expect(d.getUTCHours()).toBe(12);
    expect(formatDate(d)).toBe("2026-01-05");
  });

  it("tolera componentes sin cero a la izquierda (todo lo que HOY parseaba válido sigue entrando)", () => {
    expect(formatDate(parseDate("2026-1-5"))).toBe("2026-01-05");
  });

  it("tolera un sufijo de hora (T o espacio) ignorándolo, como siempre hizo el parseInt", () => {
    expect(formatDate(parseDate("2026-01-05T10:30:00Z"))).toBe("2026-01-05");
    expect(formatDate(parseDate("2026-01-05 10:30"))).toBe("2026-01-05");
  });

  it("años de menos de cuatro cifras: el año va relleno y la ida y vuelta cierra (no «26-09-14», no 1926)", () => {
    const d = parseDate("0026-09-14");
    expect(d.getUTCFullYear()).toBe(26);
    expect(formatDate(d)).toBe("0026-09-14");
    expect(shiftIso("1026-10-01", -365_242)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("preserva la normalización de desbordes de calendario (2026-02-31 → 3 de marzo)", () => {
    expect(formatDate(parseDate("2026-02-31"))).toBe("2026-03-03");
  });

  it("PIN del cambio de convenio: una cadena malformada LANZA en vez de producir Invalid Date en silencio", () => {
    // Antes de la cirugía: parseDate("no-es-fecha") → Invalid Date →
    // formatDate → "NaN-NaN-NaN" persistido en el plan sin que nadie lo viera
    // (el error real que el coach quiere fuera). Ahora es un throw con la
    // cadena ofensora en el mensaje.
    for (const mala of ["", "no-es-fecha", "2026-01", "2026/01/05", "05-01-2026", "2026-01-05-extra"]) {
      expect(() => parseDate(mala), `parseDate(${JSON.stringify(mala)})`).toThrowError(/fecha ISO inválida/);
    }
  });
});

describe("shiftIso (EL desplazamiento ISO del dominio)", () => {
  it("suma y resta días a nivel cadena", () => {
    expect(shiftIso("2026-01-05", 6)).toBe("2026-01-11");
    expect(shiftIso("2026-01-05", -7)).toBe("2025-12-29");
    expect(shiftIso("2026-01-05", 0)).toBe("2026-01-05");
    expect(shiftIso("2026-03-02", -28)).toBe("2026-02-02");
  });

  it("cruza meses y años igual que hacían las 3 copias privadas con fechas bien formadas", () => {
    expect(shiftIso("2026-02-28", 1)).toBe("2026-03-01"); // 2026 no es bisiesto
    expect(shiftIso("2026-12-29", 7)).toBe("2027-01-05");
  });

  it("hereda el convenio estricto: fecha malformada → throw, nunca 'NaN-NaN-NaN' propagado", () => {
    expect(() => shiftIso("Invalid Date", 1)).toThrowError(/fecha ISO inválida/);
  });
});
