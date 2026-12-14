/**
 * Tests para POST /api/ai/propose-progression
 *
 * Mockeamos:
 *   - requireUser (always returns a fake user)
 *   - createClient (fluent fake supabase, parameterizable por test)
 *   - findSimilarBlocks (devuelve lo que el test dicte)
 *   - generateObject de `ai` (devuelve lo que el test dicte)
 *
 * Casos cubiertos:
 *   - Body no es JSON → 400
 *   - Falta block_id / tipo inválido → 400
 *   - Block no encontrado → 404
 *   - Happy path con ejemplos similares → 200 + proposed + rationale + examples_used
 *   - Happy path SIN ejemplos similares → 200 (prompt funciona "sin ejemplos")
 *   - Schema rechaza by_level con un nivel faltante (N5)
 *   - Schema rechaza deload_pct fuera de rango (> 1)
 *   - Schema rechaza increment negativo
 *   - AbortError → 504
 *   - Error genérico de generateObject → 502
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

import { __resetRateLimitForTests } from "@/lib/rate-limit";

// ---------------------------------------------------------------------------
// Mocks — declarados ANTES de importar el módulo bajo test
// ---------------------------------------------------------------------------

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "user-123" })),
  coachDeLaRuta: vi.fn(async () => ({ user: { id: "user-123" }, respuesta: null })),
  requireUser: vi.fn(async () => ({ id: "user-123" })),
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

// model-config: stub modelFor para evitar inicializar @ai-sdk/openai (que
// puede requerir env vars como OPENAI_API_KEY a import time).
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
  structure: unknown;
  notes: string | null;
}

interface SupabaseFixture {
  block: BlockRow | null;
  blockError: { message: string } | null;
  discipline: { code: string; name: string } | null;
  zone: { code: string; name: string } | null;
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
    tagAssignments: [],
    tagError: null,
  };
}

function makeSupabase(fx: SupabaseFixture) {
  function builder(table: string) {
    const filters: Array<{ col: string; val: unknown }> = [];
    let singleMode: "single" | "maybe" | null = null;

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
        singleMode = "single";
        return exec();
      },
      maybeSingle() {
        singleMode = "maybe";
        return exec();
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected);
      },
    };
    void singleMode;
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
    return new Request("http://localhost/api/ai/propose-progression", {
      method: "POST",
      body: "{not valid json",
    });
  }
  return new Request("http://localhost/api/ai/propose-progression", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

function makeValidByLevel(): Record<string, { base: number; increment: number }> {
  // Curva razonable: N1 ~35% de N10, monotónica.
  const baseN10 = 30;
  const out: Record<string, { base: number; increment: number }> = {};
  for (let i = 1; i <= 10; i++) {
    const factor = 0.35 + ((i - 1) / 9) * (1 - 0.35);
    out[`N${i}`] = { base: Math.round(baseN10 * factor), increment: 2 };
  }
  return out;
}

function makeValidProgressionRules() {
  return {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "reps" as const,
    by_level: makeValidByLevel(),
  };
}

const VALID_BLOCK: BlockRow = {
  id: 42,
  discipline_id: 10,
  zone_id: 5,
  level_id: null,
  structure: {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 10,
        children: [{ type: "interval", duration_s: 30, distance_m: null }],
      },
    ],
  },
  notes: "Series 10x30s Z3",
};

// ---------------------------------------------------------------------------
// beforeEach: reset
// ---------------------------------------------------------------------------

beforeEach(() => {
  supabaseFixture = emptyFixture();
  findSimilarBlocksMock.mockReset();
  generateObjectMock.mockReset();
  // El rate-limit es un Map a nivel de módulo: sin resetear, las >10 llamadas
  // de este fichero (mismo user) chocarían con la ventana de 10/min.
  __resetRateLimitForTests();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/ai/propose-progression", () => {
  it("returns 400 when body is not valid JSON", async () => {
    const res = await POST(makeRequest(null, { invalidJson: true }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when block_id missing", async () => {
    const res = await POST(makeRequest({ meso_weeks: 4 }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when block_id has wrong type", async () => {
    const res = await POST(makeRequest({ block_id: "abc", meso_weeks: 4 }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when meso_weeks out of range", async () => {
    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 50 }));
    expect(res.status).toBe(400);
  });

  it("returns 404 when block does not exist", async () => {
    supabaseFixture.block = null; // no block
    const res = await POST(makeRequest({ block_id: 999, meso_weeks: 4 }));
    expect(res.status).toBe(404);
  });

  it("happy path with similar examples → 200 + proposed + rationale + examples_used", async () => {
    supabaseFixture.block = VALID_BLOCK;
    supabaseFixture.discipline = { code: "swim", name: "Natación" };
    supabaseFixture.zone = { code: "Z3", name: "Tempo" };
    supabaseFixture.tagAssignments = [
      { block_id: 42, workout_tags: { code: "vo2max" } },
      { block_id: 42, workout_tags: { code: "intervalos_series" } },
    ];

    findSimilarBlocksMock.mockResolvedValueOnce([
      {
        id: 1,
        name: "ref-a",
        discipline_code: "swim",
        zone_code: "Z3",
        structure: { version: 1, steps: [] },
        progression_rules: makeValidProgressionRules(),
        shared_tag_count: 2,
      },
      {
        id: 2,
        name: "ref-b",
        discipline_code: "swim",
        zone_code: "Z4",
        structure: { version: 1, steps: [] },
        progression_rules: makeValidProgressionRules(),
        shared_tag_count: 1,
      },
    ]);

    const proposed = makeValidProgressionRules();
    generateObjectMock.mockResolvedValueOnce({
      object: { proposed, rationale: "Dimensión reps anclada en N10=30." },
    });

    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 4 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      proposed: typeof proposed;
      rationale: string;
      examples_used: number;
    };
    expect(json.proposed).toEqual(proposed);
    expect(json.rationale).toBe("Dimensión reps anclada en N10=30.");
    expect(json.examples_used).toBe(2);

    // Verify findSimilarBlocks was called with the right args
    expect(findSimilarBlocksMock).toHaveBeenCalledTimes(1);
    const callArgs = findSimilarBlocksMock.mock.calls[0]?.[0] as {
      disciplineId: number;
      zoneId: number | null;
      tagCodes: string[];
      excludeBlockId: number;
      limit: number;
    };
    expect(callArgs.disciplineId).toBe(10);
    expect(callArgs.zoneId).toBe(5);
    expect(callArgs.tagCodes).toEqual(
      expect.arrayContaining(["vo2max", "intervalos_series"]),
    );
    expect(callArgs.excludeBlockId).toBe(42);
    expect(callArgs.limit).toBe(3);
  });

  it("happy path with NO similar examples → 200 + examples_used=0", async () => {
    supabaseFixture.block = VALID_BLOCK;
    supabaseFixture.discipline = { code: "swim", name: "Natación" };
    supabaseFixture.zone = { code: "Z3", name: "Tempo" };
    supabaseFixture.tagAssignments = [];

    findSimilarBlocksMock.mockResolvedValueOnce([]); // empty

    const proposed = makeValidProgressionRules();
    generateObjectMock.mockResolvedValueOnce({
      object: { proposed, rationale: "Sin ejemplos previos; usé heurística." },
    });

    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 4 }));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      proposed: unknown;
      examples_used: number;
    };
    expect(json.examples_used).toBe(0);
    expect(json.proposed).toEqual(proposed);

    // The user prompt must include the "sin ejemplos" hint — inspect what
    // was sent to generateObject.
    expect(generateObjectMock).toHaveBeenCalledTimes(1);
    const aiCall = generateObjectMock.mock.calls[0]?.[0] as {
      prompt: string;
    };
    expect(aiCall.prompt).toMatch(/sin ejemplos|Sin ejemplos/i);
  });

  it("works when block has no zone (zoneId=null)", async () => {
    supabaseFixture.block = { ...VALID_BLOCK, zone_id: null };
    supabaseFixture.discipline = { code: "run", name: "Running" };
    supabaseFixture.zone = null;
    supabaseFixture.tagAssignments = [];

    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockResolvedValueOnce({
      object: {
        proposed: makeValidProgressionRules(),
        rationale: "ok",
      },
    });

    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 4 }));
    expect(res.status).toBe(200);

    const callArgs = findSimilarBlocksMock.mock.calls[0]?.[0] as {
      zoneId: number | null;
    };
    expect(callArgs.zoneId).toBeNull();
  });

  it("returns 504 on AbortError", async () => {
    supabaseFixture.block = VALID_BLOCK;
    supabaseFixture.discipline = { code: "swim", name: "Natación" };
    findSimilarBlocksMock.mockResolvedValueOnce([]);
    const abortErr = Object.assign(new Error("aborted"), { name: "AbortError" });
    generateObjectMock.mockRejectedValueOnce(abortErr);

    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 4 }));
    expect(res.status).toBe(504);
  });

  it("returns 502 on generic LLM error", async () => {
    supabaseFixture.block = VALID_BLOCK;
    supabaseFixture.discipline = { code: "swim", name: "Natación" };
    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockRejectedValueOnce(new Error("kaboom"));

    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 4 }));
    expect(res.status).toBe(502);
  });

  it("tag fetch error is non-fatal (degrades to empty tagCodes)", async () => {
    supabaseFixture.block = VALID_BLOCK;
    supabaseFixture.discipline = { code: "swim", name: "Natación" };
    supabaseFixture.tagError = { message: "boom" };

    findSimilarBlocksMock.mockResolvedValueOnce([]);
    generateObjectMock.mockResolvedValueOnce({
      object: { proposed: makeValidProgressionRules(), rationale: "ok" },
    });

    const res = await POST(makeRequest({ block_id: 42, meso_weeks: 4 }));
    expect(res.status).toBe(200);

    const callArgs = findSimilarBlocksMock.mock.calls[0]?.[0] as {
      tagCodes: string[];
    };
    expect(callArgs.tagCodes).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Schema-level tests (independientes del handler — son la garantía de que el
// LLM no pueda devolver respuestas malformadas)
// ---------------------------------------------------------------------------

describe("ProgressionRules output schema", () => {
  const { OutputSchema } = __testing;

  const validRules = () => ({
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "reps" as const,
    by_level: makeValidByLevel(),
  });

  it("accepts a fully-formed object", () => {
    const result = OutputSchema.safeParse({
      proposed: validRules(),
      rationale: "ok",
    });
    expect(result.success).toBe(true);
  });

  it("rejects when by_level is missing N5", () => {
    const rules = validRules();
    const byLevel = { ...rules.by_level };
    delete (byLevel as Record<string, unknown>).N5;
    const result = OutputSchema.safeParse({
      proposed: { ...rules, by_level: byLevel },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects when by_level is missing N10", () => {
    const rules = validRules();
    const byLevel = { ...rules.by_level };
    delete (byLevel as Record<string, unknown>).N10;
    const result = OutputSchema.safeParse({
      proposed: { ...rules, by_level: byLevel },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects deload_pct > 1", () => {
    const rules = validRules();
    const result = OutputSchema.safeParse({
      proposed: { ...rules, deload_pct: 1.2 },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects deload_pct < 0.3", () => {
    const rules = validRules();
    const result = OutputSchema.safeParse({
      proposed: { ...rules, deload_pct: 0.1 },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects negative increment", () => {
    const rules = validRules();
    const byLevel = {
      ...rules.by_level,
      N5: { base: 15, increment: -2 },
    };
    const result = OutputSchema.safeParse({
      proposed: { ...rules, by_level: byLevel },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("accepts increment = 0 (volumen constante)", () => {
    const rules = validRules();
    const byLevel = {
      ...rules.by_level,
      N5: { base: 15, increment: 0 },
    };
    const result = OutputSchema.safeParse({
      proposed: { ...rules, by_level: byLevel },
      rationale: "ok",
    });
    expect(result.success).toBe(true);
  });

  it("rejects base = 0 (debe ser positivo)", () => {
    const rules = validRules();
    const byLevel = {
      ...rules.by_level,
      N1: { base: 0, increment: 1 },
    };
    const result = OutputSchema.safeParse({
      proposed: { ...rules, by_level: byLevel },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects base > 1000 (rango razonable)", () => {
    const rules = validRules();
    const byLevel = {
      ...rules.by_level,
      N10: { base: 2000, increment: 5 },
    };
    const result = OutputSchema.safeParse({
      proposed: { ...rules, by_level: byLevel },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects unknown dimension", () => {
    const rules = validRules();
    const result = OutputSchema.safeParse({
      proposed: { ...rules, dimension: "watts" },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty rationale", () => {
    const result = OutputSchema.safeParse({
      proposed: validRules(),
      rationale: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects weeks > 12", () => {
    const rules = validRules();
    const result = OutputSchema.safeParse({
      proposed: { ...rules, weeks: 20 },
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Restricción de piscina — doctrina del entrenador
// (docs/specs/importacion-historico-coach/metodologia-destilada.md)
//
// "No existe un 4x180": en natación toda distancia es múltiplo de 25 m. El
// schema lo EXIGE, no lo clampa.
// ---------------------------------------------------------------------------

describe("restricción de piscina (natación, dimension=distance_m)", () => {
  const { buildOutputSchema, isSwimDiscipline, POOL_STEP_M } = __testing;

  /** by_level escalonado (N1=N2=N3, N4=N5…) con distancias nadables. */
  function poolByLevel(
    bases: number[],
    increment = 25,
  ): Record<string, { base: number; increment: number }> {
    const out: Record<string, { base: number; increment: number }> = {};
    bases.forEach((base, i) => {
      out[`N${i + 1}`] = { base, increment };
    });
    return out;
  }

  const ESCALONADO = [200, 200, 200, 300, 300, 400, 400, 400, 500, 600];

  const swimRules = (
    by_level: Record<string, { base: number; increment: number }>,
  ) => ({
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "distance_m" as const,
    by_level,
  });

  it("reconoce los códigos de natación y solo esos", () => {
    expect(isSwimDiscipline("natacion")).toBe(true);
    expect(isSwimDiscipline("natación")).toBe(true);
    expect(isSwimDiscipline("Swim")).toBe(true);
    expect(isSwimDiscipline(" SWIMMING ")).toBe(true);
    expect(isSwimDiscipline("ciclismo")).toBe(false);
    expect(isSwimDiscipline("carrera")).toBe(false);
    expect(isSwimDiscipline("")).toBe(false);
  });

  it("POOL_STEP_M es la longitud de piscina (25 m)", () => {
    expect(POOL_STEP_M).toBe(25);
  });

  it("acepta una curva escalonada con distancias múltiplo de 25", () => {
    const result = buildOutputSchema("natacion").safeParse({
      proposed: swimRules(poolByLevel(ESCALONADO)),
      rationale: "Escalonado N1=N2=N3, mecánica de metros.",
    });
    expect(result.success).toBe(true);
  });

  it("rechaza un base innadable (4x180 → 180 no es múltiplo de 25)", () => {
    const bases = [...ESCALONADO];
    bases[3] = 180;
    const result = buildOutputSchema("natacion").safeParse({
      proposed: swimRules(poolByLevel(bases)),
      rationale: "ok",
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toMatch(/múltiplo de 25/);
  });

  it("rechaza un increment innadable (187,5 sin redondear)", () => {
    const result = buildOutputSchema("natacion").safeParse({
      proposed: swimRules(poolByLevel(ESCALONADO, 187.5)),
      rationale: "ok",
    });
    expect(result.success).toBe(false);
  });

  it("acepta increment = 0 (volumen constante) en natación", () => {
    const result = buildOutputSchema("natacion").safeParse({
      proposed: swimRules(poolByLevel(ESCALONADO, 0)),
      rationale: "ok",
    });
    expect(result.success).toBe(true);
  });

  it("NO aplica la restricción cuando la dimensión no es distancia", () => {
    const result = buildOutputSchema("natacion").safeParse({
      proposed: {
        weeks: 4,
        deload_week: 4,
        deload_pct: 0.6,
        dimension: "reps" as const,
        by_level: poolByLevel([6, 6, 6, 8, 8, 9, 9, 9, 10, 10], 1),
      },
      rationale: "Mecánica (a): quitar una repetición entera.",
    });
    expect(result.success).toBe(true);
  });

  it("NO aplica la restricción fuera de natación (400 m en pista, 180 m válido)", () => {
    const bases = [...ESCALONADO];
    bases[3] = 180;
    const result = buildOutputSchema("carrera").safeParse({
      proposed: swimRules(poolByLevel(bases)),
      rationale: "ok",
    });
    expect(result.success).toBe(true);
  });

  it("fuera de natación devuelve el schema base sin envolver", () => {
    expect(buildOutputSchema("ciclismo")).toBe(__testing.OutputSchema);
  });
});

