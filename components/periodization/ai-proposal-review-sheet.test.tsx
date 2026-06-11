// @vitest-environment jsdom

/**
 * Tests for AiProposalReviewSheet (D4.3 Sprint 1.3).
 *
 * Mocks:
 *  - acceptAiProposal → vi.fn()
 *  - rejectAiProposal → vi.fn()
 *  - sonner toast → vi.fn()
 *
 * Covers:
 *  1. Renders quality score
 *  2. Renders assignment rows
 *  3. Renders warnings
 *  4. Renders breakdown bars
 *  5. Accept button calls acceptAiProposal with proposal_id
 *  6. Reject button calls rejectAiProposal with proposal_id
 *  7. Accept/Reject buttons are disabled when proposal_id is null (dry-run)
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// Mocks (hoisted before imports that use them)
// ---------------------------------------------------------------------------

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock(
  "@/app/(app)/periodization/[id]/ai-proposal-actions",
  () => ({
    acceptAiProposal: vi.fn().mockResolvedValue(undefined),
    rejectAiProposal: vi.fn().mockResolvedValue(undefined),
  }),
);

// Base UI Dialog needs a proper DOM environment. Mock it to a simple
// div+children wrapper so we don't need to deal with portals in jsdom.
vi.mock("@base-ui/react/dialog", () => {
  const Root = ({
    open,
    children,
  }: {
    open?: boolean;
    children: React.ReactNode;
  }) => (open ? <div data-testid="sheet-root">{children}</div> : null);
  const Trigger = ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  );
  const Portal = ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  );
  const Backdrop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  const Popup = ({
    children,
  }: {
    children: React.ReactNode;
    "data-slot"?: string;
    "data-side"?: string;
    className?: string;
  }) => <div data-testid="sheet-popup">{children}</div>;
  const Close = ({
    children,
    render: _render,
  }: {
    children?: React.ReactNode;
    render?: React.ReactNode;
  }) => <button data-testid="sheet-close">{children}</button>;
  const Title = ({
    children,
    className,
  }: {
    children: React.ReactNode;
    className?: string;
  }) => <h2 className={className}>{children}</h2>;
  const Description = ({
    children,
    className,
  }: {
    children: React.ReactNode;
    className?: string;
  }) => <p className={className}>{children}</p>;
  return { Dialog: { Root, Trigger, Portal, Backdrop, Popup, Close, Title, Description } };
});

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { AiProposalReviewSheet } from "./ai-proposal-review-sheet";
import { acceptAiProposal, rejectAiProposal } from "@/app/(app)/periodization/[id]/ai-proposal-actions";
import type { AiMicroProposal } from "./generate-ai-plan-button";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PROPOSAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PERIODIZATION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const sampleProposal: AiMicroProposal = {
  proposal_id: PROPOSAL_ID,
  microcycle_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  quality_score: 82,
  quality_breakdown: { tss_compliance: 90, session_count: 65 },
  rationale: "Semana polarizada con 3 sesiones aeróbicas y 1 de alta intensidad.",
  warnings: ["Carga alta para el atleta en semana de build."],
  assignments: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      scheduled_date: "2026-06-09",
      workout_id: 101,
      planned_tss: 60,
      discipline_code: "natacion",
      zone_code: "Z2",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      scheduled_date: "2026-06-11",
      workout_id: 202,
      planned_tss: 80,
      discipline_code: "ciclismo",
      zone_code: "Z4",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      scheduled_date: "2026-06-13",
      workout_id: null,
      planned_tss: null,
      discipline_code: "carrera",
      zone_code: null,
    },
  ],
};

function renderSheet(
  overrides: Partial<{
    open: boolean;
    proposal: AiMicroProposal | null;
  }> = {},
) {
  const onOpenChange = vi.fn();
  render(
    <AiProposalReviewSheet
      open={overrides.open ?? true}
      onOpenChange={onOpenChange}
      proposal={overrides.proposal ?? sampleProposal}
      periodizationId={PERIODIZATION_ID}
    />,
  );
  return { onOpenChange };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AiProposalReviewSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders quality score badge", () => {
    renderSheet();
    expect(screen.getByText("82/100")).toBeDefined();
  });

  it("renders all assignment rows by date", () => {
    renderSheet();
    expect(screen.getByText("2026-06-09")).toBeDefined();
    expect(screen.getByText("2026-06-11")).toBeDefined();
    expect(screen.getByText("2026-06-13")).toBeDefined();
  });

  it("renders warnings", () => {
    renderSheet();
    expect(
      screen.getByText("Carga alta para el atleta en semana de build."),
    ).toBeDefined();
  });

  it("renders breakdown labels", () => {
    renderSheet();
    expect(screen.getByText("tss compliance")).toBeDefined();
    expect(screen.getByText("session count")).toBeDefined();
  });

  it("calls acceptAiProposal when Accept button is clicked", async () => {
    renderSheet();
    const btn = screen.getByRole("button", { name: /Aceptar/i });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(acceptAiProposal).toHaveBeenCalledWith(PROPOSAL_ID);
    });
  });

  it("calls rejectAiProposal when Reject button is clicked", async () => {
    renderSheet();
    const btn = screen.getByRole("button", { name: /Rechazar/i });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(rejectAiProposal).toHaveBeenCalledWith(PROPOSAL_ID);
    });
  });

  it("disables Accept and Reject buttons when proposal_id is null (dry-run)", () => {
    renderSheet({ proposal: { ...sampleProposal, proposal_id: null } });
    const accept = screen.getByRole("button", { name: /Aceptar/i });
    const reject = screen.getByRole("button", { name: /Rechazar/i });
    expect(accept).toHaveProperty("disabled", true);
    expect(reject).toHaveProperty("disabled", true);
  });

  it("renders nothing when open is false", () => {
    renderSheet({ open: false });
    expect(screen.queryByTestId("sheet-root")).toBeNull();
  });
});
