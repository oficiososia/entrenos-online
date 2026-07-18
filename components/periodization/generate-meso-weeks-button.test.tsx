// @vitest-environment jsdom

/**
 * Tests for GenerateMesoWeeksButton (Fase 4 autoría directa — "Generar
 * semanas del mesociclo").
 *
 * Covers three layers:
 *  1. Pure logic — annotateMesoWeeks (umbral FULL_WEEK_THRESHOLD + orden
 *     cronológico) and estimateBatchDurationLabel.
 *  2. Orchestration — generateMesoWeeksSequentially: secuencial (nunca
 *     concurrente), continue-on-error ante `ok:false` y ante una excepción,
 *     y el orden de los eventos de onProgress.
 *  3. Component — el diálogo preselecciona semanas elegibles, deja las
 *     llenas desmarcadas+deshabilitadas+etiquetadas "Llena", y al confirmar
 *     dispara POST /api/ai/generate-week-v2 secuencialmente solo para las
 *     semanas seleccionadas, con continue-on-error de extremo a extremo.
 *
 * Mocks:
 *  - next/navigation useRouter → refreshMock (vi.hoisted, para poder
 *    aseverar router.refresh() tras el lote)
 *  - sonner toast → vi.fn() (mismo patrón que ai-plan-trigger.test.tsx)
 *  - @/components/ui/dialog → stub inline con un contexto minimo
 *    open/onOpenChange, para no depender de portales/floating-ui de
 *    @base-ui/react/dialog en jsdom (mismo motivo que ai-phase-wizard.test.tsx
 *    mockea @base-ui/react/dialog para su Sheet)
 *  - global.fetch → vi.fn() (mismo patrón que ai-phase-wizard.test.tsx)
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(() => "toast-id"),
    dismiss: vi.fn(),
  },
}));

// Minimal stand-in for @/components/ui/dialog: a shared context carries the
// controlled `open` boolean + `onOpenChange` callback from <Dialog> down to
// <DialogTrigger>/<DialogContent>, so clicking the trigger element actually
// flips `open` (via the real component's own state, exactly like in the
// browser) without needing @base-ui/react/dialog's portal/focus-trap
// machinery to work inside jsdom.
vi.mock("@/components/ui/dialog", () => {
  const DialogOpenContext = React.createContext<{
    open: boolean;
    onOpenChange?: (open: boolean) => void;
  }>({ open: false });

  function Dialog({
    open,
    onOpenChange,
    children,
  }: {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    children: React.ReactNode;
  }) {
    return (
      <DialogOpenContext.Provider value={{ open: !!open, onOpenChange }}>
        {children}
      </DialogOpenContext.Provider>
    );
  }

  function DialogTrigger({
    render: renderProp,
  }: {
    render: React.ReactElement<{
      onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    }>;
  }) {
    const ctx = React.useContext(DialogOpenContext);
    return React.cloneElement(renderProp, {
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
        renderProp.props.onClick?.(e);
        ctx.onOpenChange?.(true);
      },
    });
  }

  function DialogContent({ children }: { children: React.ReactNode }) {
    const ctx = React.useContext(DialogOpenContext);
    return ctx.open ? <div data-testid="dialog-content">{children}</div> : null;
  }

  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );

  return {
    Dialog,
    DialogTrigger,
    DialogContent,
    DialogHeader: Passthrough,
    DialogTitle: Passthrough,
    DialogDescription: Passthrough,
    DialogFooter: Passthrough,
    DialogClose: Passthrough,
  };
});

const mockFetch = vi.fn();
global.fetch = mockFetch;

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import {
  GenerateMesoWeeksButton,
  annotateMesoWeeks,
  estimateBatchDurationLabel,
  generateMesoWeeksSequentially,
  type MesoWeekOption,
} from "./generate-meso-weeks-button";
import { FULL_WEEK_THRESHOLD } from "./generate-week-button";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const WEEKS: MesoWeekOption[] = [
  { id: "mc-1", week_start: "2026-03-02", assignmentsCount: 3 },
  { id: "mc-2", week_start: "2026-03-09", assignmentsCount: FULL_WEEK_THRESHOLD },
  { id: "mc-3", week_start: "2026-03-16", assignmentsCount: 0 },
];

// ---------------------------------------------------------------------------
// Pure logic
// ---------------------------------------------------------------------------

describe("annotateMesoWeeks", () => {
  it("sorts weeks by week_start ascending regardless of input order", () => {
    const shuffled = [WEEKS[2], WEEKS[0], WEEKS[1]];
    const result = annotateMesoWeeks(shuffled);
    expect(result.map((w) => w.id)).toEqual(["mc-1", "mc-2", "mc-3"]);
  });

  it("flags a week as full once assignmentsCount reaches FULL_WEEK_THRESHOLD", () => {
    const result = annotateMesoWeeks(WEEKS);
    const mc2 = result.find((w) => w.id === "mc-2");
    expect(mc2?.isFull).toBe(true);
  });

  it("does not flag weeks below FULL_WEEK_THRESHOLD as full", () => {
    const result = annotateMesoWeeks(WEEKS);
    expect(result.find((w) => w.id === "mc-1")?.isFull).toBe(false);
    expect(result.find((w) => w.id === "mc-3")?.isFull).toBe(false);
  });

  it("returns an empty array for an empty input", () => {
    expect(annotateMesoWeeks([])).toEqual([]);
  });
});

describe("estimateBatchDurationLabel", () => {
  it("returns '0 min' for zero weeks", () => {
    expect(estimateBatchDurationLabel(0)).toBe("0 min");
  });

  it("returns a seconds range under a minute for 1 week", () => {
    expect(estimateBatchDurationLabel(1)).toBe("~15-30 s");
  });

  it("returns a single-minute label when lo/hi round to the same minute", () => {
    expect(estimateBatchDurationLabel(2)).toBe("~1 min");
  });

  it("returns a minute range for larger batches", () => {
    expect(estimateBatchDurationLabel(4)).toBe("~1-2 min");
    expect(estimateBatchDurationLabel(8)).toBe("~2-4 min");
  });
});

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

describe("generateMesoWeeksSequentially", () => {
  it("does nothing for an empty week list", async () => {
    const generateOne = vi.fn();
    const summary = await generateMesoWeeksSequentially([], generateOne);
    expect(generateOne).not.toHaveBeenCalled();
    expect(summary).toEqual({ succeeded: 0, failed: 0, results: [] });
  });

  it("calls generateOne sequentially — never more than one in flight — and in order", async () => {
    let concurrent = 0;
    let maxConcurrent = 0;
    const calls: string[] = [];
    const generateOne = vi.fn(async (id: string) => {
      calls.push(id);
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await new Promise((r) => setTimeout(r, 5));
      concurrent -= 1;
      return { ok: true, count: 1 };
    });

    const summary = await generateMesoWeeksSequentially(
      ["a", "b", "c"],
      generateOne,
    );

    expect(calls).toEqual(["a", "b", "c"]);
    expect(maxConcurrent).toBe(1);
    expect(summary.succeeded).toBe(3);
    expect(summary.failed).toBe(0);
  });

  it("continues past a week that resolves ok:false (continue-on-error)", async () => {
    const generateOne = vi.fn(async (id: string) =>
      id === "b" ? { ok: false, error: "boom" } : { ok: true, count: 2 },
    );

    const summary = await generateMesoWeeksSequentially(
      ["a", "b", "c"],
      generateOne,
    );

    expect(generateOne).toHaveBeenCalledTimes(3);
    expect(summary.succeeded).toBe(2);
    expect(summary.failed).toBe(1);
    const bResult = summary.results.find((r) => r.weekId === "b");
    expect(bResult?.status).toBe("error");
    expect(bResult?.error).toBe("boom");
  });

  it("continues past a week whose generateOne throws (belt-and-suspenders)", async () => {
    const generateOne = vi.fn(async (id: string) => {
      if (id === "b") throw new Error("network dead");
      return { ok: true, count: 1 };
    });

    const summary = await generateMesoWeeksSequentially(
      ["a", "b", "c"],
      generateOne,
    );

    expect(generateOne).toHaveBeenCalledTimes(3);
    expect(summary.succeeded).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.results.find((r) => r.weekId === "b")?.error).toBe(
      "network dead",
    );
  });

  it("reports 'generating' then a final status per week via onProgress, in order", async () => {
    const generateOne = vi.fn(async (id: string) =>
      id === "b" ? { ok: false, error: "boom" } : { ok: true, count: 1 },
    );
    const events: Array<{ weekId: string; status: string }> = [];

    await generateMesoWeeksSequentially(["a", "b"], generateOne, (p) =>
      events.push({ weekId: p.weekId, status: p.status }),
    );

    expect(events).toEqual([
      { weekId: "a", status: "generating" },
      { weekId: "a", status: "success" },
      { weekId: "b", status: "generating" },
      { weekId: "b", status: "error" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

describe("GenerateMesoWeeksButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();
  });

  it("disables the trigger when there is no methodology", () => {
    render(<GenerateMesoWeeksButton weeks={WEEKS} methodologyId={null} />);
    const btn = screen.getByRole("button", {
      name: /Generar semanas del mesociclo con IA/i,
    });
    expect(btn).toHaveProperty("disabled", true);
  });

  it("disables the trigger when every week is already full", () => {
    const allFull = WEEKS.map((w) => ({
      ...w,
      assignmentsCount: FULL_WEEK_THRESHOLD,
    }));
    render(<GenerateMesoWeeksButton weeks={allFull} methodologyId="meth-1" />);
    const btn = screen.getByRole("button", {
      name: /Generar semanas del mesociclo con IA/i,
    });
    expect(btn).toHaveProperty("disabled", true);
  });

  it("disables the trigger when the mesocycle has no weeks", () => {
    render(<GenerateMesoWeeksButton weeks={[]} methodologyId="meth-1" />);
    const btn = screen.getByRole("button", {
      name: /Generar semanas del mesociclo con IA/i,
    });
    expect(btn).toHaveProperty("disabled", true);
  });

  it("enables the trigger when at least one week is eligible", () => {
    render(<GenerateMesoWeeksButton weeks={WEEKS} methodologyId="meth-1" />);
    const btn = screen.getByRole("button", {
      name: /Generar semanas del mesociclo con IA/i,
    });
    expect(btn).toHaveProperty("disabled", false);
  });

  it("opens the dialog and preselects non-full weeks, leaving the full week unchecked/disabled and labeled 'Llena'", () => {
    render(<GenerateMesoWeeksButton weeks={WEEKS} methodologyId="meth-1" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Generar semanas del mesociclo con IA/i,
      }),
    );

    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(checkboxes).toHaveLength(3);
    // Sorted by week_start: mc-1 (3 sesiones), mc-2 (llena), mc-3 (0 sesiones)
    expect(checkboxes[0].checked).toBe(true);
    expect(checkboxes[1].checked).toBe(false);
    expect(checkboxes[1].disabled).toBe(true);
    expect(checkboxes[2].checked).toBe(true);

    expect(screen.getByText("Llena")).toBeDefined();
    expect(
      screen.getByText(/Se generarán propuestas para 2 semanas/),
    ).toBeDefined();
  });

  it("updates the selection summary when a checkbox is toggled", () => {
    render(<GenerateMesoWeeksButton weeks={WEEKS} methodologyId="meth-1" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Generar semanas del mesociclo con IA/i,
      }),
    );

    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]); // uncheck mc-1, leaving only mc-3 selected

    expect(
      screen.getByText(/Se generarán propuestas para 1 semana /),
    ).toBeDefined();
  });

  it("sequentially POSTs generate-week-v2 only for selected weeks, toasts a success summary, and refreshes", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ count: 2 }),
    });

    render(<GenerateMesoWeeksButton weeks={WEEKS} methodologyId="meth-1" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Generar semanas del mesociclo con IA/i,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Generar 2 semanas/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    expect(mockFetch.mock.calls[0][0]).toBe("/api/ai/generate-week-v2");
    const firstBody = JSON.parse(
      (mockFetch.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    const secondBody = JSON.parse(
      (mockFetch.mock.calls[1] as [string, RequestInit])[1].body as string,
    );
    // Never called for mc-2 (full) — only the two eligible weeks, in
    // week_start order.
    expect(firstBody.microcycle_id).toBe("mc-1");
    expect(secondBody.microcycle_id).toBe("mc-3");

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("Propuestas listas para 2 semanas, 0 fallos"),
      );
    });
    expect(refreshMock).toHaveBeenCalled();
  });

  it("continue-on-error: a failing week does not stop the batch, and the toast reports the partial failure", async () => {
    mockFetch.mockImplementation(
      async (_url: string, init?: RequestInit) => {
        const body = JSON.parse((init?.body as string) ?? "{}");
        if (body.microcycle_id === "mc-3") {
          return { ok: false, status: 500, json: async () => ({}) };
        }
        return { ok: true, json: async () => ({ count: 1 }) };
      },
    );

    render(<GenerateMesoWeeksButton weeks={WEEKS} methodologyId="meth-1" />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Generar semanas del mesociclo con IA/i,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Generar 2 semanas/i }));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("Propuestas listas para 1 semana, 1 fallo"),
      );
    });
    expect(refreshMock).toHaveBeenCalled();
  });
});
