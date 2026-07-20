import { describe, expect, it } from "vitest";

import { mesocycleWeeks, totalPlanWeeks } from "./mesocycle-duration";

describe("mesocycleWeeks", () => {
  it("cuenta semanas de un mesociclo normal (fin exclusivo, frontera compartida)", () => {
    // 4 semanas exactas: 5 ene → 2 feb (28 días).
    expect(mesocycleWeeks("2026-01-05", "2026-02-02")).toBe(4);
    // 12 semanas: 5 ene → 30 mar (84 días).
    expect(mesocycleWeeks("2026-01-05", "2026-03-30")).toBe(12);
    // 1 semana: 5 ene → 12 ene (7 días).
    expect(mesocycleWeeks("2026-01-05", "2026-01-12")).toBe(1);
  });

  it("cuenta igual un bloque inclusivo de splitIntoMesocycles (fin = inicio + 27 d)", () => {
    // splitIntoMesocycles genera fin = inicio + 4*7 - 1 = +27 d. Debe leerse 4.
    expect(mesocycleWeeks("2026-01-05", "2026-02-01")).toBe(4);
    // Y su continuación (siguiente bloque de 4): 2 feb → 1 mar (+27 d).
    expect(mesocycleWeeks("2026-02-02", "2026-03-01")).toBe(4);
  });

  it("redondea al nº de semanas más cercano cuando no es múltiplo exacto de 7", () => {
    // 24 días → 24/7 = 3.43 → 3.
    expect(mesocycleWeeks("2026-01-05", "2026-01-29")).toBe(3);
    // 25 días → 25/7 = 3.57 → 4.
    expect(mesocycleWeeks("2026-01-05", "2026-01-30")).toBe(4);
  });

  it("una fila recién añadida con fechas iguales (zero-span) cuenta como 1", () => {
    expect(mesocycleWeeks("2026-01-05", "2026-01-05")).toBe(1);
  });

  it("nunca baja de 1 con fechas válidas y end >= start", () => {
    // 3 días → round(0.43) = 0, pero se clampa a 1.
    expect(mesocycleWeeks("2026-01-05", "2026-01-08")).toBe(1);
  });

  it("devuelve null si fin < inicio (defensivo)", () => {
    expect(mesocycleWeeks("2026-02-02", "2026-01-05")).toBeNull();
  });

  it("devuelve null si falta alguna fecha (fila sin rellenar)", () => {
    expect(mesocycleWeeks("", "")).toBeNull();
    expect(mesocycleWeeks("2026-01-05", "")).toBeNull();
    expect(mesocycleWeeks("", "2026-02-02")).toBeNull();
    expect(mesocycleWeeks(null, "2026-02-02")).toBeNull();
    expect(mesocycleWeeks("2026-01-05", undefined)).toBeNull();
  });

  it("devuelve null ante una fecha no parseable", () => {
    expect(mesocycleWeeks("no-es-fecha", "2026-02-02")).toBeNull();
    expect(mesocycleWeeks("2026-01-05", "2026-13-99")).toBeNull();
  });

  it("no se ve afectado por cambios de huso/DST (parseo a mediodía UTC)", () => {
    // Cruza el cambio de hora de primavera en Europa (29 mar 2026) sin perder semanas.
    expect(mesocycleWeeks("2026-03-22", "2026-04-19")).toBe(4);
  });
});

describe("totalPlanWeeks", () => {
  it("suma las semanas de todos los mesociclos válidos", () => {
    expect(
      totalPlanWeeks([
        { start_date: "2026-01-05", end_date: "2026-02-02" }, // 4
        { start_date: "2026-02-02", end_date: "2026-03-02" }, // 4
        { start_date: "2026-03-02", end_date: "2026-03-16" }, // 2
      ]),
    ).toBe(10);
  });

  it("ignora los mesociclos con duración indeterminada", () => {
    expect(
      totalPlanWeeks([
        { start_date: "2026-01-05", end_date: "2026-02-02" }, // 4
        { start_date: "2026-02-02", end_date: "" }, // null → 0
        { start_date: "2026-05-01", end_date: "2026-04-01" }, // fin<inicio → 0
      ]),
    ).toBe(4);
  });

  it("suma 0 con lista vacía", () => {
    expect(totalPlanWeeks([])).toBe(0);
  });
});
