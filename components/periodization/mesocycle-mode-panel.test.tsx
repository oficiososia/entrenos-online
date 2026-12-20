// @vitest-environment jsdom

/**
 * Tests de <MesocycleModeEditor> (el editor de modo de UN bloque). El picker
 * de mesociclo (<MesocycleModePanel>) y sus tests se borraron con el panel de
 * individualización (limpieza del 20-dic-2026).
 *
 * Mocks: mesocycle-mode-actions (preview/save no llegan a llamarse) y
 * sonner → vi.fn().
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/(app)/periodization/[id]/mesocycle-mode-actions", () => ({
  previewMesocycleBlockMode: vi.fn(),
  saveMesocycleBlockMode: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import type { MesocycleModeOption } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { MesocycleModeEditor } from "./mesocycle-mode-panel";

const UUID_BASE = "a328f334-d204-41c7-9eef-56a3ebe3bf2e";

/**
 * Fusión "Objetivo del bloque" (docs/specs pendiente de archivar): el texto
 * automático por fase deja de escribirse en BD y pasa a ser una sugerencia de
 * arranque — el placeholder nativo del Textarea de "Objetivo del bloque"
 * (visible solo mientras está vacío, y nunca guardable por sí solo). Se
 * prueba contra `MesocycleModeEditor` directamente.
 */
describe("MesocycleModeEditor — sugerencia por fase en el placeholder", () => {
  const BASE_MESO: MesocycleModeOption = {
    id: UUID_BASE,
    order_index: 1,
    start_date: "2026-08-03",
    end_date: "2026-08-30",
    phase_name: "Base",
    phase_color_hex: "#3366ff",
    phase_code: "base",
    coach_block_mode: null,
    coach_block_objective: null,
    coach_limiter_discipline: null,
    coach_block_adjusted: false,
  };

  it("coach_block_objective vacío + phase_code canónico: el placeholder es la sugerencia NOTE_BY_PHASE", () => {
    const { container } = render(
      <MesocycleModeEditor
        periodizationId="p-1"
        mesocycle={BASE_MESO}
        inverseActive={false}
        withObjective
        onSaved={vi.fn()}
      />,
    );
    // container.querySelector (no getByLabelText/getByRole): el Textarea vive
    // dentro de un <details> plegado por defecto sin objetivo real —
    // querySelector lo encuentra igual, esté o no visualmente abierto.
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    expect(textarea.placeholder).toBe("Base aeróbica con volumen progresivo");
    // La sugerencia NUNCA se pre-rellena como valor real: sigue vacío hasta
    // que el coach escribe algo de verdad.
    expect(textarea.value).toBe("");
  });

  it("phase_code fuera del catálogo canónico del proyecto: cae al ejemplo genérico de siempre", () => {
    const { container } = render(
      <MesocycleModeEditor
        periodizationId="p-1"
        mesocycle={{ ...BASE_MESO, phase_code: "preparatorio_general" }}
        inverseActive={false}
        withObjective
        onSaved={vi.fn()}
      />,
    );
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea.placeholder).toContain("Construir base aeróbica y técnica");
  });

  it("phase_code ausente (undefined): cae al ejemplo genérico sin reventar", () => {
    const { phase_code: _omit, ...withoutPhaseCode } = BASE_MESO;
    void _omit;
    const { container } = render(
      <MesocycleModeEditor
        periodizationId="p-1"
        mesocycle={withoutPhaseCode as MesocycleModeOption}
        inverseActive={false}
        withObjective
        onSaved={vi.fn()}
      />,
    );
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea.placeholder).toContain("Construir base aeróbica y técnica");
  });

  it("con coach_block_objective YA escrito, el valor real gana — la sugerencia no lo pisa", () => {
    const { container } = render(
      <MesocycleModeEditor
        periodizationId="p-1"
        mesocycle={{ ...BASE_MESO, coach_block_objective: "Foco en técnica de nado" }}
        inverseActive={false}
        withObjective
        onSaved={vi.fn()}
      />,
    );
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Foco en técnica de nado");
  });

  it("sin withObjective (contexto del badge de la barra), no pinta ningún Textarea de objetivo", () => {
    const { container } = render(
      <MesocycleModeEditor
        periodizationId="p-1"
        mesocycle={BASE_MESO}
        inverseActive={false}
        onSaved={vi.fn()}
      />,
    );
    expect(container.querySelector("textarea")).toBeNull();
  });
});
