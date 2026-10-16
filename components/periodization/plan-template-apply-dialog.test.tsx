// @vitest-environment jsdom

/**
 * Tests de PlanTemplateApplyDialog ("Aplicar a atleta", L1 plantillas).
 *
 * Mocks calcados de clone-periodization-dialog.test.tsx (el diálogo hermano):
 *  - next/navigation useRouter → pushMock
 *  - sonner toast → vi.fn()
 *  - @/app/(app)/periodization/template-actions → applyMock (la action)
 *  - @/components/ui/dialog y @/components/ui/select → stubs que evitan el
 *    portal/floating-ui de @base-ui/react en jsdom (los SelectItem se pintan
 *    como botones siempre visibles que llaman a onValueChange).
 *
 * La PREVIEW va SIN mock: usa el módulo puro real
 * (lib/periodization/plan-templates.templateToPlanDraft) — lo que el test
 * comprueba es exactamente lo que la server action ejecutará.
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

const { applyMock } = vi.hoisted(() => ({ applyMock: vi.fn() }));
vi.mock("@/app/(app)/periodization/template-actions", () => ({
  applyTemplateToAthlete: (...args: unknown[]) => applyMock(...args),
}));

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

  const Passthrough = ({ children }: { children?: React.ReactNode }) => <>{children}</>;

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

vi.mock("@/components/ui/select", () => {
  const SelectContext = React.createContext<{
    onValueChange?: (v: string) => void;
  }>({});

  function Select({
    onValueChange,
    children,
  }: {
    value?: string;
    onValueChange?: (v: string) => void;
    children: React.ReactNode;
  }) {
    return (
      <SelectContext.Provider value={{ onValueChange }}>{children}</SelectContext.Provider>
    );
  }
  function SelectTrigger({ children }: { children?: React.ReactNode }) {
    return <div>{children}</div>;
  }
  function SelectValue({ children }: { children?: React.ReactNode; placeholder?: string }) {
    return <span>{children}</span>;
  }
  function SelectContent({ children }: { children: React.ReactNode }) {
    return <div>{children}</div>;
  }
  function SelectItem({ value, children }: { value: string; children: React.ReactNode }) {
    const ctx = React.useContext(SelectContext);
    return (
      <button type="button" onClick={() => ctx.onValueChange?.(value)}>
        {children}
      </button>
    );
  }
  return { Select, SelectTrigger, SelectValue, SelectContent, SelectItem };
});

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { PlanTemplateApplyDialog } from "./plan-template-apply-dialog";
import { toast } from "sonner";
import type { PlanTemplateListItem } from "@/app/(app)/periodization/template-actions";

const TEMPLATE_ID = "55555555-5555-4555-8555-555555555555";
const ATHLETE_WITH_EVENT = "22222222-2222-4222-8222-222222222222";
const ATHLETE_WITHOUT_EVENT = "33333333-3333-4333-8333-333333333333";

/** Plantilla base(2 sem) + pico(1 sem) — 3 semanas en total. */
const TEMPLATE: PlanTemplateListItem = {
  id: TEMPLATE_ID,
  name: "IM base",
  notes: null,
  methodology_id: null,
  target_event_type: "ironman",
  created_at: "2026-08-01T00:00:00Z",
  blocks: [
    {
      position: 0,
      phase_code: "base",
      weeks: 2,
      loading_pattern: null,
      coach_block_mode: null,
      coach_block_objective: null,
      coach_limiter_discipline: null,
    },
    {
      position: 1,
      phase_code: "pico",
      weeks: 1,
      loading_pattern: "2+1",
      coach_block_mode: "afinamiento",
      coach_block_objective: null,
      coach_limiter_discipline: null,
    },
  ],
  week_pattern: [],
  total_weeks: 3,
};

const ATHLETES = [
  { id: ATHLETE_WITH_EVENT, first_name: "Ana", last_name: "García" },
  { id: ATHLETE_WITHOUT_EVENT, first_name: "Bruno", last_name: "Pérez" },
];

// Evento A FUTURO de Ana (posterior al today real del test runner).
const A_EVENTS = [
  { athlete_id: ATHLETE_WITH_EVENT, event_date: "2027-09-26", name: "IM Vitoria" },
];

const TRAINING_PHASES = [
  { id: 1, code: "base", name: "Base", color_hex: "#22c55e" },
  { id: 3, code: "pico", name: "Pico", color_hex: "#ef4444" },
];

function renderDialog(over: Partial<React.ComponentProps<typeof PlanTemplateApplyDialog>> = {}) {
  return render(
    <PlanTemplateApplyDialog
      template={TEMPLATE}
      athletes={ATHLETES}
      aEvents={A_EVENTS}
      trainingPhases={TRAINING_PHASES}
      {...over}
    />,
  );
}

