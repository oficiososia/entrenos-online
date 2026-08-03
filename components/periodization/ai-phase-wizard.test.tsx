// @vitest-environment jsdom

/**
 * Tests for AiPhaseWizard (D4.3 Sprint 2.4).
 *
 * Covers step statuses derived from the proposal list:
 *  1. All steps available when no proposals exist
 *  2. Macro pending → macro shows "pending", meso/micro locked
 *  3. Macro accepted → meso unlocked (available), micro still locked
 *  4. Macro + meso accepted → micro unlocked (available)
 *  5. Generates micro proposal on button click
 *  6. Review sheet opens on "Revisar propuesta" click
 *  7. Phase lock error (macro_not_accepted) shows correct toast
 *  8. Con las 3 fases en "Generado" la tarjeta arranca PLEGADA en una línea
 *     compacta (toggle accesible); en cualquier otro estado no hay plegado
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock(
  "@/app/(app)/periodization/[id]/ai-proposal-actions",
  () => ({
    acceptAiProposal: vi.fn().mockResolvedValue(undefined),
    rejectAiProposal: vi.fn().mockResolvedValue(undefined),
  }),
);

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock Sheet (base-ui dialog) to a simple div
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
  return {
    Dialog: {
      Root,
      Trigger,
      Portal,
      Backdrop,
      Popup,
      Close,
      Title,
      Description,
    },
  };
});

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import {
  AiPhaseWizard,
  type AiPhaseWizardProps,
  parseWarningSeverity,
  hasCriticalWarning,
  deriveStepStatus,
} from "./ai-phase-wizard";
import type { AiPlanProposalSummary } from "@/lib/periodization/queries";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PERIODIZATION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ATHLETE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MESO_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MICRO_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const MACRO_PROPOSAL_PENDING: AiPlanProposalSummary = {
  id: "11111111-1111-4111-8111-111111111111",
  mode: "macro",
  coach_decision: "pending",
  quality_score: 78,
  score_breakdown: null,
  score_warnings: null,
  ai_rationale: "Buena estructura macro.",
  created_at: "2026-06-11T10:00:00Z",
  mesocycle_id: null,
  input_snapshot: { mode: "macro" },
};

const MACRO_PROPOSAL_ACCEPTED: AiPlanProposalSummary = {
  ...MACRO_PROPOSAL_PENDING,
  coach_decision: "accepted",
};

const MESO_PROPOSAL_PENDING: AiPlanProposalSummary = {
  id: "22222222-2222-4222-8222-222222222222",
  mode: "meso",
  coach_decision: "pending",
  quality_score: null,
  score_breakdown: null,
  score_warnings: null,
  ai_rationale: "Mesociclo con 4 microciclos.",
  created_at: "2026-06-11T10:05:00Z",
  mesocycle_id: MESO_ID,
  input_snapshot: { mode: "meso", mesocycle_id: MESO_ID },
};

const MESO_PROPOSAL_ACCEPTED: AiPlanProposalSummary = {
  ...MESO_PROPOSAL_PENDING,
  coach_decision: "accepted",
};

const MICRO_PROPOSAL_PENDING: AiPlanProposalSummary = {
  id: "33333333-3333-4333-8333-333333333333",
  mode: "micro",
  coach_decision: "pending",
  quality_score: 85,
  score_breakdown: null,
  score_warnings: null,
  ai_rationale: "3 sesiones polarizadas.",
  created_at: "2026-06-11T10:10:00Z",
  mesocycle_id: MESO_ID,
  input_snapshot: { mode: "micro", microcycle_id: MICRO_ID },
};

// El caso reportado: plan de 38 semanas creado por el copiloto, con sesiones
// reales, que se mostraba idéntico a un plan vacío. Con las 3 fases en
// "Generado", la tarjeta ahora arranca plegada.
const REAL_PLAN = {
  proposals: [] as AiPlanProposalSummary[],
  existingMesocycleCount: 9,
  existingMicrocycleCount: 38,
  existingAssignmentCount: 112,
};

function renderWizard(overrides: Partial<AiPhaseWizardProps> = {}) {
  return render(
    <AiPhaseWizard
      periodizationId={PERIODIZATION_ID}
      athleteId={ATHLETE_ID}
      mesocycleId={MESO_ID}
      microcycleId={MICRO_ID}
      proposals={[]}
      {...overrides}
    />,
  );
}

/** El control de plegado solo existe cuando las 3 fases están "Generado". */
function getToggle() {
  return screen.getByRole("button", { name: /Plan IA — fases/i });
}

