// @vitest-environment jsdom

/**
 * Test de regresión del picker de mesociclo (review 3 §2.1): el trigger del
 * <Select> mostraba el UUID CRUDO del mesociclo seleccionado
 * ("a328f334-…▼") porque <SelectValue> no llevaba children explícitos —
 * gotcha de @base-ui documentado en el propio fichero (NO_LIMITER) que los
 * otros dos <Select> ya esquivaban. El trigger debe pintar la etiqueta
 * humana (fase + rango de fechas + modo declarado) y el UUID no debe
 * aparecer en ningún punto del árbol renderizado.
 *
 * Mocks (mismo patrón que mesocycle-bar.test.tsx):
 *  - mesocycle-mode-actions completo: fetchMesocyclesForModePicker resuelve
 *    fixtures; preview/save no llegan a llamarse con el Select cerrado.
 *  - sonner → vi.fn().
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/app/(app)/periodization/[id]/mesocycle-mode-actions", () => ({
  fetchMesocyclesForModePicker: vi.fn(),
  previewMesocycleBlockMode: vi.fn(),
  saveMesocycleBlockMode: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import { fetchMesocyclesForModePicker } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import type { MesocycleModeOption } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { MesocycleModePanel, MesocycleModeEditor } from "./mesocycle-mode-panel";

/** El UUID que se llegó a ver pintado en vivo (review 3 §2.1). */
const UUID_BASE = "a328f334-d204-41c7-9eef-56a3ebe3bf2e";
const UUID_BUILD = "11111111-2222-3333-4444-555555555555";

const MESOCYCLES: MesocycleModeOption[] = [
  {
    id: UUID_BASE,
    order_index: 1,
    start_date: "2026-08-03",
    end_date: "2026-08-30",
    phase_name: "Base",
    phase_color_hex: "#3366ff",
    coach_block_mode: null,
    coach_block_objective: null,
    coach_limiter_discipline: null,
    coach_block_adjusted: false,
  },
  {
    id: UUID_BUILD,
    order_index: 2,
    start_date: "2026-08-31",
    end_date: "2026-09-27",
    phase_name: "Build",
    phase_color_hex: "#ff6633",
    coach_block_mode: "calidad",
    coach_block_objective: null,
    coach_limiter_discipline: null,
    coach_block_adjusted: false,
  },
];

describe("MesocycleModePanel — picker de mesociclo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchMesocyclesForModePicker).mockResolvedValue(MESOCYCLES);
  });

  it("el trigger cerrado pinta la etiqueta humana del mesociclo, nunca su UUID", async () => {
    const { container } = render(
      <MesocycleModePanel periodizationId="p-1" inverseActive={false} />,
    );

    // Al cargar, el primer mesociclo queda seleccionado por defecto y su
    // etiqueta (fase + fechas) debe verse en el trigger del picker.
    await waitFor(() => {
      const trigger = container.querySelector('[data-slot="select-trigger"]');
      expect(trigger).toBeTruthy();
      expect(trigger!.textContent).toContain("Base · 03/08–30/08");
    });

    // Regresión: el id interno no aparece en NINGÚN sitio del árbol.
    expect(container.textContent).not.toContain(UUID_BASE);
    expect(container.textContent).not.toContain(UUID_BUILD);
  });

  it("con initialMesocycleId preselecciona ese bloque y añade el modo declarado a la etiqueta", async () => {
    const { container } = render(
      <MesocycleModePanel
        periodizationId="p-1"
        inverseActive={false}
        initialMesocycleId={UUID_BUILD}
      />,
    );

    await waitFor(() => {
      const trigger = container.querySelector('[data-slot="select-trigger"]');
      expect(trigger).toBeTruthy();
      expect(trigger!.textContent).toContain("Build · 31/08–27/09 · Calidad");
    });

    expect(container.textContent).not.toContain(UUID_BUILD);
  });
});

/**
 * Fusión "Objetivo del bloque" (docs/specs pendiente de archivar): el texto
 * automático por fase deja de escribirse en BD y pasa a ser una sugerencia de
 * arranque — el placeholder nativo del Textarea de "Objetivo del bloque"
 * (visible solo mientras está vacío, y nunca guardable por sí solo). Se
 * prueba contra `MesocycleModeEditor` directamente (no contra
 * `MesocycleModePanel`, que no pasa `withObjective` en el contexto del badge
 * de la barra del timeline).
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