function openTrigger() {
  fireEvent.click(screen.getByRole("button", { name: /Aplicar/i }));
}

describe("PlanTemplateApplyDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sin atletas visibles, el trigger se muestra DESACTIVADO (nunca oculto) explicando por qué", () => {
    renderDialog({ athletes: [] });
    const trigger = screen.getByRole("button", { name: /Aplicar/i }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("title")).toMatch(/Necesitas un atleta/i);
  });

  it("con solo atletas de prueba ocultos, el aviso distingue la causa (?testAthletes=1)", () => {
    renderDialog({ testAthleteIds: [ATHLETE_WITH_EVENT, ATHLETE_WITHOUT_EVENT] });
    const trigger = screen.getByRole("button", { name: /Aplicar/i }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("title")).toMatch(/testAthletes=1/);
  });

  it("al elegir un atleta CON evento A futuro, recomienda anclar el final al evento y siembra su fecha", () => {
    renderDialog();
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));

    // Anclaje pre-seleccionado a event_end con la fecha de la carrera…
    const dateInput = screen.getByLabelText(/Fecha final \(evento\)/i) as HTMLInputElement;
    expect(dateInput.value).toBe("2027-09-26");
    // …y la recomendación es explícita, con el nombre del evento.
    expect(screen.getByText(/Recomendado: terminar en/i)).toBeDefined();
    expect(screen.getByText("IM Vitoria")).toBeDefined();
  });

  it("la preview pinta los bloques resultantes con el MISMO módulo puro que la action", () => {
    renderDialog();
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));

    // 3 semanas ancladas a que el último día sea 2027-09-26 (domingo) → el
    // plan arranca el 2027-09-06 (lunes); base 2 sem + pico 1 sem.
    expect(screen.getByText("Base")).toBeDefined();
    expect(screen.getByText("Pico")).toBeDefined();
    expect(screen.getByText("6 sep — 19 sep")).toBeDefined();
    expect(screen.getByText("20 sep — 26 sep")).toBeDefined();
  });

  it("al elegir un atleta SIN evento A, ancla por fecha de inicio", () => {
    renderDialog();
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Bruno Pérez" }));

    expect(screen.getByLabelText(/Fecha de inicio/i)).toBeDefined();
    expect(screen.queryByText(/Recomendado: terminar en/i)).toBeNull();
  });

  it("confirmar llama a applyTemplateToAthlete con (templateId, {athleteId, anchor}) y navega al plan nuevo", async () => {
    applyMock.mockResolvedValue({ ok: true, data: { id: "new-plan-id", partesNoCopiadas: [] } });

    renderDialog();
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear plan" }));

    await waitFor(() => expect(applyMock).toHaveBeenCalledTimes(1));
    expect(applyMock).toHaveBeenCalledWith(TEMPLATE_ID, {
      athleteId: ATHLETE_WITH_EVENT,
      anchor: { kind: "event_end", date: "2027-09-26" },
    });

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith(`/athletes/${ATHLETE_WITH_EVENT}/temporada?plan=new-plan-id`));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Ana García"));
  });

  it("una instanciación con partes perdidas avisa en vez de felicitar", async () => {
    applyMock.mockResolvedValue({
      ok: true,
      data: {
        id: "new-plan-id",
        partesNoCopiadas: [
          { parte: "el modo y los objetivos del bloque #2", motivo: "No tienes permiso para esta operación." },
        ],
      },
    });

    renderDialog();
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear plan" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
    const texto = (toast.warning as unknown as { mock: { calls: string[][] } }).mock.calls[0]![0]!;
    expect(texto).toContain("1 parte no se aplicó");
    expect(texto).toContain("el modo y los objetivos del bloque #2");
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith(`/athletes/${ATHLETE_WITH_EVENT}/temporada?plan=new-plan-id`));
  });

  it("si la action falla, muestra el error y NO navega", async () => {
    applyMock.mockResolvedValue({
      ok: false,
      error: "No tienes permiso sobre el atleta destino.",
    });

    renderDialog();
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Bruno Pérez" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear plan" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No tienes permiso sobre el atleta destino."),
    );
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("el botón de confirmar queda desactivado hasta elegir atleta (sin atleta no hay preview)", () => {
    renderDialog();
    openTrigger();
    expect(screen.getByRole("button", { name: "Crear plan" })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));
    expect(screen.getByRole("button", { name: "Crear plan" })).toHaveProperty("disabled", false);
  });
});
