import { describe, it, expect } from "vitest";
import {
  computePeakWeeks,
  assignMicrocycleTypes,
  type LoadingPattern,
  type WeekSlot,
} from "@/lib/planning/peak-weeks";

/** Helpers para queries comunes sobre el resultado. */
const peakWeeksOf = (slots: WeekSlot[]) =>
  slots.filter((s) => s.is_peak).map((s) => s.week_number);
const deloadWeeksOf = (slots: WeekSlot[]) =>
  slots.filter((s) => s.is_deload).map((s) => s.week_number);
const typesOf = (slots: WeekSlot[]) => slots.map((s) => s.type);
const intensitiesOf = (slots: WeekSlot[]) =>
  slots.map((s) => s.intensity_multiplier);

describe("computePeakWeeks — patrón 4+1", () => {
  it("5 sem (1 ciclo completo) → 1 pico sem 4 + 1 deload sem 5", () => {
    const slots = computePeakWeeks({
      duration_weeks: 5,
      loading_pattern: "4+1",
    });
    expect(slots).toHaveLength(5);
    expect(typesOf(slots)).toEqual([
      "CARGA",
      "CARGA",
      "CARGA",
      "IMPACTO",
      "REC",
    ]);
    expect(peakWeeksOf(slots)).toEqual([4]);
    expect(deloadWeeksOf(slots)).toEqual([5]);
  });

  it("10 sem (2 ciclos completos) → 2 picos sem 4 y 9 + 2 deloads sem 5 y 10", () => {
    const slots = computePeakWeeks({
      duration_weeks: 10,
      loading_pattern: "4+1",
    });
    expect(slots).toHaveLength(10);
    expect(peakWeeksOf(slots)).toEqual([4, 9]);
    expect(deloadWeeksOf(slots)).toEqual([5, 10]);
  });

  it("4 sem (ciclo incompleto) → 1 pico sem 4 sin deload", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "4+1",
    });
    expect(slots).toHaveLength(4);
    expect(typesOf(slots)).toEqual(["CARGA", "CARGA", "CARGA", "IMPACTO"]);
    expect(peakWeeksOf(slots)).toEqual([4]);
    expect(deloadWeeksOf(slots)).toEqual([]);
  });

  it("6 sem (1 ciclo + 1 sobrante) → 1 pico sem 4 + deload sem 5 + sem 6 CARGA", () => {
    const slots = computePeakWeeks({
      duration_weeks: 6,
      loading_pattern: "4+1",
    });
    expect(slots).toHaveLength(6);
    expect(peakWeeksOf(slots)).toEqual([4]);
    expect(deloadWeeksOf(slots)).toEqual([5]);
    expect(slots[5]!.type).toBe("CARGA");
    expect(slots[5]!.ciclo_index).toBe(1);
    expect(slots[5]!.position_in_ciclo).toBe(0);
  });

  it("15 sem (3 ciclos completos) → 3 picos sem 4, 9, 14", () => {
    const slots = computePeakWeeks({
      duration_weeks: 15,
      loading_pattern: "4+1",
    });
    expect(slots).toHaveLength(15);
    expect(peakWeeksOf(slots)).toEqual([4, 9, 14]);
    expect(deloadWeeksOf(slots)).toEqual([5, 10, 15]);
  });
});

