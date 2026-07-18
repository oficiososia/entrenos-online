// @vitest-environment jsdom

/**
 * Tests for AiPlanTrigger (Fase 3 autoría directa — un solo flujo de
 * revisión para la IA semanal).
 *
 * AiPlanTrigger ya no llama a /api/ai/orchestrate ni abre su propio
 * review-sheet (AiProposalReviewSheet, eliminado en esta fase): delega en
 * GenerateWeekButton, el mismo componente que usa el botón por fila del
 * microciclo. Estos tests cubren SOLO el mapeo de props que hace este
 * wrapper (methodologyId → noMethodology, assignmentsCount → alreadyFull
 * contra FULL_WEEK_THRESHOLD) — el fetch/toast interno de GenerateWeekButton
 * no es responsabilidad de este componente y no se re-testea aquí.
 *
 * Mocks:
 *  - next/navigation useRouter → stub (GenerateWeekButton lo usa internamente)
 *  - sonner toast → vi.fn()
 *  - components/ui/tooltip → stub inline (mismo patrón que
 *    validation-queue-panel.test.tsx: evita floating-ui/portales en jsdom;
 *    solo necesitamos comprobar que el botón queda deshabilitado y que el
 *    contenido del tooltip está presente)
 */

import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(() => "toast-id"),
    dismiss: vi.fn(),
  },
}));

vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ render: renderProp }: { render: React.ReactElement }) =>
    renderProp,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  TooltipProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import { AiPlanTrigger } from "./ai-plan-trigger";
import { FULL_WEEK_THRESHOLD } from "./generate-week-button";

describe("AiPlanTrigger", () => {
  it("renders the same 'Generar semana con IA' entry point as the row button, enabled", () => {
    render(
      <AiPlanTrigger
        microcycleId="mc-1"
        methodologyId="meth-1"
        assignmentsCount={0}
      />,
    );
    const btn = screen.getByRole("button", {
      name: /Generar semana con IA/i,
    });
    expect(btn).toHaveProperty("disabled", false);
    expect(screen.getByText("Generar semana")).toBeDefined();
  });

  it("disables the button and explains why when there is no methodology assigned", () => {
    render(
      <AiPlanTrigger
        microcycleId="mc-1"
        methodologyId={null}
        assignmentsCount={0}
      />,
    );
    const btn = screen.getByRole("button", {
      name: /Generar semana con IA/i,
    });
    expect(btn).toHaveProperty("disabled", true);
    expect(screen.getByText(/Asigna una metodología primero/i)).toBeDefined();
  });

  it(`disables the button once assignmentsCount reaches FULL_WEEK_THRESHOLD (${FULL_WEEK_THRESHOLD})`, () => {
    render(
      <AiPlanTrigger
        microcycleId="mc-1"
        methodologyId="meth-1"
        assignmentsCount={FULL_WEEK_THRESHOLD}
      />,
    );
    const btn = screen.getByRole("button", {
      name: /Generar semana con IA/i,
    });
    expect(btn).toHaveProperty("disabled", true);
    expect(screen.getByText(/Esta semana ya está completa/i)).toBeDefined();
  });

  it("stays enabled just below FULL_WEEK_THRESHOLD", () => {
    render(
      <AiPlanTrigger
        microcycleId="mc-1"
        methodologyId="meth-1"
        assignmentsCount={FULL_WEEK_THRESHOLD - 1}
      />,
    );
    const btn = screen.getByRole("button", {
      name: /Generar semana con IA/i,
    });
    expect(btn).toHaveProperty("disabled", false);
  });
});
