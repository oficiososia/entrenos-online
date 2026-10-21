// @vitest-environment jsdom

/**
 * La sugerencia de nivel junto al selector: el botón «Usar N6» guarda por el
 * mismo camino que el selector (`updateAthleteLevel`), no se muestra si el
 * nivel ya coincide, y en bici sin peso lo dice en vez de sugerir.
 */
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const updateAthleteLevel = vi.fn();
vi.mock("@/app/(app)/athletes/actions", () => ({
  updateAthleteLevel: (...args: unknown[]) => updateAthleteLevel(...args),
}));

import { AthleteLevelSelect } from "./athlete-levels-editor";

const base = { athleteId: "a1", disciplineId: 3, disciplineName: "Carrera" };

describe("AthleteLevelSelect — sugerencia", () => {
  beforeEach(() => {
    updateAthleteLevel.mockReset();
    updateAthleteLevel.mockResolvedValue({ ok: true });
  });

  it("muestra «Usar N6» y al pulsarlo guarda ese nivel", async () => {
    render(
      <AthleteLevelSelect {...base} initialN={4} sugerencia={{ n: 6, entre: [6, 7] }} />,
    );
    expect(screen.getByText("entre N6 y N7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Usar N6/ }));
    await waitFor(() => expect(updateAthleteLevel).toHaveBeenCalledWith("a1", 3, 6));
    // Ya es el nivel sugerido: la sugerencia desaparece.
    await waitFor(() => expect(screen.queryByText("Usar N6")).toBeNull());
  });

  it("sin sugerencia no pinta botón", () => {
    render(<AthleteLevelSelect {...base} initialN={4} sugerencia={null} />);
    expect(screen.queryByText(/Usar N/)).toBeNull();
  });

  it("no cambia nada por sí solo", () => {
    render(
      <AthleteLevelSelect {...base} initialN={4} sugerencia={{ n: 6, entre: null }} />,
    );
    expect(updateAthleteLevel).not.toHaveBeenCalled();
  });

  it("bici sin peso: lo dice y no ofrece botón", () => {
    render(<AthleteLevelSelect {...base} initialN={4} sugerencia={{ sinPeso: true }} />);
    expect(screen.getByText("Sin peso")).toBeTruthy();
    expect(screen.queryByText(/Usar N/)).toBeNull();
  });

  it("si falla el guardado no deja el nivel cambiado", async () => {
    updateAthleteLevel.mockResolvedValue({ ok: false, error: "nope" });
    render(
      <AthleteLevelSelect {...base} initialN={4} sugerencia={{ n: 6, entre: null }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Usar N6/ }));
    await waitFor(() => expect(updateAthleteLevel).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("Usar N6")).toBeTruthy());
  });
});