/** Expande la tarjeta plegada (estado por defecto con todo generado). */
function expandWizard() {
  fireEvent.click(getToggle());
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AiPhaseWizard — empty periodization (mesocycleId/microcycleId null)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders all 3 steps when mesocycleId and microcycleId are null", () => {
    render(
      <AiPhaseWizard
        periodizationId={PERIODIZATION_ID}
        athleteId={ATHLETE_ID}
        mesocycleId={null}
        microcycleId={null}
        proposals={[]}
      />,
    );
    expect(screen.getByText("Macrociclo")).toBeDefined();
    expect(screen.getByText("Mesociclo")).toBeDefined();
    expect(screen.getByText("Microciclo")).toBeDefined();
  });

  it("with null mesocycleId and no proposals: macro available, meso/micro locked", () => {
    render(
      <AiPhaseWizard
        periodizationId={PERIODIZATION_ID}
        athleteId={ATHLETE_ID}
        mesocycleId={null}
        microcycleId={null}
        proposals={[]}
      />,
    );
    const genButtons = screen.getAllByRole("button", { name: /Generar/i });
    expect(genButtons.length).toBe(1);
    expect(screen.getAllByText("Bloqueado").length).toBe(2);
  });

  it("with null mesocycleId, calls fetch with macro mode when Generar is clicked", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        proposal_id: "99999999-9999-4999-8999-000000000000",
        quality_score: null,
        rationale: null,
      }),
    });

    render(
      <AiPhaseWizard
        periodizationId={PERIODIZATION_ID}
        athleteId={ATHLETE_ID}
        mesocycleId={null}
        microcycleId={null}
        proposals={[]}
      />,
    );

    const genBtn = screen.getByRole("button", { name: /Generar/i });
    fireEvent.click(genBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/ai/orchestrate",
        expect.objectContaining({ method: "POST" }),
      );
    });

    const call = mockFetch.mock.calls[0];
    const bodyParsed = JSON.parse((call as [string, RequestInit])[1].body as string);
    expect(bodyParsed.mode).toBe("macro");
    expect(bodyParsed.periodization_id).toBe(PERIODIZATION_ID);
  });
});

describe("AiPhaseWizard — step statuses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows all 3 step labels", () => {
    renderWizard();
    expect(screen.getByText("Macrociclo")).toBeDefined();
    expect(screen.getByText("Mesociclo")).toBeDefined();
    expect(screen.getByText("Microciclo")).toBeDefined();
  });

  it("with no proposals: macro is available, meso and micro are locked", () => {
    renderWizard({ proposals: [] });
    const genButtons = screen.getAllByRole("button", { name: /Generar/i });
    // Only the macro step should show a Generar button (meso/micro are locked)
    expect(genButtons.length).toBe(1);
    expect(screen.getAllByText("Bloqueado").length).toBe(2);
  });

  it("with macro pending: shows 'Revisión pendiente' badge on macro step", () => {
    renderWizard({ proposals: [MACRO_PROPOSAL_PENDING] });
    expect(screen.getByText("Revisión pendiente")).toBeDefined();
  });

  it("with macro pending: meso and micro remain locked", () => {
    renderWizard({ proposals: [MACRO_PROPOSAL_PENDING] });
    expect(screen.getAllByText("Bloqueado").length).toBe(2);
  });

  it("with macro accepted: meso becomes available, micro stays locked", () => {
    renderWizard({ proposals: [MACRO_PROPOSAL_ACCEPTED] });
    const genButtons = screen.getAllByRole("button", { name: /Generar/i });
    expect(genButtons.length).toBe(1);
    expect(screen.getAllByText("Bloqueado").length).toBe(1);
  });

  it("with macro + meso accepted: micro becomes available", () => {
    renderWizard({
      proposals: [MACRO_PROPOSAL_ACCEPTED, MESO_PROPOSAL_ACCEPTED],
    });
    const genButtons = screen.getAllByRole("button", { name: /Generar/i });
    expect(genButtons.length).toBe(1);
    expect(screen.queryAllByText("Bloqueado").length).toBe(0);
  });

  it("with micro pending: shows 'Revisar propuesta' button", () => {
    renderWizard({
      proposals: [
        MACRO_PROPOSAL_ACCEPTED,
        MESO_PROPOSAL_ACCEPTED,
        MICRO_PROPOSAL_PENDING,
      ],
    });
    expect(
      screen.getByRole("button", { name: /Revisar propuesta/i }),
    ).toBeDefined();
  });

  it("shows quality score for proposals that have one", () => {
    renderWizard({ proposals: [MACRO_PROPOSAL_PENDING] });
    expect(screen.getByText(/Calidad: 78\/100/)).toBeDefined();
  });
});

