// @vitest-environment jsdom

/**
 * Tests de la card «Lesiones y restricciones» de la ficha del atleta.
 *
 * Mocks (mismo patrón que athlete-thresholds-card.test.tsx):
 *  - sonner toast → vi.fn()
 *  - las server actions de la ficha → vi.fn()
 *
 * Lo que se fija:
 *  - El coach NUNCA ve un código crudo: los chips llevan etiqueta humana.
 *  - Fail-soft: sin la migración aplicada, la card informa y no ofrece alta.
 *  - El estado vacío invita a capturar, no se queda mudo.
 *  - «Resolver» y «Borrar» llaman a su action con los argumentos correctos.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/app/(app)/athletes/[id]/injuries-actions", () => ({
  createAthleteInjury: vi.fn(),
  updateAthleteInjury: vi.fn(),
  resolveAthleteInjury: vi.fn(),
  deleteAthleteInjury: vi.fn(),
}));

import {
  deleteAthleteInjury,
  resolveAthleteInjury,
} from "@/app/(app)/athletes/[id]/injuries-actions";
import { AthleteInjuriesCard } from "./athlete-injuries-card";
import type { AthleteInjuryRow } from "@/lib/athletes/injuries";

const ATH = "athlete-1";

function injury(over: Partial<AthleteInjuryRow> = {}): AthleteInjuryRow {
  return {
    id: "inj-1",
    athlete_id: ATH,
    body_zone: "rodilla",
    side: null,
    status: "activa",
    severity: null,
    title: null,
    notes: null,
    restrictions: [],
    started_on: "2026-07-12",
    resolved_on: null,
    source: "coach",
    created_at: "2026-07-12T00:00:00Z",
    updated_at: "2026-07-12T00:00:00Z",
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveAthleteInjury).mockResolvedValue({ ok: true });
  vi.mocked(deleteAthleteInjury).mockResolvedValue({ ok: true });
});

describe("AthleteInjuriesCard", () => {
  it("FAIL-SOFT: sin la migración aplicada informa y NO ofrece dar de alta", () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[]} available={false} />);
    expect(screen.getByText(/todavía no están disponibles/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /añadir lesión/i })).toBeNull();
  });

  it("estado vacío: invita a capturar en vez de quedarse mudo", () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[]} available />);
    expect(screen.getByText(/sin lesiones registradas/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /añadir lesión/i })).toBeTruthy();
  });

  it("pinta las restricciones con ETIQUETA humana, nunca el código crudo", () => {
    render(
      <AthleteInjuriesCard
        athleteId={ATH}
        injuries={[
          injury({
            title: "Tendinopatía rotuliana",
            restrictions: ["tope_zona:carrera:Z2", "sin_cuestas"],
          }),
        ]}
        available
      />,
    );
    expect(screen.getByText("Carrera: nada por encima de Z2")).toBeTruthy();
    expect(screen.getByText("Sin cuestas")).toBeTruthy();
    expect(screen.queryByText("tope_zona:carrera:Z2")).toBeNull();
    expect(screen.getByText("Tendinopatía rotuliana")).toBeTruthy();
  });

  it("una lesión sin restricciones lo DICE (no cambia el plan)", () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available />);
    expect(screen.getByText(/no cambia el plan/i)).toBeTruthy();
  });

  it("resume el estado en la cabecera y separa el historial", () => {
    render(
      <AthleteInjuriesCard
        athleteId={ATH}
        injuries={[
          injury({ id: "a" }),
          injury({ id: "b", status: "historica", resolved_on: "2026-02-01" }),
        ]}
        available
      />,
    );
    expect(screen.getByText(/1 lesión activa/i)).toBeTruthy();
    expect(screen.getByText(/1 en el historial/i)).toBeTruthy();
    expect(screen.getByText("Historial")).toBeTruthy();
  });

  it("«Resolver» solo aparece en las vigentes y llama a su action con la fecha de hoy", async () => {
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available />);
    const btn = screen.getByRole("button", { name: /resolver/i });
    fireEvent.click(btn);
    await waitFor(() => expect(resolveAthleteInjury).toHaveBeenCalledTimes(1));
    const [id, athleteId, date] = vi.mocked(resolveAthleteInjury).mock.calls[0];
    expect(id).toBe("inj-1");
    expect(athleteId).toBe(ATH);
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("las históricas no ofrecen «Resolver»", () => {
    render(
      <AthleteInjuriesCard
        athleteId={ATH}
        injuries={[injury({ status: "historica", resolved_on: "2026-02-01" })]}
        available
      />,
    );
    expect(screen.queryByRole("button", { name: /resolver/i })).toBeNull();
  });

  it("borrar pide confirmación antes de llamar a la action", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<AthleteInjuriesCard athleteId={ATH} injuries={[injury()]} available />);

    fireEvent.click(screen.getByRole("button", { name: /borrar/i }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(deleteAthleteInjury).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: /borrar/i }));
    await waitFor(() => expect(deleteAthleteInjury).toHaveBeenCalledWith("inj-1", ATH));
    confirmSpy.mockRestore();
  });
});
