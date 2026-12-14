/**
 * Tests para POST /api/ai/regenerate-block-structure
 *
 * Mocks:
 *   - requireUser (default: usuario OK; un test fuerza unauthenticated)
 *   - createClient (fluent fake supabase, parametrizable por test)
 *   - findSimilarBlocks (devuelve lo que el test dicte)
 *   - generateObject de `ai`
 *
 * Cubre 12 tests del handler + 6 tests del schema.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — declarados ANTES de importar el módulo bajo test
// ---------------------------------------------------------------------------

const requireUserMock = vi.fn(async () => ({ id: "user-123" }));
// La puerta de la ruta (`coachDeLaRuta`): por defecto deja pasar al usuario de
// `requireUserMock` (y lanza si éste lanza, como el redirect a /login).
const coachDeLaRutaMock = vi.fn(
  async (): Promise<{ user: { id: string } | null; respuesta: Response | null }> => ({
    user: await requireUserMock(),
    respuesta: null,
  }),
);
vi.mock("@/lib/auth", () => ({
  requireCoach: () => requireUserMock(),
  requireCoachPage: () => requireUserMock(),
  getCurrentCoach: () => requireUserMock(),
  requireUser: () => requireUserMock(),
  coachDeLaRuta: () => coachDeLaRutaMock(),
}));

let supabaseFixture: SupabaseFixture = emptyFixture();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(supabaseFixture)),
}));

const findSimilarBlocksMock = vi.fn();
vi.mock("@/lib/library/find-similar-blocks", () => ({
  findSimilarBlocks: (...args: unknown[]) => findSimilarBlocksMock(...args),
}));

const generateObjectMock = vi.fn();
vi.mock("ai", async (importOriginal) => ({
  // El resto del AI SDK real: `model-config` envuelve los modelos de Claude con `wrapLanguageModel`.
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}));

// model-config: stub modelFor para evitar inicializar @ai-sdk/openai
// Mock PARCIAL: `modelFor` se stubea, pero el resto del módulo tiene que
// seguir vivo — `recordAiUsage` → `pricing.ts` deriva `MODEL_KEY_FOR_TASK` de
// aquí, y un mock total lo dejaba `undefined` al importar la ruta.
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: vi.fn(() => ({})),
}));

// ---------------------------------------------------------------------------
// Import bajo test — DESPUÉS de los vi.mock
// ---------------------------------------------------------------------------

import { POST, __testing } from "./route";

// ---------------------------------------------------------------------------
// Fixtures + fake supabase
// ---------------------------------------------------------------------------

interface BlockRow {
  id: number;
  discipline_id: number;
  zone_id: number | null;
  level_id: number | null;
  objective_id: number | null;
  notes: string | null;
  structure: unknown;
}

interface SupabaseFixture {
  block: BlockRow | null;
  blockError: { message: string } | null;
  discipline: { code: string; name: string } | null;
  zone: { code: string; name: string } | null;
  objective: { code: string; name: string } | null;
  level: { n: number } | null;
  tagAssignments: Array<{
    block_id: number;
    workout_tags: { code: string } | null;
  }>;
  tagError: { message: string } | null;
}

function emptyFixture(): SupabaseFixture {
  return {
    block: null,
    blockError: null,
    discipline: null,
    zone: null,
    objective: null,
    level: null,
    tagAssignments: [],
    tagError: null,
  };
}

function makeSupabase(fx: SupabaseFixture) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];

    const exec = () => {
      if (table === "workout_blocks") {
        if (fx.blockError) {
          return Promise.resolve({ data: null, error: fx.blockError });
        }
        const idFilter = filters.find((f) => f.col === "id");
        const match =
          fx.block && (!idFilter || fx.block.id === idFilter.val)
            ? fx.block
            : null;
        return Promise.resolve({
          data: match,
          error: match ? null : { message: "PGRST116" },
        });
      }
      if (table === "disciplines") {
        return Promise.resolve({ data: fx.discipline, error: null });
      }
      if (table === "zones") {
        return Promise.resolve({ data: fx.zone, error: null });
      }
      if (table === "objectives") {
        return Promise.resolve({ data: fx.objective, error: null });
      }
      if (table === "athlete_levels") {
        return Promise.resolve({ data: fx.level, error: null });
      }
      if (table === "workout_tag_assignments") {
        if (fx.tagError) {
          return Promise.resolve({ data: null, error: fx.tagError });
        }
        const blockIdFilter = filters.find((f) => f.col === "block_id");
        const rows = blockIdFilter
          ? fx.tagAssignments.filter((r) => r.block_id === blockIdFilter.val)
          : fx.tagAssignments;
        return Promise.resolve({ data: rows, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    };

    const api = {
      select(_cols: string) {
        void _cols;
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return api;
      },
      single() {
        return exec();
      },
      maybeSingle() {
        return exec();
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected);
      },
    };
    return api;
  }
  return {
    from(table: string) {
      return builder(table);
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRequest(body: unknown, opts?: { invalidJson?: boolean }): Request {
  if (opts?.invalidJson) {
    return new Request("http://localhost/api/ai/regenerate-block-structure", {
      method: "POST",
      body: "{not valid json",
    });
  }
  return new Request("http://localhost/api/ai/regenerate-block-structure", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

function makeValidStructure() {
  return {
    version: 1 as const,
    steps: [
      {
        type: "interval" as const,
        target: { zone: "Z1" as const },
        duration_s: 600,
      },
      {
        type: "repeat" as const,
        reps: 8,
        children: [
          {
            type: "interval" as const,
            target: { zone: "Z5" as const },
            distance_m: 400,
          },
          {
            type: "interval" as const,
            target: { zone: "Z1" as const },
            duration_s: 60,
          },
        ],
      },
      {
        type: "interval" as const,
        target: { zone: "Z1" as const },
        duration_s: 300,
      },
    ],
  };
}

function makeValidStructureTimeBased() {
  return {
    version: 1 as const,
    steps: [
      {
        type: "interval" as const,
        target: { zone: "Z1" as const },
        duration_s: 600,
      },
      {
        type: "repeat" as const,
        reps: 6,
        children: [
          {
            type: "interval" as const,
            target: { zone: "Z6" as const },
            duration_s: 300,
          },
          {
            type: "interval" as const,
            target: { zone: "Z1" as const },
            duration_s: 120,
          },
        ],
      },
      {
        type: "interval" as const,
        target: { zone: "Z1" as const },
        duration_s: 300,
      },
    ],
  };
}

// Block "natación Z5 N5" — vacío (structure=null) — happy path principal.
const VALID_BLOCK_SWIM: BlockRow = {
  id: 42,
  discipline_id: 10,
  zone_id: 5,
  level_id: 50,
  objective_id: 70,
  notes: "Series VO2max",
  structure: null,
};

// ---------------------------------------------------------------------------
// beforeEach: reset
// ---------------------------------------------------------------------------

beforeEach(() => {
  supabaseFixture = emptyFixture();
  findSimilarBlocksMock.mockReset();
  generateObjectMock.mockReset();
  requireUserMock.mockReset();
  requireUserMock.mockResolvedValue({ id: "user-123" });
});

// ---------------------------------------------------------------------------
// Handler tests (12)
// ---------------------------------------------------------------------------

describe("POST /api/ai/regenerate-block-structure — handler", () => {
  it("returns 401-equivalent when auth fails (la puerta lanza: sin sesión)", async () => {
    requireUserMock.mockRejectedValueOnce(
      Object.assign(new Error("unauthenticated"), { name: "UnauthorizedError" }),
    );
    await expect(POST(makeRequest({ block_id: 1 }))).rejects.toThrow();
  });

  it("returns 403 when the account is not a coach (atleta) and does nothing else", async () => {
    coachDeLaRutaMock.mockResolvedValueOnce({
      user: null,
      respuesta: Response.json({ error: "Solo para entrenadores." }, { status: 403 }),
    });
    const res = await POST(makeRequest({ block_id: 1 }));
    expect(res.status).toBe(403);
  });

  it("returns 400 when block_id is missing", async () => {
    const res = await POST(makeRequest({}));
    expect(res.status).toBe(400);
  });

  it("returns 400 when block_id is not numeric", async () => {
    const res = await POST(makeRequest({ block_id: "abc" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when body is not valid JSON", async () => {
    const res = await POST(makeRequest(null, { invalidJson: true }));
    expect(res.status).toBe(400);
  });

  it("returns 404 when block does not exist", async () => {
    supabaseFixture.block = null;
    const res = await POST(makeRequest({ block_id: 999 }));
    expect(res.status).toBe(404);
  });

  it("returns 422 when block ALREADY has structure (not empty)", async () => {
    supabaseFixture.block = {
      ...VALID_BLOCK_SWIM,
      structure: { version: 1, steps: [] }, // not null
    };
    supabaseFixture.discipline = { code: "natacion", name: "Natación" };
    supabaseFixture.zone = { code: "Z5", name: "VO2max" };

    const res = await POST(makeRequest({ block_id: 42 }));
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(text.toLowerCase()).toContain("ya tiene structure");
  });

  it("happy path con 3 similar blocks → 200, examples_used=3, primary_metric=distance_m (natación)", async () => {
    supabaseFixture.block = VALID_BLOCK_SWIM;
    supabaseFixture.discipline = { code: "natacion", name: "Natación" };
    supabaseFixture.zone = { code: "Z5", name: "VO2max" };
    supabaseFixture.objective = { code: "vo2max", name: "VO2max" };
    supabaseFixture.level = { n: 5 };
    supabaseFixture.tagAssignments = [];

    findSimilarBlocksMock.mockResolvedValueOnce([
      {
        id: 1,
        name: "ref-a",
        discipline_code: "natacion",
        zone_code: "Z5",
        structure: { version: 1, steps: [] },
        progression_rules: {},
        shared_tag_count: 0,
      },
      {
        id: 2,
        name: "ref-b",
        discipline_code: "natacion",
        zone_code: "Z5",
        structure: { version: 1, steps: [] },
        progression_rules: {},
        shared_tag_count: 0,
      },
      {
        id: 3,
        name: "ref-c",
        discipline_code: "natacion",
        zone_code: "Z5",
        structure: { version: 1, steps: [] },
        progression_rules: {},
        shared_tag_count: 0,
      },
    ]);

    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed_structure: makeValidStructure(),
        rationale: "Estructura VO2max natación distance_m.",
        primary_metric: "distance_m",
      },
    });

    const res = await POST(makeRequest({ block_id: 42 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      proposed_structure: unknown;
      rationale: string;
      examples_used: number;
      primary_metric: string;
    };
    expect(json.examples_used).toBe(3);
    expect(json.primary_metric).toBe("distance_m");
    expect(json.proposed_structure).toEqual(makeValidStructure());
    expect(json.rationale).toMatch(/VO2max/i);
  });

  it("happy path con 0 similar blocks → 200, examples_used=0, prompt menciona 'sin ejemplos'", async () => {
    supabaseFixture.block = VALID_BLOCK_SWIM;
    supabaseFixture.discipline = { code: "natacion", name: "Natación" };
    supabaseFixture.zone = { code: "Z5", name: "VO2max" };
    supabaseFixture.objective = { code: "vo2max", name: "VO2max" };
    supabaseFixture.level = { n: 5 };

    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed_structure: makeValidStructure(),
        rationale: "Sin ejemplos previos; uso heurística estándar.",
        primary_metric: "distance_m",
      },
    });

    const res = await POST(makeRequest({ block_id: 42 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { examples_used: number };
    expect(json.examples_used).toBe(0);

    const aiCall = generateObjectMock.mock.calls[0]?.[0] as { prompt: string };
    expect(aiCall.prompt).toMatch(/Sin ejemplos previos|sin ejemplos/i);
  });

  it("ciclismo → primary_metric=duration_s", async () => {
    supabaseFixture.block = {
      ...VALID_BLOCK_SWIM,
      id: 100,
      discipline_id: 20,
      zone_id: 6,
    };
    supabaseFixture.discipline = { code: "ciclismo", name: "Ciclismo" };
    supabaseFixture.zone = { code: "Z6", name: "Anaerobic" };
    supabaseFixture.objective = { code: "anaerobic", name: "Anaerobic" };
    supabaseFixture.level = { n: 6 };

    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed_structure: makeValidStructureTimeBased(),
        rationale: "Ciclismo: duración por tiempo.",
        primary_metric: "duration_s",
      },
    });

    const res = await POST(makeRequest({ block_id: 100 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { primary_metric: string };
    expect(json.primary_metric).toBe("duration_s");
  });

  it("carrera Z3+ → primary_metric=distance_m", async () => {
    supabaseFixture.block = {
      ...VALID_BLOCK_SWIM,
      id: 200,
      discipline_id: 30,
      zone_id: 4,
    };
    supabaseFixture.discipline = { code: "carrera", name: "Carrera" };
    supabaseFixture.zone = { code: "Z4", name: "Threshold" };
    supabaseFixture.objective = { code: "threshold", name: "Threshold" };
    supabaseFixture.level = { n: 7 };

    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed_structure: makeValidStructure(),
        rationale: "Carrera Z4: distancia.",
        primary_metric: "distance_m",
      },
    });

    const res = await POST(makeRequest({ block_id: 200 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { primary_metric: string };
    expect(json.primary_metric).toBe("distance_m");
  });

  it("carrera Z1 → primary_metric=duration_s", async () => {
    supabaseFixture.block = {
      ...VALID_BLOCK_SWIM,
      id: 201,
      discipline_id: 30,
      zone_id: 1,
    };
    supabaseFixture.discipline = { code: "carrera", name: "Carrera" };
    supabaseFixture.zone = { code: "Z1", name: "Recovery" };
    supabaseFixture.objective = { code: "rodaje", name: "Rodaje" };
    supabaseFixture.level = { n: 5 };

    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed_structure: makeValidStructureTimeBased(),
        rationale: "Rodaje Z1: tiempo.",
        primary_metric: "duration_s",
      },
    });

    const res = await POST(makeRequest({ block_id: 201 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as { primary_metric: string };
    expect(json.primary_metric).toBe("duration_s");
  });

  it("gimnasio → 422 (no aplica regenerar gym aquí)", async () => {
    supabaseFixture.block = {
      ...VALID_BLOCK_SWIM,
      id: 300,
      discipline_id: 40,
      zone_id: null,
    };
    supabaseFixture.discipline = { code: "gimnasio", name: "Gimnasio" };
    supabaseFixture.zone = null;
    supabaseFixture.objective = { code: "fuerza", name: "Fuerza" };
    supabaseFixture.level = { n: 5 };

    const res = await POST(makeRequest({ block_id: 300 }));
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(text.toLowerCase()).toContain("gimnasio");

    // findSimilarBlocks NO debió llamarse — corto-circuito antes de RAG.
    expect(findSimilarBlocksMock).not.toHaveBeenCalled();
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("returns 504 on AbortError", async () => {
    supabaseFixture.block = VALID_BLOCK_SWIM;
    supabaseFixture.discipline = { code: "natacion", name: "Natación" };
    supabaseFixture.zone = { code: "Z5", name: "VO2max" };
    supabaseFixture.objective = { code: "vo2max", name: "VO2max" };
    supabaseFixture.level = { n: 5 };
    findSimilarBlocksMock.mockResolvedValueOnce([]);
    const abortErr = Object.assign(new Error("aborted"), { name: "AbortError" });
    generateObjectMock.mockRejectedValueOnce(abortErr);

    const res = await POST(makeRequest({ block_id: 42 }));
    expect(res.status).toBe(504);
  });

  it("returns 502 on generic LLM error", async () => {
    supabaseFixture.block = VALID_BLOCK_SWIM;
    supabaseFixture.discipline = { code: "natacion", name: "Natación" };
    supabaseFixture.zone = { code: "Z5", name: "VO2max" };
    supabaseFixture.objective = { code: "vo2max", name: "VO2max" };
    supabaseFixture.level = { n: 5 };
    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockRejectedValueOnce(new Error("kaboom"));

    const res = await POST(makeRequest({ block_id: 42 }));
    expect(res.status).toBe(502);
  });

  it("returns 422 when IA returns wrong primary_metric (natacion → duration_s)", async () => {
    supabaseFixture.block = VALID_BLOCK_SWIM;
    supabaseFixture.discipline = { code: "natacion", name: "Natación" };
    supabaseFixture.zone = { code: "Z5", name: "VO2max" };
    supabaseFixture.objective = { code: "vo2max", name: "VO2max" };
    supabaseFixture.level = { n: 5 };
    findSimilarBlocksMock.mockResolvedValueOnce([]);

    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed_structure: makeValidStructureTimeBased(),
        rationale: "Wrong metric.",
        primary_metric: "duration_s", // ← incorrecto para natación
      },
    });

    const res = await POST(makeRequest({ block_id: 42 }));
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(text.toLowerCase()).toContain("primary_metric");
  });
});

// ---------------------------------------------------------------------------
// Schema tests (6)
// ---------------------------------------------------------------------------

describe("OutputSchema (ModernStepsStructure) — schema tests", () => {
  const { OutputSchema, ModernStepsStructureSchema } = __testing;

  it("acepta un objeto válido con steps + repeat anidados", () => {
    const result = OutputSchema.safeParse({
      proposed_structure: {
        version: 1,
        steps: [
          { type: "interval", target: { zone: "Z1" }, duration_s: 600 },
          {
            type: "repeat",
            reps: 8,
            children: [
              { type: "interval", target: { zone: "Z5" }, distance_m: 400 },
              { type: "interval", target: { zone: "Z1" }, duration_s: 60 },
            ],
          },
        ],
      },
      rationale: "ok",
      primary_metric: "distance_m",
    });
    expect(result.success).toBe(true);
  });

  it("rechaza el shape antiguo `blocks:` top-level", () => {
    const result = ModernStepsStructureSchema.safeParse({
      blocks: [{ zone_code: "Z3", duration_s: 60 }],
    });
    expect(result.success).toBe(false);
  });

  it("rechaza version != 1", () => {
    const result = ModernStepsStructureSchema.safeParse({
      version: 2,
      steps: [{ type: "interval", target: { zone: "Z1" }, duration_s: 60 }],
    });
    expect(result.success).toBe(false);
  });

  it("rechaza step sin target.zone", () => {
    const result = ModernStepsStructureSchema.safeParse({
      version: 1,
      steps: [{ type: "interval", target: {}, duration_s: 60 }],
    });
    expect(result.success).toBe(false);
  });

  it("rechaza zona inválida (Z9 / Z0)", () => {
    const z9 = ModernStepsStructureSchema.safeParse({
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z9" }, duration_s: 60 }],
    });
    expect(z9.success).toBe(false);

    const z0 = ModernStepsStructureSchema.safeParse({
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z0" }, duration_s: 60 }],
    });
    expect(z0.success).toBe(false);
  });

  it("rechaza repeat con reps <= 0", () => {
    const result = ModernStepsStructureSchema.safeParse({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 0,
          children: [
            { type: "interval", target: { zone: "Z1" }, duration_s: 60 },
          ],
        },
      ],
    });
    expect(result.success).toBe(false);

    const negative = ModernStepsStructureSchema.safeParse({
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: -1,
          children: [
            { type: "interval", target: { zone: "Z1" }, duration_s: 60 },
          ],
        },
      ],
    });
    expect(negative.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Helper: resolvePrimaryMetric (sanity check determinismo)
// ---------------------------------------------------------------------------

describe("resolvePrimaryMetric helper", () => {
  const { resolvePrimaryMetric } = __testing;

  it("natacion → distance_m sin importar la zona", () => {
    expect(resolvePrimaryMetric("natacion", "Z1")).toBe("distance_m");
    expect(resolvePrimaryMetric("natacion", "Z5")).toBe("distance_m");
    expect(resolvePrimaryMetric("natación", "Z8")).toBe("distance_m");
  });

  it("ciclismo → duration_s sin importar la zona", () => {
    expect(resolvePrimaryMetric("ciclismo", "Z1")).toBe("duration_s");
    expect(resolvePrimaryMetric("ciclismo", "Z6")).toBe("duration_s");
  });

  it("carrera Z1-Z2 → duration_s; carrera Z3+ → distance_m", () => {
    expect(resolvePrimaryMetric("carrera", "Z1")).toBe("duration_s");
    expect(resolvePrimaryMetric("carrera", "Z2")).toBe("duration_s");
    expect(resolvePrimaryMetric("carrera", "Z3")).toBe("distance_m");
    expect(resolvePrimaryMetric("carrera", "Z5")).toBe("distance_m");
    expect(resolvePrimaryMetric("carrera", "Z8")).toBe("distance_m");
  });

  it("gimnasio → throws GymNotSupportedError", () => {
    expect(() => resolvePrimaryMetric("gimnasio", "")).toThrow(/gimnasio/i);
  });
});
