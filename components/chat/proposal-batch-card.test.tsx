// @vitest-environment jsdom

/**
 * Regresión de los bugs de sincronización de estado del batch de propuestas
 * (auditoría de interfaz — área chat):
 *
 *  - P1-13: si getWorkoutSummary falla, la fila NO se queda colgada en
 *    "Cargando…" para siempre — muestra un error con "Reintentar" y permite
 *    Aceptar/Rechazar igualmente.
 *  - P1-15: el padre (ProposalBatchCard) es la fuente de verdad. Tras
 *    "Aceptar todas" las tarjetas hijas se resincronizan a "Asignada" (no
 *    siguen ofreciendo Aceptar sobre una propuesta ya resuelta); y una
 *    aceptación individual actualiza el contador de pendientes del padre
 *    (la barra global desaparece cuando queda ≤1 pendiente).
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

vi.mock("@/app/(app)/periodization/proposals-actions", () => ({
  acceptProposal: vi.fn(),
  rejectProposal: vi.fn(),
  undoProposalAcceptance: vi.fn(),
  acceptProposalBatch: vi.fn(),
  acceptNewWorkoutProposal: vi.fn(),
  acceptAsCustom: vi.fn(),
}));

vi.mock("@/app/(app)/periodization/copilot-card-actions", () => ({
  getWorkoutSummary: vi.fn(),
}));

import { ProposalBatchCard } from "@/components/chat/proposal-batch-card";
import type { ProposalBatchCardData } from "@/components/chat/proposal-batch-card";
import {
  acceptProposal,
  acceptProposalBatch,
} from "@/app/(app)/periodization/proposals-actions";
import { getWorkoutSummary } from "@/app/(app)/periodization/copilot-card-actions";

const mockAcceptProposal = vi.mocked(acceptProposal);
const mockAcceptBatch = vi.mocked(acceptProposalBatch);
const mockGetSummary = vi.mocked(getWorkoutSummary);

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function embeddedSummary(id: number, description: string) {
  return {
    id,
    description,
    discipline: "natacion",
    zone: "Z2",
    objective: "aerobico",
    level: 5,
    variation_index: 1,
    target_duration_seconds: 1800,
    target_volume_meters: 1500,
  };
}

/** Batch de 2 propuestas con resumen embebido (no dispara fetch). */
function batchWithEmbeddedSummaries(): ProposalBatchCardData {
  return {
    batch_id: "batch-1",
    hours_total: 2,
    distribution_by_discipline: { natacion: 2 },
    proposals: [
      {
        proposal_id: "p1",
        scheduled_date: "2026-07-14",
        workout_id: 101,
        workout_summary: embeddedSummary(101, "Nadar 400m suave"),
      },
      {
        proposal_id: "p2",
        scheduled_date: "2026-07-15",
        workout_id: 102,
        workout_summary: embeddedSummary(102, "Series 8x100"),
      },
    ],
  };
}

