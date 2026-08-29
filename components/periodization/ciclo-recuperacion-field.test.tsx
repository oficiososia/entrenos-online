// @vitest-environment jsdom

/**
 * Tests del campo «Ciclo de recuperación» de la cabecera del plan: que pinte el valor
 * RESUELTO que usa el motor con su ORIGEN (nunca el número sin el origen —
 * criterio HorizonteNota), y que el popover escriba el override por plan
 * (el escritor que a `recovery_cycle_weeks_override` le faltaba, C-5 del D3).
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// El server action real vive en un fichero "use server"; aquí se inyecta uno
// falso por props (el componente lo admite exactamente para esto).
vi.mock("@/app/(app)/periodization/[id]/foto-actions", () => ({
  upsertRecoveryCycleOverride: vi.fn(async () => ({ ok: true })),
}));

import {
  CicloRecuperacionField,
  cicloOrigenLabel,
  cicloValueLabel,
} from "./ciclo-recuperacion-field";

describe("cicloValueLabel / cicloOrigenLabel", () => {
  it("con ciclo: N+1 y su origen", () => {
    expect(cicloValueLabel({ semanasDeCarga: 3, origen: "atleta" })).toBe("3+1");
    expect(cicloOrigenLabel({ semanasDeCarga: 3, origen: "atleta" })).toBe("atleta");
    expect(cicloOrigenLabel({ semanasDeCarga: 2, origen: "plan" })).toBe("este plan");
  });

  it("sin ciclo: la verdad de hoy — la cadencia la decide la fase", () => {
    expect(cicloValueLabel(null)).toBe("Por fase");
    expect(cicloOrigenLabel(null)).toBe("doctrina");
  });
});

describe("CicloRecuperacionField", () => {
  it("pinta el valor resuelto CON su origen (atleta)", () => {
    render(
      <CicloRecuperacionField
        periodizationId="p1"
        ciclo={{ semanasDeCarga: 3, origen: "atleta" }}
        overrideValue={null}
        athleteValue={3}
      />,
    );
    expect(screen.getByText("Ciclo de recuperación")).toBeTruthy();
    expect(screen.getByText("3+1")).toBeTruthy();
    expect(screen.getByText(/atleta/)).toBeTruthy();
  });

  it("el override del plan gana y se declara como «este plan»", () => {
    render(
      <CicloRecuperacionField
        periodizationId="p1"
        ciclo={{ semanasDeCarga: 2, origen: "plan" }}
        overrideValue={2}
        athleteValue={4}
      />,
    );
    expect(screen.getByText("2+1")).toBeTruthy();
    expect(screen.getByText(/este plan/)).toBeTruthy();
  });

  it("sin ciclo en ningún nivel: «Por fase · doctrina», no un guion mudo", () => {
    render(
      <CicloRecuperacionField
        periodizationId="p1"
        ciclo={null}
        overrideValue={null}
        athleteValue={null}
      />,
    );
    expect(screen.getByText("Por fase")).toBeTruthy();
    expect(screen.getByText(/doctrina/)).toBeTruthy();
  });

  it("elegir un valor en el popover escribe el override por plan", async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    render(
      <CicloRecuperacionField
        periodizationId="plan-77"
        ciclo={{ semanasDeCarga: 3, origen: "atleta" }}
        overrideValue={null}
        athleteValue={3}
        saveAction={save}
      />,
    );
    fireEvent.click(screen.getByTitle(/Descarga cada 4 semanas/));
    fireEvent.click(await screen.findByText("2+1"));
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith({ periodizationId: "plan-77", value: 2 });
    });
  });

  it("«Heredar» escribe null (y describe qué heredaría)", async () => {
    const save = vi.fn(async () => ({ ok: true as const }));
    render(
      <CicloRecuperacionField
        periodizationId="plan-77"
        ciclo={{ semanasDeCarga: 2, origen: "plan" }}
        overrideValue={2}
        athleteValue={4}
        saveAction={save}
      />,
    );
    fireEvent.click(screen.getByTitle(/Descarga cada 3 semanas/));
    const heredar = await screen.findByText(/Heredar/);
    // La opción DESCRIBE qué heredaría (el ciclo del atleta) antes de elegirla.
    expect(heredar.closest("button")?.textContent).toMatch(/atleta: 4\+1/);
    fireEvent.click(heredar);
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith({ periodizationId: "plan-77", value: null });
    });
  });
});
