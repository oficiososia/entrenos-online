// @vitest-environment jsdom

/**
 * Tests for ClonePeriodizationDialog ("Clonar a otro atleta", F1
 * plantilla→asignar).
 *
 * El navegador de este entorno no composita frames (mismo hallazgo que
 * docs/specs/autoria-directa-entrenador/auditoria-plantillas-ui.md §1.1:
 * `screenshot`/`left_click` no cambian el estado real de la página), así que
 * la verificación EN VIVO del diálogo (listar atletas, confirmar) no fue
 * posible en este entorno concreto — este test cubre esa superficie
 * directamente contra el componente real, sin depender del pane.
 *
 * Mocks (mismo patrón que generate-meso-weeks-button.test.tsx):
 *  - next/navigation useRouter → pushMock
 *  - sonner toast → vi.fn()
 *  - @/app/(app)/periodization/clone-periodization-actions → cloneMock
 *  - @/components/ui/dialog → stub con contexto open/onOpenChange (evita el
 *    portal/floating-ui real de @base-ui/react/dialog en jsdom)
 *  - @/components/ui/select → stub: <SelectItem> se renderiza como un botón
 *    siempre visible (sin popup que abrir) que llama a onValueChange — ningún
 *    test de este repo ejercita el <Select> real de @base-ui/react en jsdom
 *    todavía, así que se sigue el mismo principio que el mock de Dialog
 *    (bypass del portal, preserva la semántica value/onValueChange).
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
    // `warning` es el toast de la copia INCOMPLETA: sin él en el doble, el
    // camino con partes perdidas peta con "toast.warning is not a function".
    warning: vi.fn(),
  },
}));

const { cloneMock } = vi.hoisted(() => ({ cloneMock: vi.fn() }));
vi.mock("@/app/(app)/periodization/clone-periodization-actions", () => ({
  clonePeriodizationToAthlete: (...args: unknown[]) => cloneMock(...args),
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
  // Sin popup real que abrir: las opciones están siempre "visibles" — mismo
  // principio de bypass que el mock de Dialog de arriba.
  function SelectContent({ children }: { children: React.ReactNode }) {
    return <div>{children}</div>;
  }
  function SelectItem({
    value,
    children,
  }: {
    value: string;
    children: React.ReactNode;
  }) {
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

import { ClonePeriodizationDialog } from "./clone-periodization-dialog";
import { toast } from "sonner";

const SOURCE_ATHLETE_ID = "11111111-1111-4111-8111-111111111111";
const DEST_ATHLETE_ID = "22222222-2222-4222-8222-222222222222";
const TEST_ATHLETE_ID = "33333333-3333-4333-8333-333333333333";
const SOURCE_PLAN_ID = "44444444-4444-4444-8444-444444444444";

const ATHLETES = [
  { id: SOURCE_ATHLETE_ID, first_name: "Miguel", last_name: "Benito" },
  { id: DEST_ATHLETE_ID, first_name: "Ana", last_name: "García" },
  { id: TEST_ATHLETE_ID, first_name: "Plantilla", last_name: "IM base" },
];

function openTrigger() {
  fireEvent.click(screen.getByRole("button", { name: /Clonar a otro atleta/i }));
}

describe("ClonePeriodizationDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the trigger DISABLED (never hidden) when there is no valid destination", () => {
    // Esconder la acción se lee como "no existe". Se muestra desactivada y el
    // title dice por qué — ver comentario en el componente.
    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={[ATHLETES[0]!]}
      />,
    );
    const trigger = screen.getByRole("button", { name: /Clonar a otro atleta/i }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("title")).toMatch(/Necesitas otro atleta/i);
  });

  it("explains the is_test cause when the only other athletes are hidden test athletes", () => {
    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={[ATHLETES[0]!, ATHLETES[2]!]}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    // El único "otro" atleta es de prueba → sin destinos visibles, pero la
    // causa es distinta a no-tener-atletas y el aviso debe distinguirla
    // (caso real de la cuenta del coach: 13 de 14 marcados is_test).
    const trigger = screen.getByRole("button", { name: /Clonar a otro atleta/i }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("title")).toMatch(/testAthletes=1/);
  });

  it("renders the trigger when at least one other athlete exists", () => {
    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    expect(screen.getByRole("button", { name: /Clonar a otro atleta/i })).toBeDefined();
  });

  it("lists destination athletes excluding the source athlete AND hidden test athletes", () => {
    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    openTrigger();

    expect(screen.getByRole("button", { name: "Ana García" })).toBeDefined();
    expect(screen.queryByText("Miguel Benito")).toBeNull();
    expect(screen.queryByText("Plantilla IM base")).toBeNull();
  });

  it("reveals test (plantilla) athletes when testAthleteIds is empty (?testAthletes=1 upstream)", () => {
    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[]}
      />,
    );
    openTrigger();
    expect(screen.getByRole("button", { name: "Plantilla IM base" })).toBeDefined();
  });

  it("the confirm button stays disabled until an athlete is chosen", () => {
    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    openTrigger();
    expect(screen.getByRole("button", { name: "Clonar" })).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));
    expect(screen.getByRole("button", { name: "Clonar" })).toHaveProperty("disabled", false);
  });

  it("on confirm, calls clonePeriodizationToAthlete with (sourceId, chosenAthleteId, date) and navigates to the new plan", async () => {
    cloneMock.mockResolvedValue({ ok: true, data: { id: "new-plan-id", partesNoCopiadas: [] } });

    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));

    const dateInput = screen.getByLabelText("Fecha de inicio") as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "2026-09-01" } });

    fireEvent.click(screen.getByRole("button", { name: "Clonar" }));

    await waitFor(() => expect(cloneMock).toHaveBeenCalledTimes(1));
    expect(cloneMock).toHaveBeenCalledWith(SOURCE_PLAN_ID, DEST_ATHLETE_ID, "2026-09-01");

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/periodization/new-plan-id"));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("Ana García"));
  });

  it("una copia con partes perdidas NO pinta verde: avisa, las nombra, y navega igual", async () => {
    // El plan existe (por eso se navega), pero el toast ya no puede decir
    // "Plan clonado." a secas — era la mentira exacta de esta pantalla.
    cloneMock.mockResolvedValue({
      ok: true,
      data: {
        id: "new-plan-id",
        partesNoCopiadas: [
          { parte: "las zonas que habías fijado a mano", motivo: "No tienes permiso para esta operación." },
          { parte: "el detalle de gimnasio (ejercicios, series y cargas)", motivo: "La base de datos ha rechazado el dato." },
        ],
      },
    });

    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));
    fireEvent.click(screen.getByRole("button", { name: "Clonar" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
    const texto = (toast.warning as unknown as { mock: { calls: string[][] } }).mock.calls[0]![0]!;
    expect(texto).toContain("2 partes no se copiaron");
    expect(texto).toContain("las zonas que habías fijado a mano");
    expect(texto).toContain("el detalle de gimnasio");
    expect(toast.success).not.toHaveBeenCalled();
    // El plan SÍ existe: se sigue entrando en él (ahí está el aviso persistido).
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/periodization/new-plan-id"));
  });

  it("shows an error toast and does NOT navigate when the action fails", async () => {
    cloneMock.mockResolvedValue({ ok: false, error: "No tienes permiso sobre el atleta destino." });

    render(
      <ClonePeriodizationDialog
        sourcePeriodizationId={SOURCE_PLAN_ID}
        sourcePeriodizationName="Ironman Vitoria 2027"
        sourceAthleteId={SOURCE_ATHLETE_ID}
        athletes={ATHLETES}
        testAthleteIds={[TEST_ATHLETE_ID]}
      />,
    );
    openTrigger();
    fireEvent.click(screen.getByRole("button", { name: "Ana García" }));
    fireEvent.click(screen.getByRole("button", { name: "Clonar" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No tienes permiso sobre el atleta destino."),
    );
    expect(pushMock).not.toHaveBeenCalled();
  });
});
