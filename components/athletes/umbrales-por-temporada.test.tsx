// @vitest-environment jsdom

/**
 * La tabla de umbrales por temporada de la ficha: lo calculado del histórico
 * va marcado y lo corregido a mano no; tocar una casilla la abre con su
 * respaldo; guardar llama a la acción con el valor leído (ritmo en m:ss).
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { refreshMock, corregirMock, calcularMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  corregirMock: vi.fn(),
  calcularMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/app/(app)/athletes/[id]/umbrales-por-temporada-actions", () => ({
  corregirUmbralTemporada: corregirMock,
  calcularDelHistorico: calcularMock,
}));
vi.mock("@/app/(app)/athletes/actions", () => ({
  upsertAthleteThreshold: vi.fn(),
  adoptThresholdProposal: vi.fn(),
  discardThresholdProposal: vi.fn(),
}));
vi.mock("@/app/(app)/athletes/[id]/physiology-actions", () => ({
  upsertAthleteHeartRates: vi.fn(),
  usarFcDelHistorico: vi.fn(),
}));

import { UmbralesPorTemporada } from "./umbrales-por-temporada";

const TEMPORADAS = [
  {
    desde: "2024-11-01",
    hasta: "2025-10-31",
    valores: { ftp_watts: 291, threshold_pace_s_per_km: 199, css_swim_s_per_100m: 90, threshold_hr: 170, max_hr: 188 },
    corregidos: ["ftp_watts" as const],
    respaldo: { threshold_pace_s_per_km: "3:13/km de su mejor carrera (10,0 km, 12 ene 25) + 3 %" },
  },
];

describe("UmbralesPorTemporada", () => {
  beforeEach(() => {
    corregirMock.mockReset();
    refreshMock.mockReset();
  });

  it("marca lo calculado del histórico y no lo corregido a mano", () => {
    render(<UmbralesPorTemporada athleteId="a1" temporadas={TEMPORADAS} />);
    expect(screen.getByRole("button", { name: "FTP 24/25" }).textContent).toBe("291");
    expect(screen.getByRole("button", { name: "Ritmo 24/25, calculado del histórico" }).textContent).toBe("3:19hist.");
  });

  it("tocar una casilla la abre con su respaldo y guardar manda el ritmo en segundos", async () => {
    corregirMock.mockResolvedValue({ ok: true, tss: { estado: "recalculado", actualizadas: 3, sinBase: 0, bloqueadas: 0 } });
    render(<UmbralesPorTemporada athleteId="a1" temporadas={TEMPORADAS} />);
    fireEvent.click(screen.getByRole("button", { name: /Ritmo 24\/25/ }));
    expect(screen.getByText(/de su mejor carrera/)).toBeTruthy();
    const input = screen.getByLabelText("Ritmo de la temporada");
    fireEvent.change(input, { target: { value: "3:15" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(corregirMock).toHaveBeenCalledWith({ athleteId: "a1", desde: "2024-11-01", columna: "threshold_pace_s_per_km", valor: 195 }),
    );
    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
  });
});
