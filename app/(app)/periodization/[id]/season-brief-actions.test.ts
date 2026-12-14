/**
 * Tests de la server action `interpretSeasonBrief` (season-brief-actions.ts):
 * validación de entrada, resolución del contexto real (plan + bloques + evento
 * objetivo), llamada al LLM con los prompts correctos y saneo de la salida.
 *
 * Mocks: mismo patrón de supabase inyectable (vi.hoisted + createClient
 * mockeado) que proposals-actions.test.ts; la llamada REAL al LLM
 * (generateObject del AI SDK) siempre mockeada — aquí se testea la fontanería,
 * el mapeo puro vive en lib/ai/season-brief.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks (hoisted)
// ---------------------------------------------------------------------------

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
  requireUser: vi.fn(async () => ({ id: "coach-1" })),
}));

const supabaseRef = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supabaseRef.client),
}));

// Las lecturas de bloques se REUTILIZAN de mesocycle-mode-actions: aquí se
// mockean para no arrastrar su grafo (foto-fill-core, recompute…) al test.
const modePickerMocks = vi.hoisted(() => ({
  fetchMesocyclesForModePicker: vi.fn(),
  fetchBlockDisciplineIntents: vi.fn(),
}));

vi.mock("./mesocycle-mode-actions", () => ({
  fetchMesocyclesForModePicker: modePickerMocks.fetchMesocyclesForModePicker,
  fetchBlockDisciplineIntents: modePickerMocks.fetchBlockDisciplineIntents,
}));

const generateObjectMock = vi.hoisted(() => vi.fn());

vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: generateObjectMock,
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { interpretSeasonBrief } from "./season-brief-actions";
import type { SeasonBriefLlmOutput } from "@/lib/ai/season-brief";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PERIO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const MESO_1 = "11111111-1111-4111-8111-111111111111";
const MESO_2 = "22222222-2222-4222-8222-222222222222";

const BRIEF =
  "Primer mesociclo base de carrera y bici; en el siguiente elevar el umbral de ambos.";

const perioRow = {
  id: PERIO,
  name: "Ironman Vitoria 2027",
  start_date: "2026-08-10",
  end_date: "2026-12-20",
  athlete_id: "athlete-1",
  training_methodologies: { name: "Cejuela" },
};

const eventRows = [
  // Evento de OTRA temporada (más lejos de la fecha fin): NO debe elegirse.
  { name: "Olímpico de mayo", distance: "olympic", event_date: "2026-05-10", periodization_id: null },
  { name: "Ironman Vitoria", distance: "ironman", event_date: "2026-12-20", periodization_id: null },
];

const mesocycles = [
  {
    id: MESO_1,
    order_index: 0,
    start_date: "2026-08-10",
    end_date: "2026-09-06",
    phase_name: "Base",
    phase_color_hex: "#94A3B8",
    coach_block_mode: null,
    coach_block_objective: null,
    coach_limiter_discipline: null,
    coach_block_adjusted: false,
  },
  {
    id: MESO_2,
    order_index: 1,
    start_date: "2026-09-07",
    end_date: "2026-10-04",
    phase_name: "Específico",
    phase_color_hex: "#94A3B8",
    coach_block_mode: "calidad",
    coach_block_objective: null,
    coach_limiter_discipline: null,
    coach_block_adjusted: false,
  },
];

const llmOutput: SeasonBriefLlmOutput = {
  acts: 2,
  blocks: [
    {
      block_index: 1,
      mode: "base",
      limiter_discipline: null,
      objective_text: null,
      disciplines: [
        { code: "carrera", quality_emphasis: 0, quality_band: null },
        { code: "ciclismo", quality_emphasis: 0, quality_band: null },
      ],
    },
    {
      block_index: 2,
      mode: "calidad",
      limiter_discipline: null,
      objective_text: null,
      disciplines: [
        { code: "carrera", quality_emphasis: 0, quality_band: "mid" },
        { code: "ciclismo", quality_emphasis: 0, quality_band: "mid" },
      ],
    },
  ],
  concept_mapping: [],
  unmapped: [],
  mapping_note: null,
  summary: "Base de carrera y bici, luego umbral de ambos.",
};

/** Supabase fake mínimo: periodizations (maybeSingle) + athlete_goal_events.
 * OJO: `perio: null` es un valor VÁLIDO del test ("plan no encontrado"), así
 * que se distingue "no pasado" (default) de null con `in`, no con `??`. */
