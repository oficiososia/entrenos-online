/**
 * `/athletes/[id]/temporada/reserva?plan=<id>` — las funciones EN RESERVA de
 * un plan: solo las encendidas, cada una en su sección y leyendo solo lo suyo;
 * sin ninguna encendida vuelve a la temporada; el plan tiene que ser de ese
 * atleta.
 *
 * Server Component async: se llama y se busca en el árbol devuelto (mismo
 * patrón que la página de la temporada).
 */
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const PLAN = "deea0d1f-7942-480f-a626-a2452b8d1fe2";
const ATLETA = "f9c80290-70b2-4c30-8bfd-158a38746fd5";
const OTRO = "a0000000-0000-4000-8000-00000000000b";

const reserva = vi.fn();
const plan = vi.fn();
const lecturas = {
  fetchPeriodizationById: vi.fn(async () => ({ id: PLAN, methodology_id: null, athlete: { levels: {} }, mesocycles: [] })),
  fetchMesocyclesForModePicker: vi.fn(async () => []),
  fetchBlockDisciplineIntents: vi.fn(async () => ({})),
  fetchPeriodizationInverse: vi.fn(async () => false),
  fetchDayPreferences: vi.fn(async () => []),
  getMicrocycleSuggestions: vi.fn(async () => []),
  fetchCoachAthletes: vi.fn(async () => ({ rows: [], readError: false })),
  cargarContextoDeSemana: vi.fn(async () => ({ warmupOptions: [], cooldownOptions: [], escalerasRes: { escaleras: new Map() } })),
};

class Redireccion extends Error {
  constructor(public destino: string) {
    super(`redirect ${destino}`);
  }
}
class NoEncontrado extends Error {}

vi.mock("next/navigation", () => ({
  redirect: (d: string) => {
    throw new Redireccion(d);
  },
  notFound: () => {
    throw new NoEncontrado();
  },
}));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "u1" })),
  requireCoachPage: vi.fn(async () => ({ id: "u1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "u1" })),
  requireUser: vi.fn(async () => ({ id: "u1" })) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => plan() }) }) }),
  })),
}));
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ leerFuncionesEnReserva: () => reserva() }));
vi.mock("@/lib/periodization/queries", () => ({
  fetchPeriodizationById: (...a: unknown[]) => lecturas.fetchPeriodizationById(...(a as [])),
  fetchCoachAthletes: () => lecturas.fetchCoachAthletes(),
  fetchTrainingPhases: vi.fn(async () => []),
}));
vi.mock("@/lib/periodization/contexto-de-semana-queries", () => ({
  cargarContextoDeSemana: (...a: unknown[]) => lecturas.cargarContextoDeSemana(...(a as [])),
}));
vi.mock("@/lib/periodization/goal-events-queries", () => ({ fetchCoachAGoalEvents: vi.fn(async () => ({ events: [] })) }));
vi.mock("@/lib/athletes/roster-queries", () => ({ fetchTestAthleteIds: vi.fn(async () => new Set()) }));
vi.mock("@/lib/methodologies/queries", () => ({ fetchMethodologies: vi.fn(async () => []) }));
vi.mock("@/lib/coaching/analysis-queries", () => ({
  getMicrocycleSuggestions: (...a: unknown[]) => lecturas.getMicrocycleSuggestions(...(a as [])),
}));
vi.mock("@/app/(app)/periodization/[id]/mesocycle-mode-actions", () => ({
  fetchMesocyclesForModePicker: (...a: unknown[]) => lecturas.fetchMesocyclesForModePicker(...(a as [])),
  fetchBlockDisciplineIntents: (...a: unknown[]) => lecturas.fetchBlockDisciplineIntents(...(a as [])),
}));
vi.mock("@/app/(app)/periodization/[id]/foto-actions", () => ({
  fetchPeriodizationInverse: (...a: unknown[]) => lecturas.fetchPeriodizationInverse(...(a as [])),
}));
vi.mock("@/app/(app)/periodization/[id]/day-preferences-actions", () => ({
  fetchDayPreferences: (...a: unknown[]) => lecturas.fetchDayPreferences(...(a as [])),
}));
vi.mock("@/app/(app)/periodization/template-actions", () => ({
  listMyPlanTemplates: vi.fn(async () => []),
  planTemplatesFeatureAvailable: vi.fn(async () => true),
}));
// Los componentes, como marcas que se buscan en el árbol.
vi.mock("@/components/layout/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/periodization/block-objective-editor", () => ({ BlockObjectiveEditor: () => null }));
vi.mock("@/components/periodization/weekly-pattern-grid", () => ({ WeeklyPatternGrid: () => null }));
vi.mock("@/components/periodization/compose-mesocycle-trigger", () => ({ ComposeMesocycleTrigger: () => null }));
vi.mock("@/components/periodization/period-objective-pending", () => ({ PeriodObjectivePending: () => null }));
vi.mock("@/components/periodization/coach-dials-panel", () => ({ CoachDialsPanel: () => null }));
vi.mock("@/components/periodization/season-brief-card", () => ({ SeasonBriefCard: () => null }));
vi.mock("@/components/periodization/validation-queue-panel", () => ({ ValidationQueuePanel: () => null }));
vi.mock("@/components/periodization/foto-fill-toolbar", () => ({ FotoFillToolbar: () => null }));
vi.mock("@/components/periodization/generate-meso-weeks-button", () => ({ GenerateMesoWeeksButton: () => null }));
vi.mock("@/components/periodization/coaching-suggestions", () => ({ CoachingSuggestionsPanel: () => null }));
vi.mock("@/components/periodization/clone-periodization-dialog", () => ({ ClonePeriodizationDialog: () => null }));
vi.mock("@/components/periodization/plan-template-save-dialog", () => ({ PlanTemplateSaveDialog: () => null }));
vi.mock("@/components/periodization/plan-template-section", () => ({ PlanTemplateSection: () => null }));