describe("computePeakWeeks — patrón 3+1", () => {
  it("4 sem (1 ciclo) → 1 pico sem 3 + deload sem 4", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "3+1",
    });
    expect(slots).toHaveLength(4);
    expect(typesOf(slots)).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
    expect(peakWeeksOf(slots)).toEqual([3]);
    expect(deloadWeeksOf(slots)).toEqual([4]);
  });

  it("8 sem (2 ciclos) → 2 picos sem 3 y 7 (validado por coach)", () => {
    const slots = computePeakWeeks({
      duration_weeks: 8,
      loading_pattern: "3+1",
    });
    expect(slots).toHaveLength(8);
    expect(peakWeeksOf(slots)).toEqual([3, 7]);
    expect(deloadWeeksOf(slots)).toEqual([4, 8]);
  });

  it("12 sem (3 ciclos) → 3 picos sem 3, 7, 11", () => {
    const slots = computePeakWeeks({
      duration_weeks: 12,
      loading_pattern: "3+1",
    });
    expect(slots).toHaveLength(12);
    expect(peakWeeksOf(slots)).toEqual([3, 7, 11]);
    expect(deloadWeeksOf(slots)).toEqual([4, 8, 12]);
  });

  it("3 sem (incompleto) → 1 pico sem 3 sin deload", () => {
    const slots = computePeakWeeks({
      duration_weeks: 3,
      loading_pattern: "3+1",
    });
    expect(slots).toHaveLength(3);
    expect(typesOf(slots)).toEqual(["CARGA", "CARGA", "IMPACTO"]);
    expect(peakWeeksOf(slots)).toEqual([3]);
    expect(deloadWeeksOf(slots)).toEqual([]);
  });

  it("6 sem (1 ciclo + 2 sobrantes) → 1 pico sem 3 + deload sem 4 + sem 5-6 CARGA", () => {
    const slots = computePeakWeeks({
      duration_weeks: 6,
      loading_pattern: "3+1",
    });
    expect(slots).toHaveLength(6);
    expect(peakWeeksOf(slots)).toEqual([3]);
    expect(deloadWeeksOf(slots)).toEqual([4]);
    expect(typesOf(slots).slice(4)).toEqual(["CARGA", "CARGA"]);
  });

  it("intensity_multiplier correcto en cada slot del ciclo 3+1", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "3+1",
    });
    // La REC ya no es 0,5 a secas: `factorDeDescarga(3)` × la media de las
    // cargas del ciclo = 0,70 × 0,85 = 0,595 (17-oct-2026, «la descarga quita
    // demasiadas horas», lib/periodization/factor-de-descarga.ts).
    expect(intensitiesOf(slots)).toEqual([0.7, 0.85, 1.0, 0.595]);
  });
});

describe("computePeakWeeks — patrón 2+1", () => {
  it("3 sem (1 ciclo) → 1 pico sem 2 + deload sem 3", () => {
    const slots = computePeakWeeks({
      duration_weeks: 3,
      loading_pattern: "2+1",
    });
    expect(slots).toHaveLength(3);
    expect(typesOf(slots)).toEqual(["CARGA", "IMPACTO", "REC"]);
    expect(peakWeeksOf(slots)).toEqual([2]);
    expect(deloadWeeksOf(slots)).toEqual([3]);
  });

  it("6 sem (2 ciclos) → 2 picos sem 2 y 5", () => {
    const slots = computePeakWeeks({
      duration_weeks: 6,
      loading_pattern: "2+1",
    });
    expect(slots).toHaveLength(6);
    expect(peakWeeksOf(slots)).toEqual([2, 5]);
    expect(deloadWeeksOf(slots)).toEqual([3, 6]);
  });

  it("9 sem (3 ciclos) → 3 picos sem 2, 5, 8", () => {
    const slots = computePeakWeeks({
      duration_weeks: 9,
      loading_pattern: "2+1",
    });
    expect(slots).toHaveLength(9);
    expect(peakWeeksOf(slots)).toEqual([2, 5, 8]);
    expect(deloadWeeksOf(slots)).toEqual([3, 6, 9]);
  });

  it("4 sem (1 ciclo + 1 sobrante) → 1 pico sem 2 + deload sem 3 + sem 4 CARGA", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "2+1",
    });
    expect(slots).toHaveLength(4);
    expect(peakWeeksOf(slots)).toEqual([2]);
    expect(deloadWeeksOf(slots)).toEqual([3]);
    expect(slots[3]!.type).toBe("CARGA");
    expect(slots[3]!.ciclo_index).toBe(1);
  });
});