function makeFakeSupabase(opts: { perio?: unknown; events?: unknown } = {}) {
  const perio = "perio" in opts ? opts.perio : perioRow;
  const events = "events" in opts ? opts.events : eventRows;
  return {
    from(table: string) {
      if (table === "periodizations") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: perio, error: null }),
            }),
          }),
        };
      }
      if (table === "athlete_goal_events") {
        return {
          select: () => ({
            eq: async () => ({ data: events, error: null }),
          }),
        };
      }
      throw new Error(`tabla inesperada en el test: ${table}`);
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  supabaseRef.client = makeFakeSupabase();
  modePickerMocks.fetchMesocyclesForModePicker.mockResolvedValue(mesocycles);
  modePickerMocks.fetchBlockDisciplineIntents.mockResolvedValue({});
  generateObjectMock.mockResolvedValue({ object: llmOutput });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("interpretSeasonBrief — validación de entrada", () => {
  it("rechaza un id que no es UUID sin llamar al LLM", async () => {
    const res = await interpretSeasonBrief({ periodizationId: "nope", brief: BRIEF });
    expect(res.ok).toBe(false);
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("rechaza un relato demasiado corto sin llamar al LLM", async () => {
    const res = await interpretSeasonBrief({ periodizationId: PERIO, brief: "hola" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("demasiado corto");
    expect(generateObjectMock).not.toHaveBeenCalled();
  });
});

describe("interpretSeasonBrief — contexto real del plan", () => {
  it("plan inexistente → error legible", async () => {
    supabaseRef.client = makeFakeSupabase({ perio: null });
    const res = await interpretSeasonBrief({ periodizationId: PERIO, brief: BRIEF });
    expect(res).toEqual({ ok: false, error: "Periodización no encontrada." });
  });

  it("plan sin mesociclos → error legible (no hay bloques sobre los que proponer)", async () => {
    modePickerMocks.fetchMesocyclesForModePicker.mockResolvedValue([]);
    const res = await interpretSeasonBrief({ periodizationId: PERIO, brief: BRIEF });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("no tiene mesociclos");
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("inyecta en el prompt los bloques reales, la metodología y el evento OBJETIVO (el más cercano al fin del plan, no evs[0])", async () => {
    await interpretSeasonBrief({ periodizationId: PERIO, brief: BRIEF });
    expect(generateObjectMock).toHaveBeenCalledTimes(1);
    const call = generateObjectMock.mock.calls[0][0] as {
      system: string;
      prompt: string;
      schemaName: string;
    };
    expect(call.schemaName).toBe("SeasonBriefInterpretation");
    expect(call.prompt).toContain("BLOQUES EXISTENTES (2)");
    expect(call.prompt).toContain('Fase "Base"');
    expect(call.prompt).toContain("modo actual: calidad");
    expect(call.prompt).toContain("Cejuela");
    // selectPlanTargetEvent elige el Ironman (pegado a end_date), no el olímpico.
    expect(call.prompt).toContain("Ironman Vitoria");
    expect(call.prompt).toContain("ironman");
    expect(call.prompt).not.toContain("Olímpico de mayo");
    expect(call.prompt).toContain(BRIEF);
    expect(call.system).toContain("block_index exacto (1..2)");
  });
});

describe("interpretSeasonBrief — salida", () => {
  it("devuelve la propuesta SANEADA mapeada sobre los bloques existentes", async () => {
    const res = await interpretSeasonBrief({ periodizationId: PERIO, brief: BRIEF });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.proposal.blocks).toHaveLength(2);
    expect(res.proposal.blocks[0].mesocycleId).toBe(MESO_1);
    expect(res.proposal.blocks[0].mode.proposed).toBe("base");
    // El bloque 2 ya estaba en "calidad": el modo no cambia, las disciplinas sí.
    expect(res.proposal.blocks[1].mode.changed).toBe(false);
    expect(res.proposal.blocks[1].disciplines.changed).toBe(true);
    expect(res.proposal.summary).toContain("umbral");
  });

  it("si el LLM falla, devuelve error legible (sin lanzar al cliente)", async () => {
    generateObjectMock.mockRejectedValue(new Error("boom"));
    const res = await interpretSeasonBrief({ periodizationId: PERIO, brief: BRIEF });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("No hemos podido interpretar");
  });
});