describe("AiPhaseWizard — generation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();
  });

  it("calls fetch('/api/ai/orchestrate') with mode=micro when Generar is clicked for micro", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        proposal_id: MICRO_PROPOSAL_PENDING.id,
        quality_score: 85,
        rationale: "3 sesiones.",
      }),
    });

    renderWizard({
      proposals: [MACRO_PROPOSAL_ACCEPTED, MESO_PROPOSAL_ACCEPTED],
    });

    const genBtn = screen.getByRole("button", { name: /Generar/i });
    fireEvent.click(genBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/ai/orchestrate",
        expect.objectContaining({
          method: "POST",
        }),
      );
    });

    const call = mockFetch.mock.calls[0];
    const bodyParsed = JSON.parse((call as [string, RequestInit])[1].body as string);
    expect(bodyParsed.mode).toBe("micro");
    expect(bodyParsed.microcycle_id).toBe(MICRO_ID);
  });

  it("shows error toast when API returns macro_not_accepted", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "macro_not_accepted" }),
    });

    renderWizard({ proposals: [] });
    const genBtn = screen.getByRole("button", { name: /Generar/i });
    fireEvent.click(genBtn);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining("macrociclo"),
      );
    });
  });

  it("adds optimistic proposal to state after successful generation", async () => {
    const newProposalId = "99999999-9999-4999-8999-999999999999";
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        proposal_id: newProposalId,
        quality_score: 72,
        rationale: "Plan generado.",
      }),
    });

    renderWizard({
      proposals: [MACRO_PROPOSAL_ACCEPTED, MESO_PROPOSAL_ACCEPTED],
    });

    const genBtn = screen.getByRole("button", { name: /Generar/i });
    fireEvent.click(genBtn);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Revisar propuesta/i })).not.toBeNull();
    });
  });
});

describe("AiPhaseWizard — review sheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens review sheet when 'Revisar propuesta' is clicked", async () => {
    renderWizard({
      proposals: [
        MACRO_PROPOSAL_ACCEPTED,
        MESO_PROPOSAL_ACCEPTED,
        MICRO_PROPOSAL_PENDING,
      ],
    });

    const reviewBtn = screen.getByRole("button", { name: /Revisar propuesta/i });
    fireEvent.click(reviewBtn);

    await waitFor(() => {
      expect(screen.getByTestId("sheet-root")).toBeDefined();
    });
  });
});

// ---------------------------------------------------------------------------
// Estructura REAL ya persistida (el wizard era ciego a los planes creados por
// el copiloto conversacional, que nunca escribe en `ai_plan_proposals`)
// ---------------------------------------------------------------------------

describe("deriveStepStatus — la verdad no está solo en ai_plan_proposals", () => {
  it("sin propuesta y sin estructura: 'available'", () => {
    expect(deriveStepStatus(undefined, false, false)).toBe("available");
  });

  it("sin propuesta pero CON estructura real: 'generated', no 'available'", () => {
    expect(deriveStepStatus(undefined, false, true)).toBe("generated");
  });

  it("bloqueado y sin estructura: 'locked'", () => {
    expect(deriveStepStatus(undefined, true, false)).toBe("locked");
  });

  it("bloqueado pero con estructura real: 'generated' (no mentimos diciendo 'Bloqueado')", () => {
    expect(deriveStepStatus(undefined, true, true)).toBe("generated");
  });

  it("una propuesta pendiente gana sobre la estructura existente", () => {
    expect(deriveStepStatus(MACRO_PROPOSAL_PENDING, false, true)).toBe("pending");
  });

  it("una propuesta aceptada gana sobre la estructura existente", () => {
    expect(deriveStepStatus(MACRO_PROPOSAL_ACCEPTED, false, true)).toBe("accepted");
  });

  it("una propuesta rechazada con estructura real cae en 'generated'", () => {
    const rejected: AiPlanProposalSummary = {
      ...MACRO_PROPOSAL_PENDING,
      coach_decision: "rejected",
    };
    expect(deriveStepStatus(rejected, false, true)).toBe("generated");
  });
});

