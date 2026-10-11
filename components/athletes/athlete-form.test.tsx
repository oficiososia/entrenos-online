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
      <AthleteForm mode="create" formId="test-form" defaultValues={{}} />,
    );

    expect(container.textContent).not.toContain(CLEAR_VALUE);
    // Ni siquiera como atributo/valor visible en el DOM renderizado.
    expect(document.body.textContent).not.toContain(CLEAR_VALUE);
  });

  it("sin declarar, los selects muestran su placeholder humano", () => {
    render(<AthleteForm mode="create" formId="test-form" defaultValues={{}} />);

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
        mode="create"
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
        mode="create"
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
      <AthleteForm mode="create" formId="test-form" defaultValues={{}} />,
    );
    const text = container.textContent ?? "";

    expect(text).not.toContain("TP-style");
    expect(text).not.toContain("TP recomienda");
    expect(text).not.toContain("deload");
    expect(text).not.toContain("(ATP)");
    expect(text).toContain("Referencia: ~40-50% del promedio semanal.");
  });

  it("el ciclo de recuperación se explica con el número, no con una N literal", () => {
    const { container } = render(
      <AthleteForm
        mode="create"
        formId="test-form"
        defaultValues={{ recovery_cycle_weeks: "3" }}
      />,
    );
    expect(container.textContent).toContain(
      "Una de cada 3 semanas será de descarga.",
    );
    expect(container.textContent).not.toContain("Cada N semanas");
  });
});

describe("AthleteForm — un botón «Historial» por campo, junto a SU etiqueta", () => {
  it("cada «Historial» va solo en su fila, nunca se amontonan", () => {
    render(
      <AthleteForm
        mode="edit"
        formId="test-form"
        athleteId="00000000-0000-0000-0000-000000000001"
        defaultValues={{ first_name: "Ana", last_name: "Pérez", gender: "female" }}
      />,
    );

    const botones = screen.getAllByRole("button", { name: /historial/i });
    expect(botones.length).toBeGreaterThan(0);
    for (const boton of botones) {
      // La fila de la etiqueta tiene dos hijos: la etiqueta y su grupo de
      // metadatos; en ese grupo hay UN botón — antes había hasta cuatro.
      const grupo = boton.parentElement!;
      expect(
        grupo.querySelectorAll("button").length,
        `fila con varios «Historial»: ${grupo.parentElement?.textContent}`,
      ).toBe(1);
    }
  });

  it("en alta no hay historial que enseñar", () => {
    render(<AthleteForm mode="create" formId="test-form" defaultValues={{}} />);
    expect(screen.queryByRole("button", { name: /historial/i })).toBeNull();
  });
});
