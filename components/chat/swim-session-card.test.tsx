// @vitest-environment jsdom

/**
 * Regresión del guardado de una PIEZA generada por el copiloto de biblioteca
 * ("Guardar como pieza" de `SwimSessionCard`):
 *
 *  - La coordenada DESTINO es explícita ANTES de guardar: el botón dice
 *    "Guardar en Z4 · Progresión · N5". Antes decía "Guardar como pieza" y la
 *    pieza aterrizaba en la celda que el copiloto había elegido en su tool-call
 *    (el coach pidió "para todos los niveles" y acabó en N5 sin verlo).
 *  - Tras guardar, la confirmación dice DÓNDE aterrizó y enlaza a la pieza:
 *    toast con la coordenada + acción "Ver pieza", y línea persistente en la
 *    card. Antes: toast genérico ("Pieza guardada en el catálogo") y un ✓ sin
 *    coordenada ni enlace.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// Mocks (hoisted)
// ---------------------------------------------------------------------------

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    message: vi.fn(),
  },
}));

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/app/(app)/retroalimentacion-actions", () => ({
  registrarDecisionDelCopiloto: vi.fn(async () => null),
}));

vi.mock("@/app/(app)/library/swim-catalog-actions", () => ({
  saveSwimBlockToCatalog: vi.fn(),
  applySwimVariation: vi.fn(),
  saveSwimSessionToLibrary: vi.fn(),
}));

import { SwimSessionCard } from "@/components/chat/swim-session-card";
import type { SwimSessionCardData } from "@/components/chat/swim-session-card";
import { saveSwimBlockToCatalog } from "@/app/(app)/library/swim-catalog-actions";
import { toast } from "sonner";

const mockSave = vi.mocked(saveSwimBlockToCatalog);
const mockToastSuccess = vi.mocked(toast.success);
const mockToastError = vi.mocked(toast.error);

// ---------------------------------------------------------------------------
// Fixture — la pieza Z4 del bug: el copiloto propuso desarrollo_progresion · N5
// ---------------------------------------------------------------------------

function blockCard(): SwimSessionCardData {
  return {
    kind: "generate",
    pool_length_m: 25,
    total_volume_m: 1600,
    segments: [{ role: "main", text: "8x100 Z4 c/2'00" }],
    rationale: null,
    warnings: null,
    structure: { pool_length_m: 25, laps: [] },
    proposedText: "8x100 Z4 c/2'00",
    block: {
      zone_code: "Z4",
      objective_code: "desarrollo_progresion",
      level_n: 5,
      description: "8x100 Z4 c/2'00",
      structure: { pool_length_m: 25, laps: [] },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Coordenada visible ANTES de guardar
// ---------------------------------------------------------------------------

describe("SwimSessionCard — coordenada destino de la pieza", () => {
  it("el botón dice a qué celda va (no 'Guardar como pieza' a ciegas)", () => {
    render(<SwimSessionCard data={blockCard()} />);

    expect(
      screen.getByRole("button", { name: /Guardar en Z4 · Progresión · N5/ }),
    ).toBeDefined();
    // El copy antiguo, ciego, ya no existe.
    expect(screen.queryByText("Guardar como pieza")).toBeNull();
  });

  it("guarda en la coordenada mostrada (natación · Z4 · progresión · N5)", async () => {
    mockSave.mockResolvedValue({
      ok: true,
      data: { block_id: 514, variation_index: 1 },
    });

    render(<SwimSessionCard data={blockCard()} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Guardar en Z4 · Progresión · N5/ }),
    );

    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave.mock.calls[0][0]).toMatchObject({
      zone_code: "Z4",
      objective_code: "desarrollo_progresion",
      level_n: 5,
    });
  });
});

// ---------------------------------------------------------------------------
// Confirmación: dónde aterrizó + cómo llegar
// ---------------------------------------------------------------------------

describe("SwimSessionCard — confirmación tras guardar la pieza", () => {
  it("el toast lleva la coordenada y una acción para ver la pieza", async () => {
    mockSave.mockResolvedValue({
      ok: true,
      data: { block_id: 514, variation_index: 1 },
    });

    render(<SwimSessionCard data={blockCard()} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Guardar en Z4 · Progresión · N5/ }),
    );

    await waitFor(() => expect(mockToastSuccess).toHaveBeenCalledTimes(1));
    const [message, options] = mockToastSuccess.mock.calls[0] as [
      string,
      { action?: { label: string; onClick: () => void } } | undefined,
    ];
    expect(message).toBe("Guardada en Z4 · Progresión · N5");
    expect(options?.action?.label).toBe("Ver pieza");

    // La acción navega a la pieza guardada (no deja al coach buscándola).
    options?.action?.onClick();
    expect(mockPush).toHaveBeenCalledWith("/library/blocks/514");
  });

  it("la card deja un enlace persistente a la celda donde aterrizó", async () => {
    mockSave.mockResolvedValue({
      ok: true,
      data: { block_id: 514, variation_index: 1 },
    });

    render(<SwimSessionCard data={blockCard()} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Guardar en Z4 · Progresión · N5/ }),
    );

    const link = await screen.findByRole("link", {
      name: /Guardada en Z4 · Progresión · N5/,
    });
    expect(link.getAttribute("href")).toBe("/library/blocks/514");
  });

  it("si falla, avisa con el error del servidor y ofrece reintentar en la misma celda", async () => {
    mockSave.mockResolvedValue({ ok: false, error: "Zona Z9 no válida." });

    render(<SwimSessionCard data={blockCard()} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Guardar en Z4 · Progresión · N5/ }),
    );

    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith("Zona Z9 no válida."),
    );
    expect(
      await screen.findByRole("button", {
        name: /Reintentar · Z4 · Progresión · N5/,
      }),
    ).toBeDefined();
  });
});