describe("AiPhaseWizard — plan con estructura real y cero propuestas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Estos tests miran la tarjeta COMPLETA, así que expanden primero (con todo
  // generado el default es la línea plegada).

  it("no muestra 'Disponible' ni 'Bloqueado': los 3 pasos están 'Generado'", () => {
    renderWizard(REAL_PLAN);
    expandWizard();
    // 4 = badge de cada paso (3) + badge de la línea de cabecera plegable
    expect(screen.getAllByText("Generado").length).toBe(4);
    expect(screen.queryAllByText("Disponible").length).toBe(0);
    expect(screen.queryAllByText("Bloqueado").length).toBe(0);
  });

  it("la acción del macro es 'Regenerar', nunca 'Generar'", () => {
    renderWizard(REAL_PLAN);
    expandWizard();
    expect(screen.getByRole("button", { name: "Regenerar" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Generar" })).toBeNull();
  });

  it("dice qué hay que perder en cada nivel", () => {
    renderWizard(REAL_PLAN);
    expandWizard();
    expect(screen.getByText(/Ya hay 9 mesociclos/)).toBeDefined();
    expect(screen.getByText(/Ya hay 38 microciclos/)).toBeDefined();
    expect(screen.getByText(/Ya hay 112 sesiones asignadas/)).toBeDefined();
  });

  it("los pasos dependientes no ofrecen regenerar: solo hay 1 botón 'Regenerar'", () => {
    renderWizard(REAL_PLAN);
    expandWizard();
    expect(screen.getAllByRole("button", { name: "Regenerar" }).length).toBe(1);
  });

  it("un plan vacío sigue mostrando 'Disponible' + 'Generar' (sin regresión)", () => {
    renderWizard({
      proposals: [],
      existingMesocycleCount: 0,
      existingMicrocycleCount: 0,
      existingAssignmentCount: 0,
    });
    expect(screen.getByRole("button", { name: "Generar" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Regenerar" })).toBeNull();
    expect(screen.getByText("Disponible")).toBeDefined();
  });

  it("con una propuesta de macro pendiente manda la propuesta, no la estructura", () => {
    renderWizard({ ...REAL_PLAN, proposals: [MACRO_PROPOSAL_PENDING] });
    expect(screen.getByText("Revisión pendiente")).toBeDefined();
    expect(
      screen.getByRole("button", { name: /Revisar propuesta/i }),
    ).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Plegado por defecto cuando todo está generado (la tarjeta empujaba el
// calendario fuera de pantalla para ofrecer solo "Regenerar")
// ---------------------------------------------------------------------------

describe("AiPhaseWizard — plegado cuando las 3 fases están 'Generado'", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("arranca plegado: línea compacta con resumen y SIN pasos en el DOM", () => {
    renderWizard(REAL_PLAN);
    const toggle = getToggle();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    // Conteos resumidos en una sola línea
    expect(
      screen.getByText("9 mesociclos · 38 microciclos · 112 sesiones"),
    ).toBeDefined();
    // La tarjeta completa no está renderizada
    expect(screen.queryByText("Macrociclo")).toBeNull();
    expect(screen.queryByText("Mesociclo")).toBeNull();
    expect(screen.queryByText("Microciclo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerar" })).toBeNull();
  });

  it("expandir muestra la tarjeta completa y 'Regenerar' sigue accesible", () => {
    renderWizard(REAL_PLAN);
    expandWizard();
    expect(getToggle().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Macrociclo")).toBeDefined();
    expect(screen.getByText("Mesociclo")).toBeDefined();
    expect(screen.getByText("Microciclo")).toBeDefined();
    expect(screen.getByRole("button", { name: "Regenerar" })).toBeDefined();
    // El aviso de confirmación destructiva sigue intacto
    expect(screen.getByText(/se pedirá confirmación/)).toBeDefined();
  });

  it("el mismo control vuelve a plegar", () => {
    renderWizard(REAL_PLAN);
    const toggle = getToggle();
    fireEvent.click(toggle); // expandir
    expect(screen.getByText("Macrociclo")).toBeDefined();
    fireEvent.click(toggle); // plegar de nuevo
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Macrociclo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Regenerar" })).toBeNull();
  });

  it("aria-controls apunta a la región de pasos cuando está expandido", () => {
    renderWizard(REAL_PLAN);
    const toggle = getToggle();
    fireEvent.click(toggle);
    const regionId = toggle.getAttribute("aria-controls");
    expect(regionId).toBeTruthy();
    const region = document.getElementById(regionId!);
    expect(region).not.toBeNull();
    expect(region!.textContent).toContain("Macrociclo");
  });

  it("plan vacío: no hay control de plegado y la guía completa se muestra", () => {
    renderWizard({
      proposals: [],
      existingMesocycleCount: 0,
      existingMicrocycleCount: 0,
      existingAssignmentCount: 0,
    });
    expect(
      screen.queryByRole("button", { name: /Plan IA — fases/i }),
    ).toBeNull();
    expect(screen.getByText("Macrociclo")).toBeDefined();
    expect(screen.getByRole("button", { name: "Generar" })).toBeDefined();
  });

  it("plan parcial (solo mesociclos): tampoco se pliega — sigue la guía", () => {
    renderWizard({
      proposals: [],
      existingMesocycleCount: 9,
      existingMicrocycleCount: 0,
      existingAssignmentCount: 0,
    });
    expect(
      screen.queryByRole("button", { name: /Plan IA — fases/i }),
    ).toBeNull();
    expect(screen.getByText("Macrociclo")).toBeDefined();
  });

  it("con una propuesta pendiente por medio no se pliega aunque haya estructura", () => {
    renderWizard({ ...REAL_PLAN, proposals: [MACRO_PROPOSAL_PENDING] });
    expect(
      screen.queryByRole("button", { name: /Plan IA — fases/i }),
    ).toBeNull();
    expect(screen.getByText("Revisión pendiente")).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Refresh tras aceptar
// ---------------------------------------------------------------------------

describe("AiPhaseWizard — refresh tras aceptar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("llama a router.refresh() al aceptar una propuesta", async () => {
    renderWizard({
      proposals: [
        MACRO_PROPOSAL_ACCEPTED,
        MESO_PROPOSAL_ACCEPTED,
        MICRO_PROPOSAL_PENDING,
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: /Revisar propuesta/i }));
    await waitFor(() => {
      expect(screen.getByTestId("sheet-root")).toBeDefined();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Aceptar$/i }));

    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
// parseWarningSeverity + hasCriticalWarning
// ---------------------------------------------------------------------------

describe("parseWarningSeverity", () => {
  it("classifies overreaching risk as critical", () => {
    expect(parseWarningSeverity("Semana 3: ramp 10.2 TSS/día/sem, riesgo overreaching.")).toBe("critical");
  });

  it("classifies missing taper as critical", () => {
    expect(parseWarningSeverity("Sin fase de taper antes del evento A (se recomiendan ~2 sem de afinamiento).")).toBe("critical");
  });

  it("classifies insufficient taper as critical", () => {
    expect(parseWarningSeverity("Evento e1 (prioridad A): reducción real 5% vs esperada 50% — taper insuficiente o inexistente.")).toBe("critical");
  });

  it("classifies empty plan as critical", () => {
    expect(parseWarningSeverity("Plan vacío: no es posible evaluar la progresión de carga.")).toBe("critical");
  });

  it("classifies block outside catalog as critical", () => {
    expect(parseWarningSeverity("Asignación 2 (2026-06-01): block_id 999 fuera del catálogo.")).toBe("critical");
  });

  it("classifies missing deload as warning", () => {
    expect(parseWarningSeverity("Semana 4: deload faltante (TSS ratio 80% vs esperado ~50%).")).toBe("warning");
  });

  it("classifies missing peak as warning", () => {
    expect(parseWarningSeverity("Semana 3: pico esperado pero TSS ratio 70% (esperado ~100%).")).toBe("warning");
  });

  it("classifies out-of-order phase sequence as warning", () => {
    expect(parseWarningSeverity("Secuencia de fases fuera de orden (base tras una fase más avanzada).")).toBe("warning");
  });

  it("classifies zone deviation as info (below warning threshold)", () => {
    // Zone deviations <30% threshold → info
    expect(parseWarningSeverity("Zona Z2: 48% real vs 45% objetivo (desvío 3%).")).toBe("info");
  });

  it("classifies CTL=0 note as info", () => {
    expect(parseWarningSeverity("current_ctl=0: la progresión se calcula desde 0; puede subestimar el fitness real del atleta.")).toBe("info");
  });
});

describe("hasCriticalWarning", () => {
  it("returns true when at least one warning is critical", () => {
    const warnings = [
      "current_ctl=0: la progresión se calcula desde 0.",
      "Semana 2: ramp 11.0 TSS/día/sem, riesgo overreaching.",
    ];
    expect(hasCriticalWarning(warnings)).toBe(true);
  });

  it("returns false when no warning is critical", () => {
    const warnings = [
      "Zona Z2: 48% real vs 45% objetivo (desvío 3%).",
      "Loading pattern no determinable (null o custom); score neutral.",
    ];
    expect(hasCriticalWarning(warnings)).toBe(false);
  });

  it("returns false for empty array", () => {
    expect(hasCriticalWarning([])).toBe(false);
  });
});