/** Batch de 1 propuesta SIN resumen (workout_id) → dispara fetch. */
function batchNeedingFetch(): ProposalBatchCardData {
  return {
    batch_id: "batch-2",
    hours_total: 1,
    distribution_by_discipline: { natacion: 1 },
    proposals: [
      {
        proposal_id: "p1",
        scheduled_date: "2026-07-14",
        workout_id: 101,
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Por defecto no se necesita fetch (proposals con summary embebido).
  mockGetSummary.mockResolvedValue({ ok: false, error: "no llamado" });
});

// ---------------------------------------------------------------------------
// P1-13 — fallo de summary con reintento
// ---------------------------------------------------------------------------

describe("ProposalBatchCard — P1-13 (fallo al cargar el resumen)", () => {
  it("muestra error + Reintentar (no spinner infinito) y permite Aceptar", async () => {
    mockGetSummary.mockResolvedValueOnce({ ok: false, error: "boom" });

    render(<ProposalBatchCard batch={batchNeedingFetch()} />);

    // La fila cae en estado de error, no en "Cargando…" perpetuo.
    await waitFor(() =>
      expect(
        screen.getByText(/No pudimos cargar el detalle/i),
      ).toBeDefined(),
    );
    expect(screen.queryByText(/Cargando…/)).toBeNull();

    // Reintentar disponible, y la propuesta se puede Aceptar pese al fallo.
    expect(
      screen.getByRole("button", { name: /Reintentar/i }),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Aceptar propuesta" }),
    ).toBeDefined();
  });

  it("Reintentar recarga el resumen y quita el error", async () => {
    mockGetSummary
      .mockResolvedValueOnce({ ok: false, error: "boom" })
      .mockResolvedValueOnce({
        ok: true,
        workout: {
          id: 101,
          description: "Nadar 400m suave",
          variation_index: 1,
          discipline: "natacion",
          zone: "Z2",
          objective: "aerobico",
          level: 5,
          target_duration_seconds: 1800,
          target_volume_meters: 1500,
        },
      });

    render(<ProposalBatchCard batch={batchNeedingFetch()} />);

    await waitFor(() =>
      expect(
        screen.getByText(/No pudimos cargar el detalle/i),
      ).toBeDefined(),
    );

    fireEvent.click(screen.getByRole("button", { name: /Reintentar/i }));

    await waitFor(() =>
      expect(screen.getByText("Nadar 400m suave")).toBeDefined(),
    );
    expect(screen.queryByText(/No pudimos cargar el detalle/i)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// P1-15 — sincronización de estado padre ↔ hijas
// ---------------------------------------------------------------------------

describe("ProposalBatchCard — P1-15 (sincronización de estado)", () => {
  it("tras 'Aceptar todas' las hijas se resincronizan a 'Asignada'", async () => {
    mockAcceptBatch.mockResolvedValue({
      ok: true,
      data: {
        accepted_count: 2,
        pairs: [
          { proposal_id: "p1", assignment_id: "a1" },
          { proposal_id: "p2", assignment_id: "a2" },
        ],
        periodization_ids: [],
      },
    });

    render(<ProposalBatchCard batch={batchWithEmbeddedSummaries()} />);

    // Con 2 pendientes aparece la barra global.
    const aceptarTodas = screen.getByRole("button", { name: "Aceptar todas" });
    fireEvent.click(aceptarTodas);

    // Las dos tarjetas hijas adoptan el estado autoritativo del padre.
    await waitFor(() =>
      expect(screen.getAllByText(/Asignada/).length).toBe(2),
    );

    // Ya no ofrecen Aceptar (ni por fila ni global) → sin RPC-error fantasma.
    expect(screen.queryByRole("button", { name: "Aceptar propuesta" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Aceptar todas" })).toBeNull();
    expect(mockAcceptProposal).not.toHaveBeenCalled();
  });

  it("una aceptación individual actualiza el contador del padre (barra global se oculta)", async () => {
    mockAcceptProposal.mockResolvedValue({
      ok: true,
      data: { assignment_id: "a1", periodization_id: null },
    });

    render(<ProposalBatchCard batch={batchWithEmbeddedSummaries()} />);

    // Estado inicial: 2 pendientes → barra global presente, 2 botones por fila.
    expect(
      screen.getByRole("button", { name: "Aceptar todas" }),
    ).toBeDefined();
    const perRowAccept = screen.getAllByRole("button", {
      name: "Aceptar propuesta",
    });
    expect(perRowAccept).toHaveLength(2);

    // Acepta una sola tarjeta.
    fireEvent.click(perRowAccept[0]);

    // El padre pasa a 1 pendiente → la barra global desaparece (P1-15 + P2).
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Aceptar todas" }),
      ).toBeNull(),
    );
    expect(screen.getByText(/Asignada/)).toBeDefined();
    // Queda exactamente una fila pendiente accionable.
    expect(
      screen.getAllByRole("button", { name: "Aceptar propuesta" }),
    ).toHaveLength(1);
  });
});