describe("computePeakWeeks — patrón 1+1", () => {
  it("2 sem → 1 pico sem 1 + deload sem 2", () => {
    const slots = computePeakWeeks({
      duration_weeks: 2,
      loading_pattern: "1+1",
    });
    expect(slots).toHaveLength(2);
    expect(typesOf(slots)).toEqual(["IMPACTO", "REC"]);
    expect(peakWeeksOf(slots)).toEqual([1]);
    expect(deloadWeeksOf(slots)).toEqual([2]);
  });

  it("4 sem → 2 picos sem 1 y 3 + 2 deloads sem 2 y 4", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "1+1",
    });
    expect(slots).toHaveLength(4);
    expect(peakWeeksOf(slots)).toEqual([1, 3]);
    expect(deloadWeeksOf(slots)).toEqual([2, 4]);
  });

  it("6 sem → 3 picos sem 1, 3, 5", () => {
    const slots = computePeakWeeks({
      duration_weeks: 6,
      loading_pattern: "1+1",
    });
    expect(slots).toHaveLength(6);
    expect(peakWeeksOf(slots)).toEqual([1, 3, 5]);
    expect(deloadWeeksOf(slots)).toEqual([2, 4, 6]);
  });

  it("5 sem → 3 picos sem 1, 3, 5 (último ciclo incompleto sin REC)", () => {
    const slots = computePeakWeeks({
      duration_weeks: 5,
      loading_pattern: "1+1",
    });
    expect(slots).toHaveLength(5);
    expect(peakWeeksOf(slots)).toEqual([1, 3, 5]);
    expect(deloadWeeksOf(slots)).toEqual([2, 4]);
  });
});

describe("computePeakWeeks — regression NO_REC_SLOT (eval D4.3 S6/S8)", () => {
  it("patrón 3+1 con 4 semanas: último slot es REC", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "3+1",
    });
    expect(slots[3]!.type).toBe("REC");
  });

  it("patrón 2+1 con 3 semanas: último slot es REC", () => {
    const slots = computePeakWeeks({
      duration_weeks: 3,
      loading_pattern: "2+1",
    });
    expect(slots[2]!.type).toBe("REC");
  });

  it("patrón 3+1 con 4 semanas: tiene exactamente 1 REC", () => {
    const slots = computePeakWeeks({
      duration_weeks: 4,
      loading_pattern: "3+1",
    });
    const recSlots = slots.filter((s) => s.type === "REC");
    expect(recSlots).toHaveLength(1);
  });
});

