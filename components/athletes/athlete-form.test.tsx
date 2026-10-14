// @vitest-environment jsdom

/**
 * Tests del formulario del atleta.
 *
 * Lo que se fija (regresión real vista en pantalla): con el atleta SIN
 * limitadores y SIN género declarados, los selects mostraban el centinela
 * crudo `__clear__` en el estado CERRADO, sin necesidad de abrirlos. La causa
 * es que `<SelectValue>` sin children explícitos cae a pintar el `value` en
 * bruto (mismo gotcha ya arreglado en athlete-levels-editor.tsx).
 *
 * El formulario es solo de ALTA: la edición vive en la ficha compacta y sus
 * tests en `athlete-ficha.test.tsx`.
 *
 * Mocks (mismo patrón que field-history-modal.test.tsx y
 * athlete-injuries-card.test.tsx):
 *  - las server actions de la ficha → vi.fn() (arrastran `lib/auth.ts`,
 *    server-only, que Vitest no resuelve en jsdom)
 *  - sonner toast → vi.fn()
 */

import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/app/(app)/athletes/actions", () => ({
  uploadAthletePhoto: vi.fn(),
  removeAthletePhoto: vi.fn(),
  updateAthleteLevel: vi.fn(),
}));

vi.mock("@/lib/athletes/field-actions", () => ({
  fetchFieldHistory: vi.fn().mockResolvedValue([]),
}));

import { AthleteForm } from "./athlete-form";

const CLEAR_VALUE = "__clear__";

describe("AthleteForm — el centinela __clear__ nunca llega a pantalla", () => {
  it("sin limitadores ni género declarados, NO pinta '__clear__' en ningún sitio", () => {
    const { container } = render(
      <AthleteForm formId="test-form" defaultValues={{}} />,
    );

    expect(container.textContent).not.toContain(CLEAR_VALUE);
    // Ni siquiera como atributo/valor visible en el DOM renderizado.
    expect(document.body.textContent).not.toContain(CLEAR_VALUE);
  });

  it("sin declarar, los selects muestran su placeholder humano", () => {
    render(<AthleteForm formId="test-form" defaultValues={{}} />);

    // Un "Sin declarar" por disciplina (natación, ciclismo, carrera).
    expect(screen.getAllByText("Sin declarar")).toHaveLength(3);
    // Género sin especificar.
    expect(screen.getAllByText("Sin especificar").length).toBeGreaterThan(0);
    // Los tres niveles iniciales (modo create) también son legibles.
    expect(screen.getAllByText("Sin nivel")).toHaveLength(3);
  });

  it("con limitador y género elegidos, el trigger muestra la ETIQUETA de la opción", () => {
    const { container } = render(
      <AthleteForm
        formId="test-form"
        defaultValues={{
          performance_limiter_swim: "vo2max",
          performance_limiter_bike: "economy",
          performance_limiter_run: "none",
          gender: "female",
        }}
      />,
    );

    expect(container.textContent).not.toContain(CLEAR_VALUE);
    expect(screen.getByText("VO2max (potencia aeróbica)")).toBeTruthy();
    expect(screen.getByText("Economía de movimiento")).toBeTruthy();
    expect(screen.getByText("Sin limitador claro")).toBeTruthy();
    expect(screen.getByText("Mujer")).toBeTruthy();
  });

  it("lo que se envía NO cambia: vacío se manda vacío y elegido se manda su value", () => {
    const { container } = render(
      <AthleteForm
        formId="test-form"
        defaultValues={{
          performance_limiter_swim: "vo2max",
          gender: "",
        }}
      />,
    );

    const swim = container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="performance_limiter_swim"]',
    );
    const bike = container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="performance_limiter_bike"]',
    );
    const gender = container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="gender"]',
    );
    const levelSwim = container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="level_natacion"]',
    );

    expect(swim?.value).toBe("vo2max");
    expect(bike?.value).toBe("");
    expect(gender?.value).toBe("");
    expect(levelSwim?.value).toBe("");
  });
});

describe("AthleteForm — texto sin jerga", () => {
  it("no nombra a TrainingPeaks ni a su abreviatura en los hints", () => {
    const { container } = render(
      <AthleteForm formId="test-form" defaultValues={{}} />,
    );
    const text = container.textContent ?? "";

    expect(text).not.toContain("TP-style");
    expect(text).not.toContain("TP recomienda");
    expect(text).not.toContain("deload");
    expect(text).not.toContain("(ATP)");
    // Sin textos que expliquen (regla del entrenador, 14-oct): la referencia
    // de la banda va en el placeholder «Sugerido: …», no en un párrafo.
    expect(text).not.toContain("Referencia:");
    expect(text).not.toContain("será de descarga");
  });

  it("el ciclo de recuperación se nombra con el número, no con una N literal", () => {
    const { container } = render(
      <AthleteForm
        formId="test-form"
        defaultValues={{ recovery_cycle_weeks: "3" }}
      />,
    );
    expect(container.textContent).toContain("Cada 3 semanas");
    expect(container.textContent).not.toContain("Cada N semanas");
  });
});

describe("AthleteForm — el alta no tiene historial", () => {
  it("no pinta ningún botón de historial: el atleta todavía no existe", () => {
    render(<AthleteForm formId="test-form" defaultValues={{}} />);
    expect(screen.queryByRole("button", { name: /historial/i })).toBeNull();
  });
});