// ---------------------------------------------------------------------------
// El system prompt lleva la doctrina del entrenador dentro
// ---------------------------------------------------------------------------

describe("system prompt — doctrina del entrenador", () => {
  const { buildSystemPrompt } = __testing;

  it("enuncia el escalonado (dos o tres niveles iguales) en toda disciplina", () => {
    for (const code of ["natacion", "ciclismo", "carrera"]) {
      const prompt = buildSystemPrompt(code);
      expect(prompt).toMatch(/ESCALONADO/);
      expect(prompt).toMatch(/dos niveles o tres juntos tengan el mismo/i);
      expect(prompt).toMatch(/DOS MECÁNICAS/);
    }
  });

  it("marca el N1 ≈ 30-40% como heurística nuestra, no como doctrina", () => {
    const prompt = buildSystemPrompt("carrera");
    expect(prompt).toMatch(/HEURÍSTICA DE INGENIERÍA/);
    expect(prompt).toMatch(
      /NO confirmada por el entrenador[\s\S]*?N1 ≈ 30-40%/,
    );
  });

  it("cita la procedencia (metodologia-destilada.md)", () => {
    expect(buildSystemPrompt("natacion")).toMatch(
      /importacion-historico-coach\/metodologia-destilada\.md/,
    );
  });

  it("añade la restricción de piscina SOLO en natación", () => {
    expect(buildSystemPrompt("natacion")).toMatch(/LA PISCINA MANDA/);
    expect(buildSystemPrompt("natacion")).toMatch(/4x180/);
    expect(buildSystemPrompt("ciclismo")).not.toMatch(/LA PISCINA MANDA/);
    expect(buildSystemPrompt("carrera")).not.toMatch(/PISCINA/);
  });
});