import ReservaDelPlanPage from "./page";
import { BlockObjectiveEditor } from "@/components/periodization/block-objective-editor";
import { CoachDialsPanel } from "@/components/periodization/coach-dials-panel";
import { ClonePeriodizationDialog } from "@/components/periodization/clone-periodization-dialog";
import { FotoFillToolbar } from "@/components/periodization/foto-fill-toolbar";
import { ValidationQueuePanel } from "@/components/periodization/validation-queue-panel";

/** Todos los elementos del árbol (también dentro de componentes de función locales). */
function aplanar(nodo: React.ReactNode): React.ReactElement[] {
  if (Array.isArray(nodo)) return nodo.flatMap(aplanar);
  if (!React.isValidElement(nodo)) return [];
  const props = nodo.props as { children?: React.ReactNode };
  const hijos = typeof nodo.type === "function" && (nodo.type as { name?: string }).name === "Seccion"
    ? aplanar((nodo.type as (p: unknown) => React.ReactNode)(nodo.props))
    : aplanar(props.children);
  return [nodo, ...hijos];
}
const de = (arbol: React.ReactNode, tipo: unknown) => aplanar(arbol).filter((e) => e.type === tipo);
const secciones = (arbol: React.ReactNode) =>
  aplanar(arbol)
    .filter((e) => e.type === "section")
    .map((e) => (e.props as { id: string }).id);

function render(planId = PLAN, atleta = ATLETA) {
  return ReservaDelPlanPage({ params: Promise.resolve({ id: atleta }), searchParams: Promise.resolve({ plan: planId }) });
}

beforeEach(() => {
  reserva.mockReset();
  plan.mockReset();
  for (const f of Object.values(lecturas)) f.mockClear();
  plan.mockResolvedValue({ data: { id: PLAN, name: "Ironman", athlete_id: ATLETA, methodology_id: null }, error: null });
});

describe("la página de reserva de un plan", () => {
  it("sin ninguna encendida vuelve a la temporada del plan", async () => {
    reserva.mockResolvedValue({ estado: "ok", visibles: [] });
    await expect(render()).rejects.toMatchObject({ destino: `/athletes/${ATLETA}/temporada?plan=${PLAN}` });
  });

  it("solo pinta las encendidas, cada una con su ancla, y lee solo lo suyo", async () => {
    reserva.mockResolvedValue({ estado: "ok", visibles: ["individualizacion", "motor_foto"] });
    const arbol = await render();
    expect(secciones(arbol)).toEqual(["individualizacion", "motor_foto"]);
    expect(de(arbol, CoachDialsPanel)).toHaveLength(1);
    expect(de(arbol, FotoFillToolbar)).toHaveLength(1);
    expect(de(arbol, BlockObjectiveEditor)).toHaveLength(0);
    expect(de(arbol, ClonePeriodizationDialog)).toHaveLength(0);
    expect(lecturas.fetchPeriodizationById).not.toHaveBeenCalled();
    expect(lecturas.fetchMesocyclesForModePicker).not.toHaveBeenCalled();
    expect(lecturas.fetchCoachAthletes).not.toHaveBeenCalled();
  });

  it("objetivos de los bloques: el editor lleva a la Foto del plan en la temporada del atleta", async () => {
    reserva.mockResolvedValue({ estado: "ok", visibles: ["objetivos_bloques"] });
    const arbol = await render();
    const [editor] = de(arbol, BlockObjectiveEditor);
    expect((editor!.props as { rutaDeLaFoto: string }).rutaDeLaFoto).toBe(`/athletes/${ATLETA}/temporada?vista=foto&plan=${PLAN}`);
    expect(lecturas.fetchMesocyclesForModePicker).toHaveBeenCalledWith(PLAN);
  });

  it("«Por validar» lee el plan entero y su contexto de semana", async () => {
    reserva.mockResolvedValue({ estado: "ok", visibles: ["por_validar", "clonar_plan"] });
    const arbol = await render();
    expect(secciones(arbol)).toEqual(["por_validar", "clonar_plan"]);
    expect(de(arbol, ValidationQueuePanel)).toHaveLength(1);
    expect(lecturas.fetchPeriodizationById).toHaveBeenCalledWith(PLAN);
    expect(lecturas.cargarContextoDeSemana).toHaveBeenCalledTimes(1);
  });

  it("un plan que no es de ese atleta no existe aquí", async () => {
    reserva.mockResolvedValue({ estado: "ok", visibles: ["clonar_plan"] });
    plan.mockResolvedValue({ data: { id: PLAN, name: "Ironman", athlete_id: OTRO, methodology_id: null }, error: null });
    await expect(render()).rejects.toBeInstanceOf(NoEncontrado);
  });
});
