import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  buildAiUsageRow,
  isMissingColumnError,
  kindForUsageTask,
  modelForUsageTask,
  normalizeUsage,
  recordAiUsage,
  stripNewColumns,
  type AiUsageRow,
} from "@/lib/ai/usage-recorder";
import { computeCost, computeWhisperCost } from "@/lib/ai/pricing";

const USER = "11111111-1111-1111-1111-111111111111";

// ---------------------------------------------------------------------------
// normalizeUsage
// ---------------------------------------------------------------------------

describe("normalizeUsage", () => {
  it("lee la forma de generateObject/streamText", () => {
    expect(normalizeUsage({ inputTokens: 1200, outputTokens: 340 })).toEqual({
      promptTokens: 1200,
      completionTokens: 340,
      cachedInputTokens: 0,
    });
  });

  it("lee la forma de embed/embedMany (un único `tokens`)", () => {
    expect(normalizeUsage({ tokens: 87 })).toEqual({
      promptTokens: 87,
      completionTokens: 0,
      cachedInputTokens: 0,
    });
  });

  it("inputTokenDetails.cacheReadTokens gana al agregado cachedInputTokens", () => {
    const out = normalizeUsage({
      inputTokens: 1000,
      outputTokens: 10,
      cachedInputTokens: 100,
      inputTokenDetails: { cacheReadTokens: 400 },
    });
    expect(out.cachedInputTokens).toBe(400);
  });

  it("clampa los cacheados al total de prompt (nunca más caché que entrada)", () => {
    const out = normalizeUsage({ inputTokens: 50, cachedInputTokens: 5000 });
    expect(out.cachedInputTokens).toBe(50);
  });

  it("sin usage devuelve ceros en vez de romper", () => {
    expect(normalizeUsage(undefined)).toEqual({
      promptTokens: 0,
      completionTokens: 0,
      cachedInputTokens: 0,
    });
    expect(normalizeUsage(null)).toEqual({
      promptTokens: 0,
      completionTokens: 0,
      cachedInputTokens: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// Resolución de modelo y kind por tarea
// ---------------------------------------------------------------------------

describe("modelForUsageTask", () => {
  it("deriva el modelo del mapping de model-config", () => {
    expect(modelForUsageTask("chat")).toBe("openai/gpt-5");
    expect(modelForUsageTask("swim_session")).toBe("openai/gpt-5");
    expect(modelForUsageTask("week_generation")).toBe("openai/gpt-5-mini");
    expect(modelForUsageTask("workout_parse")).toBe("openai/gpt-5-nano");
  });

  it("resuelve las dos tareas que no pasan por modelFor", () => {
    expect(modelForUsageTask("embedding")).toBe("openai/text-embedding-3-small");
    expect(modelForUsageTask("voice_transcription")).toBe("whisper-1");
  });
});

describe("kindForUsageTask", () => {
  it("mantiene los kinds históricos para las tareas que ya existían", () => {
    expect(kindForUsageTask("chat")).toBe("chat");
    expect(kindForUsageTask("voice_transcription")).toBe("voice");
    expect(kindForUsageTask("workout_variation")).toBe("variation");
    expect(kindForUsageTask("workout_modify")).toBe("modify");
    expect(kindForUsageTask("week_generation")).toBe("plan");
  });

  it("todo lo demás cae en el cajón genérico", () => {
    expect(kindForUsageTask("swim_session")).toBe("generation");
    expect(kindForUsageTask("workout_ladder")).toBe("generation");
    expect(kindForUsageTask("embedding")).toBe("embedding");
  });
});

// ---------------------------------------------------------------------------
// buildAiUsageRow — cálculo de coste POR TAREA
// ---------------------------------------------------------------------------

describe("buildAiUsageRow", () => {
  it("cobra cada tarea a la tarifa de SU modelo, no a la del chat", () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 };

    const chat = buildAiUsageRow({ task: "chat", usage, userId: USER });
    const week = buildAiUsageRow({ task: "week_generation", usage, userId: USER });

    expect(chat.model).toBe("openai/gpt-5");
    expect(week.model).toBe("openai/gpt-5-mini");
    // gpt-5: 1.25 + 10 = 11.25 · gpt-5-mini: 0.25 + 2 = 2.25
    expect(chat.cost_usd).toBeCloseTo(11.25, 6);
    expect(week.cost_usd).toBeCloseTo(2.25, 6);
    // El bug que esto evita: imputar todo a ACTIVE_MODEL multiplicaba x5 el
    // coste de las tareas de mini.
    expect(week.cost_usd).toBeLessThan(chat.cost_usd);
  });

  it("workout_parse (gpt-5-nano) ya NO cuesta 0", () => {
    const row = buildAiUsageRow({
      task: "workout_parse",
      usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      userId: USER,
    });
    expect(row.model).toBe("openai/gpt-5-nano");
    // 0.05 + 0.40 = 0.45
    expect(row.cost_usd).toBeCloseTo(0.45, 6);
    expect(row.cost_usd).toBeGreaterThan(0);
  });

  it("aplica el descuento de caché igual que computeCost", () => {
    const row = buildAiUsageRow({
      task: "chat",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 0,
        inputTokenDetails: { cacheReadTokens: 500_000 },
      },
      userId: USER,
    });
    expect(row.cached_input_tokens).toBe(500_000);
    expect(row.cost_usd).toBeCloseTo(
      computeCost("openai/gpt-5", 1_000_000, 0, 500_000),
      6,
    );
  });

  it("voz: cobra por minuto de audio y no se compara con Sonnet", () => {
    const row = buildAiUsageRow({
      task: "voice_transcription",
      audioDurationMs: 120_000,
      userId: USER,
    });
    expect(row.model).toBe("whisper-1");
    expect(row.cost_usd).toBeCloseTo(computeWhisperCost(120_000), 8);
    expect(row.audio_duration_ms).toBe(120_000);
    expect(row.cost_sonnet_usd).toBeNull();
  });

  it("embeddings: cuestan poco pero cuestan, y tampoco se comparan", () => {
    const row = buildAiUsageRow({
      task: "embedding",
      usage: { tokens: 1_000_000 },
      userId: USER,
    });
    expect(row.model).toBe("openai/text-embedding-3-small");
    expect(row.cost_usd).toBeCloseTo(0.02, 6);
    expect(row.cost_sonnet_usd).toBeNull();
    expect(row.completion_tokens).toBe(0);
  });

  it("guarda la tool y el kind derivado, y respeta un kind explícito", () => {
    const auto = buildAiUsageRow({
      task: "swim_session",
      tool: "generate_swim_session",
      usage: { inputTokens: 10, outputTokens: 5 },
      userId: USER,
    });
    expect(auto.task).toBe("swim_session");
    expect(auto.tool).toBe("generate_swim_session");
    expect(auto.kind).toBe("generation");
    expect(auto.total_tokens).toBe(15);

    const forced = buildAiUsageRow({
      task: "swim_session",
      kind: "chat",
      userId: USER,
    });
    expect(forced.kind).toBe("chat");
  });

  it("permite forzar el modelo cuando el call site esquiva modelFor", () => {
    const row = buildAiUsageRow({
      task: "swim_session",
      model: "openai/gpt-5.6-sol",
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
      userId: USER,
    });
    expect(row.model).toBe("openai/gpt-5.6-sol");
    expect(row.cost_usd).toBeCloseTo(5.0, 6);
  });

  it("un modelo sin precio conocido da coste 0 pero conserva la fila y su task", () => {
    const row = buildAiUsageRow({
      task: "swim_session",
      model: "openai/modelo-que-no-existe",
      usage: { inputTokens: 1000, outputTokens: 1000 },
      userId: USER,
    });
    expect(row.cost_usd).toBe(0);
    expect(row.task).toBe("swim_session");
    expect(row.prompt_tokens).toBe(1000);
  });

  it("mezcla metadata del call site con duration_ms", () => {
    const row = buildAiUsageRow({
      task: "workout_ladder",
      durationMs: 4200,
      metadata: { family_id: "abc", rungs: 10 },
      userId: USER,
    });
    expect(row.metadata).toEqual({ family_id: "abc", rungs: 10, duration_ms: 4200 });
  });

  it("sin usage devuelve una fila válida de coste 0 (fallback)", () => {
    const row = buildAiUsageRow({ task: "chat", userId: USER });
    expect(row.prompt_tokens).toBe(0);
    expect(row.completion_tokens).toBe(0);
    expect(row.cost_usd).toBe(0);
    expect(row.cost_sonnet_usd).toBe(0);
    expect(row.conversation_id).toBeNull();
    expect(row.tool).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Fallback defensivo 42703
// ---------------------------------------------------------------------------

describe("isMissingColumnError", () => {
  it("detecta el SQLSTATE y el mensaje de PostgREST", () => {
    expect(isMissingColumnError({ code: "42703", message: "x" })).toBe(true);
    expect(
      isMissingColumnError({ message: 'column "task" does not exist' }),
    ).toBe(true);
  });

  it("no confunde otros errores", () => {
    expect(isMissingColumnError({ code: "23505", message: "duplicate" })).toBe(false);
    expect(isMissingColumnError(null)).toBe(false);
  });
});

describe("stripNewColumns", () => {
  it("quita solo task y tool", () => {
    const row = buildAiUsageRow({
      task: "chat",
      tool: "x",
      userId: USER,
    });
    const stripped = stripNewColumns(row) as Partial<AiUsageRow>;
    expect(stripped.task).toBeUndefined();
    expect(stripped.tool).toBeUndefined();
    expect(stripped.user_id).toBe(USER);
    expect(stripped.kind).toBe("chat");
  });
});

// ---------------------------------------------------------------------------
// recordAiUsage — nunca lanza, y degrada si falta la columna
// ---------------------------------------------------------------------------

interface FakeInsert {
  rows: unknown[];
  error?: { code?: string; message?: string } | null;
}

function fakeSupabase(errors: (({ code?: string; message?: string }) | null)[]) {
  const state: FakeInsert = { rows: [] };
  let call = 0;
  return {
    state,
    client: {
      from: () => ({
        insert: (values: unknown) => {
          state.rows.push(values);
          const err = errors[call] ?? null;
          call += 1;
          return Promise.resolve({ error: err });
        },
      }),
      auth: {
        getUser: () => Promise.resolve({ data: { user: { id: USER } } }),
      },
    },
  };
}

describe("recordAiUsage", () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("inserta la fila con task y tool", async () => {
    const { state, client } = fakeSupabase([null]);
    await recordAiUsage({
      task: "swim_session",
      tool: "generate_swim_session",
      usage: { inputTokens: 100, outputTokens: 50 },
      supabase: client,
      userId: USER,
    });
    expect(state.rows).toHaveLength(1);
    const row = state.rows[0] as AiUsageRow;
    expect(row.task).toBe("swim_session");
    expect(row.tool).toBe("generate_swim_session");
    expect(row.model).toBe("openai/gpt-5");
    expect(row.cost_usd).toBeGreaterThan(0);
  });

  it("DEFENSIVO: si la migración no está aplicada (42703) reintenta sin task/tool", async () => {
    const { state, client } = fakeSupabase([{ code: "42703", message: "no column" }, null]);
    await recordAiUsage({
      task: "workout_ladder",
      tool: "edit_ladder",
      usage: { inputTokens: 10, outputTokens: 10 },
      supabase: client,
      userId: USER,
    });
    expect(state.rows).toHaveLength(2);
    const first = state.rows[0] as AiUsageRow;
    const retry = state.rows[1] as Partial<AiUsageRow>;
    expect(first.task).toBe("workout_ladder");
    // El reintento conserva el coste; solo pierde el desglose nuevo.
    expect(retry.task).toBeUndefined();
    expect(retry.tool).toBeUndefined();
    expect(retry.cost_usd).toBe(first.cost_usd);
    expect(retry.kind).toBe("generation");
  });

  it("otro error de insert no reintenta ni lanza", async () => {
    const { state, client } = fakeSupabase([{ code: "23503", message: "fk violation" }]);
    await expect(
      recordAiUsage({ task: "chat", supabase: client, userId: USER }),
    ).resolves.toBeUndefined();
    expect(state.rows).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });

  it("sin usuario resoluble no inserta nada (no hay a quién imputarlo)", async () => {
    const { state } = fakeSupabase([null]);
    const client = {
      from: () => ({
        insert: (v: unknown) => {
          state.rows.push(v);
          return Promise.resolve({ error: null });
        },
      }),
      auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
    };
    await recordAiUsage({ task: "chat", supabase: client });
    expect(state.rows).toHaveLength(0);
  });

  it("si el cliente revienta, se traga el error (no rompe la generación)", async () => {
    const client = {
      from: () => {
        throw new Error("boom");
      },
      auth: { getUser: () => Promise.resolve({ data: { user: { id: USER } } }) },
    };
    await expect(
      recordAiUsage({ task: "chat", supabase: client, userId: USER }),
    ).resolves.toBeUndefined();
  });
});