describe("computePeakWeeks — errores y edge cases", () => {
  it("'custom' lanza error con mensaje claro", () => {
    expect(() =>
      computePeakWeeks({ duration_weeks: 8, loading_pattern: "custom" }),
    ).toThrow(/custom/);
  });

  it("duration_weeks=0 devuelve array vacío", () => {
    const slots = computePeakWeeks({
      duration_weeks: 0,
      loading_pattern: "3+1",
    });
    expect(slots).toEqual([]);
  });

  it("duration_weeks negativo lanza error", () => {
    expect(() =>
      computePeakWeeks({ duration_weeks: -3, loading_pattern: "3+1" }),
    ).toThrow(/negativo/);
  });

  it("duration_weeks=1 con 3+1 → 1 semana CARGA sin pico", () => {
    const slots = computePeakWeeks({
      duration_weeks: 1,
      loading_pattern: "3+1",
    });
    expect(slots).toHaveLength(1);
    expect(slots[0]!.type).toBe("CARGA");
    expect(slots[0]!.is_peak).toBe(false);
    expect(slots[0]!.is_deload).toBe(false);
  });

  it("loading pattern inválido lanza error con mensaje claro", () => {
    expect(() =>
      computePeakWeeks({
        duration_weeks: 5,
        // @ts-expect-error — comprobamos validación runtime.
        loading_pattern: "5+2",
      }),
    ).toThrow(/inválido/);
  });

  it("intensity_multiplier siempre entre 0 y 1 para todos los patrones", () => {
    const patterns: Exclude<LoadingPattern, "custom">[] = [
      "4+1",
      "3+1",
      "2+1",
      "1+1",
    ];
    for (const pattern of patterns) {
      const slots = computePeakWeeks({
        duration_weeks: 12,
        loading_pattern: pattern,
      });
      for (const slot of slots) {
        expect(slot.intensity_multiplier).toBeGreaterThan(0);
        expect(slot.intensity_multiplier).toBeLessThanOrEqual(1);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* assignMicrocycleTypes                                                        */
/* -------------------------------------------------------------------------- */

describe("assignMicrocycleTypes — patron 3+1", () => {
  it("4 semanas: [CARGA, CARGA, IMPACTO, REC]", () => {
    expect(assignMicrocycleTypes(4, "3+1")).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
  });

  it("8 semanas: 2 ciclos completos", () => {
    expect(assignMicrocycleTypes(8, "3+1")).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC",
      "CARGA", "CARGA", "IMPACTO", "REC",
    ]);
  });

  it("3 semanas: ciclo incompleto sin REC", () => {
    expect(assignMicrocycleTypes(3, "3+1")).toEqual(["CARGA", "CARGA", "IMPACTO"]);
  });

  it("6 semanas: 1 ciclo + 2 sobrantes CARGA", () => {
    expect(assignMicrocycleTypes(6, "3+1")).toEqual([
      "CARGA", "CARGA", "IMPACTO", "REC", "CARGA", "CARGA",
    ]);
  });
});

describe("assignMicrocycleTypes — patron 2+1", () => {
  it("3 semanas: [CARGA, IMPACTO, REC]", () => {
    expect(assignMicrocycleTypes(3, "2+1")).toEqual(["CARGA", "IMPACTO", "REC"]);
  });

  it("6 semanas: 2 ciclos", () => {
    expect(assignMicrocycleTypes(6, "2+1")).toEqual([
      "CARGA", "IMPACTO", "REC",
      "CARGA", "IMPACTO", "REC",
    ]);
  });

  it("4 semanas: 1 ciclo + 1 sobrante", () => {
    expect(assignMicrocycleTypes(4, "2+1")).toEqual(["CARGA", "IMPACTO", "REC", "CARGA"]);
  });
});

describe("assignMicrocycleTypes — patron 4+1", () => {
  it("5 semanas: 1 ciclo completo", () => {
    expect(assignMicrocycleTypes(5, "4+1")).toEqual([
      "CARGA", "CARGA", "CARGA", "IMPACTO", "REC",
    ]);
  });
});

describe("assignMicrocycleTypes — patron 1+1", () => {
  it("2 semanas: [IMPACTO, REC]", () => {
    expect(assignMicrocycleTypes(2, "1+1")).toEqual(["IMPACTO", "REC"]);
  });

  it("4 semanas: 2 ciclos", () => {
    expect(assignMicrocycleTypes(4, "1+1")).toEqual(["IMPACTO", "REC", "IMPACTO", "REC"]);
  });
});

describe("assignMicrocycleTypes — fallback y edge cases", () => {
  it("null → default 3+1", () => {
    expect(assignMicrocycleTypes(4, null)).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
  });

  it("undefined → default 3+1", () => {
    expect(assignMicrocycleTypes(4, undefined)).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
  });

  it("'custom' → default 3+1 (no lanza error)", () => {
    expect(assignMicrocycleTypes(4, "custom")).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
  });

  it("patron desconocido → default 3+1", () => {
    expect(assignMicrocycleTypes(4, "5+2")).toEqual(["CARGA", "CARGA", "IMPACTO", "REC"]);
  });

  it("0 semanas → array vacío", () => {
    expect(assignMicrocycleTypes(0, "3+1")).toEqual([]);
  });

  it("1 semana → [CARGA]", () => {
    expect(assignMicrocycleTypes(1, "3+1")).toEqual(["CARGA"]);
  });

  it("longitud del resultado coincide con numWeeks", () => {
    for (const n of [0, 1, 4, 7, 12]) {
      expect(assignMicrocycleTypes(n, "3+1")).toHaveLength(n);
    }
  });
});
