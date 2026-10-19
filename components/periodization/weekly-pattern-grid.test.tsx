// @vitest-environment jsdom

/**
 * Tests de WeeklyPatternGrid — la rejilla del patrón semanal en su modelo
 * MULTI-DÍA (larga hasta 2 días y calidad hasta 3 días que se
 * añaden/quitan por clic).
 *
 * Cubre el PEGAMENTO de UI (la escritura real tiene su test en
 * lib/periodization/day-preferences.test.ts):
 *  1. El objetivo de UX del rediseño: "martes+jueves calidad de carrera" en
 *     DOS clics — dos upserts de AÑADIR (sin borrar el primero).
 *  2. Toggle-off: clic sobre un día activo llama a remove CON ese dayOfWeek
 *     (no borra el par entero).
 *  3. Tope de 3: el 4º día ni llama a la red y muestra un toast legible.
 *  4. La larga admite hasta 2 días: fijar otro día AÑADE; el tercero se corta.
 *  5. Fail-soft: si la action devuelve error (p. ej. migración pendiente), se
 *     muestra el toast y el optimista se revierte — la página no rompe.
 *
 * Mismos mocks de plataforma que mesocycle-structure-menu.test.tsx (sonner +
 * actions); la rejilla no usa portales de @base-ui, así que no hay que
 * mockear primitivos.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { toastErrorMock, upsertMock, deleteMock } = vi.hoisted(() => ({
  toastErrorMock: vi.fn(),
  upsertMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: toastErrorMock, success: vi.fn() },
}));

vi.mock("@/app/(app)/periodization/[id]/day-preferences-actions", () => ({
  upsertDayPreference: upsertMock,
  deleteDayPreference: deleteMock,
}));

import { WeeklyPatternGrid } from "./weekly-pattern-grid";
import type { DayPreferenceItem } from "@/lib/periodization/day-preferences";

const PLAN_ID = "99999999-9999-4999-8999-999999999999";

/** Chip de la rejilla por su nombre accesible (aria-label = title). */
function chip(name: RegExp): HTMLElement {
  return screen.getByRole("button", { name });
}

beforeEach(() => {
  vi.clearAllMocks();
  upsertMock.mockResolvedValue({ ok: true });
  deleteMock.mockResolvedValue({ ok: true });
});

describe("WeeklyPatternGrid — multi-calidad", () => {
  it("fija martes+jueves calidad de carrera en DOS clics: dos upserts de AÑADIR, cero deletes", async () => {
    render(<WeeklyPatternGrid periodizationId={PLAN_ID} initialPreferences={[]} />);

    fireEvent.click(chip(/^Calidad de Carrera — M$/));
    await waitFor(() => expect(upsertMock).toHaveBeenCalledTimes(1));

    fireEvent.click(chip(/^Calidad de Carrera — J$/));
    await waitFor(() => expect(upsertMock).toHaveBeenCalledTimes(2));

    expect(upsertMock.mock.calls[0]![0]).toEqual({
      periodizationId: PLAN_ID,
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 2,
    });
    expect(upsertMock.mock.calls[1]![0]).toEqual({
      periodizationId: PLAN_ID,
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 4,
    });
    expect(deleteMock).not.toHaveBeenCalled();

    // Ambos chips quedan activos (multi-pin visible).
    expect(chip(/Calidad de Carrera — M \(fijado/).getAttribute("aria-pressed")).toBe("true");
    expect(chip(/Calidad de Carrera — J \(fijado/).getAttribute("aria-pressed")).toBe("true");
  });

  it("clic sobre un día activo QUITA ese pin (remove con dayOfWeek), sin tocar los demás", async () => {
    const initial: DayPreferenceItem[] = [
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 4 },
    ];
    render(<WeeklyPatternGrid periodizationId={PLAN_ID} initialPreferences={initial} />);

    fireEvent.click(chip(/Calidad de Carrera — J \(fijado/));
    await waitFor(() => expect(deleteMock).toHaveBeenCalledTimes(1));
    expect(deleteMock.mock.calls[0]![0]).toEqual({
      periodizationId: PLAN_ID,
      disciplineCode: "carrera",
      slotKind: "calidad",
      dayOfWeek: 4,
    });
    // El martes sigue fijado.
    expect(chip(/Calidad de Carrera — M \(fijado/).getAttribute("aria-pressed")).toBe("true");
  });

  it("tope de 3 días de calidad: el 4º clic no llama a la red y avisa con toast", async () => {
    const initial: DayPreferenceItem[] = [
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 1 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 3 },
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 5 },
    ];
    render(<WeeklyPatternGrid periodizationId={PLAN_ID} initialPreferences={initial} />);

    fireEvent.click(chip(/^Calidad de Carrera — D$/));
    expect(upsertMock).not.toHaveBeenCalled();
    expect(toastErrorMock).toHaveBeenCalledWith(expect.stringMatching(/Máximo 3 días de calidad/));
  });

  it("la LARGA admite 2 días: fijar otro día AÑADE (los dos quedan activos) y el tercero se corta con aviso", async () => {
    const initial: DayPreferenceItem[] = [
      { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 7 },
    ];
    render(<WeeklyPatternGrid periodizationId={PLAN_ID} initialPreferences={initial} />);

    fireEvent.click(chip(/^Larga de Ciclismo — S$/));
    await waitFor(() => expect(upsertMock).toHaveBeenCalledTimes(1));
    expect(upsertMock.mock.calls[0]![0]).toMatchObject({ slotKind: "larga", dayOfWeek: 6 });

    // Sábado Y domingo quedan fijados.
    expect(chip(/Larga de Ciclismo — S \(fijado/).getAttribute("aria-pressed")).toBe("true");
    expect(chip(/Larga de Ciclismo — D \(fijado/).getAttribute("aria-pressed")).toBe("true");

    // Un tercer día: tope, sin llamar a la action.
    fireEvent.click(chip(/^Larga de Ciclismo — L$/));
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith(expect.stringMatching(/Máximo 2 días de larga/));
  });

  it("FAIL-SOFT: si la action falla (migración pendiente), toast + revert del optimista — la rejilla no rompe", async () => {
    upsertMock.mockResolvedValueOnce({
      ok: false,
      error: "Este entorno aún permite un solo día de calidad por disciplina…",
    });
    const initial: DayPreferenceItem[] = [
      { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
    ];
    render(<WeeklyPatternGrid periodizationId={PLAN_ID} initialPreferences={initial} />);

    fireEvent.click(chip(/^Calidad de Carrera — J$/));
    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(expect.stringMatching(/un solo día de calidad/)),
    );
    // Revert: el jueves vuelve a estar sin fijar; el martes intacto.
    expect(chip(/^Calidad de Carrera — J$/).getAttribute("aria-pressed")).toBe("false");
    expect(chip(/Calidad de Carrera — M \(fijado/).getAttribute("aria-pressed")).toBe("true");
  });

});
