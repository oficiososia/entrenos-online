import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import {
  buildAiUsageRow,
  isMissingColumnError,
  kindForUsageTask,
  modelForUsageTask,
  normalizeUsage,
  recordAiUsage,
  stripNewColumns,
  sumarCostes,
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
      cacheWriteTokens: 0,
    });
  });

  it("lee la forma de embed/embedMany (un único `tokens`)", () => {
    expect(normalizeUsage({ tokens: 87 })).toEqual({
      promptTokens: 87,
      completionTokens: 0,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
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
      cacheWriteTokens: 0,
    });
    expect(normalizeUsage(null)).toEqual({
      promptTokens: 0,
      completionTokens: 0,
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
    });
  });

  it("lee la escritura en caché de Anthropic, sin pasar de lo que queda tras la lectura", () => {
    const out = normalizeUsage({
      inputTokens: 1000,
      outputTokens: 10,
      inputTokenDetails: { cacheReadTokens: 300, cacheWriteTokens: 600 },
    });
    expect(out).toMatchObject({ cachedInputTokens: 300, cacheWriteTokens: 600 });
    expect(
      normalizeUsage({ inputTokens: 1000, inputTokenDetails: { cacheReadTokens: 800, cacheWriteTokens: 600 } })
        .cacheWriteTokens,
    ).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// Resolución de modelo y kind por tarea
// ---------------------------------------------------------------------------

describe("modelForUsageTask", () => {
  it("deriva el modelo del mapping de model-config", () => {
    // Claude desde el 14-dic (antes gpt-5, gpt-5, gpt-5-mini y gpt-5-nano).
    expect(modelForUsageTask("chat")).toBe("anthropic/claude-opus-5-5");
    expect(modelForUsageTask("swim_session")).toBe("anthropic/claude-opus-5-5");
    expect(modelForUsageTask("week_generation")).toBe("anthropic/claude-sonnet-5-5");
    expect(modelForUsageTask("workout_parse")).toBe("anthropic/claude-haiku-5-5");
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

  it("el resumen de temporada pasada es generación (Opus; antes gpt-5), no planificación", () => {
    expect(kindForUsageTask("season_history_summary")).toBe("generation");
    expect(modelForUsageTask("season_history_summary")).toBe("anthropic/claude-opus-5-5");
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

    expect(chat.model).toBe("anthropic/claude-opus-5-5");
    expect(week.model).toBe("anthropic/claude-sonnet-5-5");
    // Opus 5.5: 4 + 20 = 24 · Sonnet 5.5: 2 + 10 = 12
    expect(chat.cost_usd).toBeCloseTo(24, 6);
    expect(week.cost_usd).toBeCloseTo(12, 6);
    // El bug que esto evita: imputar todo a ACTIVE_MODEL cobraba las tareas
    // del modelo barato al precio del chat.
    expect(week.cost_usd).toBeLessThan(chat.cost_usd);
  });

  it("workout_parse (Haiku 5.5; antes gpt-5-nano) ya NO cuesta 0", () => {
    const row = buildAiUsageRow({
      task: "workout_parse",
      usage: { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      userId: USER,
    });
    expect(row.model).toBe("anthropic/claude-haiku-5-5");
    // 0.10 + 0.50 = 0.60
    expect(row.cost_usd).toBeCloseTo(0.6, 6);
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
      computeCost("anthropic/claude-opus-5-5", 1_000_000, 0, 500_000),
      6,
    );
  });

  it("cobra la ESCRITURA en caché a 1,25× la entrada (Opus 5.5: 5 $/M) y la apunta en metadata", () => {
    const row = buildAiUsageRow({
      task: "chat",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 0,
        inputTokenDetails: { cacheReadTokens: 200_000, cacheWriteTokens: 300_000 },
      },
      userId: USER,
    });
    // 500 mil normales a 4 $ + 200 mil leídos a 0,20 $ + 300 mil escritos a 5 $.
    expect(row.cost_usd).toBeCloseTo(2 + 0.04 + 1.5, 6);
    expect((row.metadata as Record<string, unknown>).cache_write_tokens).toBe(300_000);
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
  // Un fallo de registro se escribe en `console.error` con formato JSON de una
  // línea, NO en `console.warn`: es la diferencia entre «hay algo que buscar en
  // los logs» y los trece días de agosto en los que no había nada.
  let err: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    err = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
    err.mockRestore();
  });

  /** Las líneas JSON que ha soltado el registro en este test. */
  function lineas(): Array<Record<string, unknown>> {
    return (err.mock.calls as unknown[][])
      .map((c): Record<string, unknown> | null => {
        try {
          return JSON.parse(String(c[0])) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((v): v is Record<string, unknown> => v != null);
  }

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
    expect(row.model).toBe("anthropic/claude-opus-5-5");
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

  it("otro error de insert no reintenta ni lanza, y el coste VUELVE sin registrar", async () => {
    const { state, client } = fakeSupabase([{ code: "23503", message: "fk violation" }]);
    const coste = await recordAiUsage({ task: "chat", supabase: client, userId: USER });
    expect(state.rows).toHaveLength(1);
    expect(err).toHaveBeenCalled();
    // El coste es un hecho de la LLAMADA; el registro es otro paso. Que el
    // insert falle no borra lo que se gastó — se devuelve con `registrado`
    // en false para que quien lo enseñe pueda decir que no quedó apuntado.
    expect(coste).not.toBeNull();
    expect(coste!.registrado).toBe(false);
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
    // NUNCA lanza: eso es lo innegociable, porque esta función envuelve una
    // generación que ya salió bien. `null` = ni siquiera se pudo calcular el
    // coste, y es distinto de un coste de 0.
    await expect(
      recordAiUsage({ task: "chat", supabase: client, userId: USER }),
    ).resolves.toBeNull();
  });

  it("sin usuario devuelve el coste igualmente, pero sin registrar", async () => {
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
    const coste = await recordAiUsage({
      task: "chat",
      usage: { inputTokens: 1000, outputTokens: 500 },
      supabase: client,
    });
    // Nada escrito (no hay a quién imputarlo)…
    expect(state.rows).toHaveLength(0);
    // …pero la llamada COSTÓ dinero y eso se puede decir. Es el caso de los
    // scripts de `scripts/eval/` sin contexto de request.
    expect(coste).not.toBeNull();
    expect(coste!.registrado).toBe(false);
    expect(coste!.costUsd).toBeGreaterThan(0);
  });

  /* ──────────────────────────────────────────────────────────────────────────
   * UN FALLO DE REGISTRO TIENE QUE VERSE
   *
   * Del 1 al 13 de agosto de 2026 `ai_usage` no recibio UNA SOLA fila. La causa
   * era `428C9`: `total_tokens` es una columna GENERADA y el INSERT la mandaba.
   * `isMissingColumnError` busca `42703`, asi que ni la reconocia ni
   * reintentaba, y el fallo moria en un `console.warn` sin codigo y sin
   * `event` - no habia literalmente nada que buscar en los logs. El insert ya
   * no manda la columna (`stripGeneratedColumns`); esto cubre la OTRA mitad:
   * que si vuelve a fallar, por lo que sea, se vea.
   * ────────────────────────────────────────────────────────────────────────── */

  it("un rechazo de la base deja linea con event y SQLSTATE", async () => {
    const { client } = fakeSupabase([
      { code: "428C9", message: 'cannot insert a non-DEFAULT value into column "total_tokens"' },
    ]);
    const coste = await recordAiUsage({ task: "chat", supabase: client, userId: USER });

    const linea = lineas().find((l) => l.event === "ai_usage.no_registrado");
    expect(linea, "el fallo tiene que dejar una linea buscable").toBeTruthy();
    expect(linea!.level).toBe("error");
    expect(linea!.causa).toBe("rechazo_bd");
    // El SQLSTATE es lo que convierte semanas de diagnostico en un minuto.
    expect(linea!.code).toBe("428C9");

    // Y el motivo vuelve al llamante: `registrado:false` a secas no distinguia
    // "no habia usuario" de "Postgres lo rechazo".
    expect(coste!.registrado).toBe(false);
    expect(coste!.motivoNoRegistrado?.causa).toBe("rechazo_bd");
    expect(coste!.motivoNoRegistrado?.code).toBe("428C9");
  });

  it("el fallback fallido tambien se ve, y dice que era el fallback", async () => {
    const { client } = fakeSupabase([
      { code: "42703", message: "no column" },
      { code: "42501", message: "new row violates row-level security policy" },
    ]);
    const coste = await recordAiUsage({ task: "chat", supabase: client, userId: USER });

    const linea = lineas().find((l) => l.event === "ai_usage.no_registrado");
    expect(linea).toBeTruthy();
    expect(linea!.via).toBe("fallback");
    expect(linea!.code).toBe("42501");
    expect(coste!.motivoNoRegistrado?.code).toBe("42501");
  });

  it("SIN usuario NO es una averia: no se registra, no se grita, y se dice por que", async () => {
    // Es el caso de los harnesses de `scripts/eval/`: no hay a quien imputar el
    // gasto. Distinguirlo de un rechazo es justo lo que faltaba.
    // `fakeSupabase` trae un usuario en `auth.getUser()`, asi que aqui hace
    // falta un cliente que NO lo tenga: es la sesion anonima del harness.
    const { state, client } = fakeSupabase([null]);
    const sinSesion = {
      ...client,
      auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
    };
    const coste = await recordAiUsage({ task: "chat", supabase: sinSesion, userId: null });

    expect(state.rows).toHaveLength(0);
    expect(coste!.registrado).toBe(false);
    expect(coste!.motivoNoRegistrado?.causa).toBe("sin_usuario");
    expect(lineas().some((l) => l.event === "ai_usage.no_registrado")).toBe(false);
  });

  it("cuando SI se registra no hay motivo ni ruido", async () => {
    const { state, client } = fakeSupabase([null]);
    const coste = await recordAiUsage({ task: "chat", supabase: client, userId: USER });
    expect(state.rows).toHaveLength(1);
    expect(coste!.registrado).toBe(true);
    expect(coste!.motivoNoRegistrado).toBeUndefined();
    expect(err).not.toHaveBeenCalled();
  });
});

/* ========================================================================== */
/* La TANDA: 2-3 llamadas se enseñan como un solo número, sin mentir          */
/* ========================================================================== */

describe("sumarCostes", () => {
  const c = (costUsd: number, registrado = true) => ({
    costUsd,
    promptTokens: 100,
    completionTokens: 50,
    model: "openai/gpt-5",
    registrado,
  });

  it("suma la tanda y dice cuántas llamadas eran", () => {
    const t = sumarCostes([c(0.01), c(0.02), c(0.03)])!;
    expect(t.costUsd).toBeCloseTo(0.06, 10);
    expect(t.llamadas).toBe(3);
    expect(t.sinRegistrar).toBe(0);
    expect(t.modelos).toEqual(["openai/gpt-5"]);
  });

  it("una llamada SIN medir no cuenta como 0: se queda fuera del recuento", () => {
    // Es la diferencia entre «tres llamadas costaron 0,03» y «se pudieron medir
    // dos». Sumar el null como 0 daría un total que parece completo y no lo es.
    const t = sumarCostes([c(0.02), null, c(0.01)])!;
    expect(t.costUsd).toBeCloseTo(0.03, 10);
    expect(t.llamadas).toBe(2);
  });

  it("cuenta aparte las que costaron pero NO quedaron apuntadas", () => {
    const t = sumarCostes([c(0.02), c(0.01, false)])!;
    expect(t.costUsd).toBeCloseTo(0.03, 10);
    expect(t.sinRegistrar).toBe(1);
  });

  it("sin ninguna medible devuelve null, que no es un coste de 0", () => {
    expect(sumarCostes([null, undefined])).toBeNull();
    expect(sumarCostes([])).toBeNull();
  });

  it("declara los modelos distintos si la tanda mezcló dos", () => {
    const t = sumarCostes([c(0.01), { ...c(0.02), model: "openai/gpt-5.6-terra" }])!;
    expect(t.modelos).toHaveLength(2);
  });
});
