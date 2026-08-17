/**
 * Registro CENTRALIZADO del gasto en IA (`ai_usage`).
 *
 * Antes de esto había tres inserts copiados a mano (chat, variación/modify y
 * voz) y ~20 llamadas al LLM que no registraban NADA: el coach abría /usage y
 * veía "chat" y poco más, porque lo demás no llegaba a la tabla. Aquí vive el
 * único sitio que escribe en `ai_usage`, para que añadir una llamada al modelo
 * sea `await recordAiUsage({ task, usage })` y no volver a olvidarse.
 *
 * Tres decisiones que condicionan el fichero:
 *
 * 1. **NO lleva `import "server-only"`.** Lo importan módulos puros
 *    (`swim-generator.ts`, `catalog-generators.ts`, `rung-generator.ts`…) que
 *    también corren desde los harnesses de `scripts/eval/`, fuera de un
 *    request de Next. Por eso `@/lib/supabase/server` y `@/lib/auth` se cargan
 *    con `await import(...)` DENTRO de la función: en un script el import
 *    falla, se traga el error y no se registra nada (que es lo correcto: no
 *    hay usuario al que imputar el gasto).
 *
 * 2. **Nunca lanza.** Registrar coste no puede tumbar una generación. Todo va
 *    envuelto en try/catch y como mucho deja un `console.warn`.
 *
 * 3. **Defensivo con la columna `task`** (patrón 42703 de
 *    `lib/periodization/assign-catalog-workouts.ts`): si la migración
 *    `20260804120000_ai_usage_task_tool.sql` todavía no está aplicada, el
 *    INSERT reintenta sin `task`/`tool` en vez de perder la fila entera. El
 *    código funciona con y sin migración.
 */

import {
  ACTIVE_MODEL,
  COMPARISON_MODEL,
  EMBEDDING_MODEL,
  MODEL_PRICING,
  WHISPER_MODEL,
  computeCost,
  computeWhisperCost,
  type ModelKey,
} from "@/lib/ai/pricing";
import { MODEL_KEY_FOR_TASK } from "@/lib/ai/model-config";
import type { AiUsageTask } from "@/lib/ai/usage-labels";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

/**
 * Uso de tokens tal y como lo devuelven las distintas APIs del AI SDK:
 * `generateObject`/`streamText` dan `inputTokens`/`outputTokens`, y
 * `embed`/`embedMany` dan un único `tokens`. Aceptamos las dos formas para no
 * obligar a cada call site a normalizar.
 */
export interface RawUsage {
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedInputTokens?: number | null;
  inputTokenDetails?: { cacheReadTokens?: number | null } | null;
  /** `embed`/`embedMany`: total de tokens de entrada. */
  tokens?: number | null;
}

export interface NormalizedUsage {
  promptTokens: number;
  completionTokens: number;
  cachedInputTokens: number;
}

/**
 * `kind` es la columna VIEJA y grosera (chat/plan/voice). Se conserva por
 * compatibilidad con las filas históricas y con cualquier consulta antigua; el
 * desglose de verdad lo da `task`.
 */
export type AiUsageKind =
  | "chat"
  | "plan"
  | "voice"
  | "variation"
  | "modify"
  | "generation"
  | "embedding";

export interface RecordAiUsageInput {
  /** Qué se ha hecho. Es la columna que da el desglose de /usage. */
  task: AiUsageTask;
  /** Tool del copiloto que originó la llamada, si viene de una. */
  tool?: string | null;
  /** Uso de tokens devuelto por el AI SDK. */
  usage?: RawUsage | null;
  /**
   * Modelo realmente usado. Por defecto se deriva de `task`; pásalo solo si el
   * call site forzó un modelo distinto (el `opts.modelId` de los harnesses).
   */
  model?: string | null;
  /** `kind` legacy. Por defecto se deriva de `task`. */
  kind?: AiUsageKind;
  /** Duración del audio (solo voz): dispara el precio por minuto de Whisper. */
  audioDurationMs?: number | null;
  conversationId?: string | null;
  /** Milisegundos que tardó la llamada, para el metadata. */
  durationMs?: number | null;
  metadata?: Record<string, unknown> | null;
  /**
   * Cliente Supabase ya construido (el de la request, con RLS). Si no se pasa,
   * se crea uno. Pasarlo evita reconstruirlo y funciona con service-role.
   */
  supabase?: MinimalSupabase | null;
  /** Usuario al que imputar el gasto. Si no se pasa, se resuelve del cliente. */
  userId?: string | null;
}

/** Fila lista para insertar en `ai_usage`. */
export interface AiUsageRow {
  user_id: string;
  conversation_id: string | null;
  kind: string;
  task: string;
  tool: string | null;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cached_input_tokens: number;
  audio_duration_ms: number | null;
  cost_usd: number;
  cost_sonnet_usd: number | null;
  metadata: Record<string, unknown>;
}

/**
 * Superficie mínima del cliente Supabase que necesitamos: así el helper acepta
 * tanto el cliente de la request como el de service-role y un stub de test, sin
 * arrastrar el genérico `Database` hasta cada call site.
 *
 * Ojo con la sintaxis: `insert(...)` y `getUser()` se declaran como MÉTODOS, no
 * como propiedades de tipo función. Los métodos se comprueban de forma
 * bivariante, y es lo único que hace que el `insert` real de PostgREST (con su
 * genérico `Row` y su segundo parámetro opcional) encaje aquí.
 */
interface MinimalSupabase {
  from(table: string): {
    insert(values: unknown): PromiseLike<{
      error: { code?: string | null; message?: string | null } | null;
    }>;
  };
  auth?: {
    getUser(): PromiseLike<{ data: { user: { id: string } | null } }>;
  };
}

// ---------------------------------------------------------------------------
// Puro: normalización, modelo y coste
// ---------------------------------------------------------------------------

/** Aplana las variantes de `usage` del AI SDK a tres números. */
export function normalizeUsage(usage: RawUsage | null | undefined): NormalizedUsage {
  if (!usage) return { promptTokens: 0, completionTokens: 0, cachedInputTokens: 0 };
  const promptTokens = num(usage.inputTokens) || num(usage.tokens);
  const completionTokens = num(usage.outputTokens);
  // El detalle por-token gana al agregado: es el que trae el AI SDK cuando el
  // proveedor informa de caché de prompt.
  const cachedInputTokens =
    num(usage.inputTokenDetails?.cacheReadTokens) || num(usage.cachedInputTokens);
  return {
    promptTokens,
    completionTokens,
    // No puede haber más tokens cacheados que de prompt.
    cachedInputTokens: Math.min(cachedInputTokens, promptTokens),
  };
}

function num(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Modelo que corresponde a una tarea. `embedding` y `voice_transcription` no
 * pasan por `modelFor`, así que se resuelven a mano.
 */
export function modelForUsageTask(task: AiUsageTask): string {
  if (task === "embedding") return EMBEDDING_MODEL;
  if (task === "voice_transcription") return WHISPER_MODEL;
  return MODEL_KEY_FOR_TASK[task] ?? ACTIVE_MODEL;
}

/** `kind` legacy derivado de la tarea, para no romper consultas viejas. */
export function kindForUsageTask(task: AiUsageTask): AiUsageKind {
  switch (task) {
    case "chat":
      return "chat";
    case "voice_transcription":
      return "voice";
    case "embedding":
      return "embedding";
    case "week_generation":
    case "mesocycle_refinement":
    case "methodology_suggestion":
    case "conversational_draft_extraction":
    case "period_objective_interpretation":
    case "season_brief_interpretation":
      return "plan";
    case "workout_modify":
      return "modify";
    case "workout_variation":
      return "variation";
    default:
      return "generation";
  }
}

function isPricedModel(model: string): model is ModelKey {
  return model in MODEL_PRICING;
}

/**
 * Construye la fila de `ai_usage`. PURO: sin red, sin auth, sin reloj externo
 * más allá del `durationMs` que le pasen. Es lo que ejercitan los tests.
 */
export function buildAiUsageRow(
  input: RecordAiUsageInput & { userId: string },
): AiUsageRow {
  const task = input.task;
  const model = input.model?.trim() || modelForUsageTask(task);
  const { promptTokens, completionTokens, cachedInputTokens } = normalizeUsage(
    input.usage,
  );
  const audioDurationMs = num(input.audioDurationMs) || null;

  // Coste real: por minuto si es voz, por tokens en todo lo demás. Un modelo
  // sin precio en la tabla da 0 — mejor una fila con coste 0 y su `task` que
  // ninguna fila.
  const cost_usd =
    task === "voice_transcription"
      ? computeWhisperCost(audioDurationMs ?? 0)
      : isPricedModel(model)
        ? computeCost(model, promptTokens, completionTokens, cachedInputTokens)
        : 0;

  // Comparación hipotética con el modelo de referencia: solo tiene sentido
  // para generación de texto. Whisper y los embeddings no tienen equivalente.
  const comparable = task !== "voice_transcription" && task !== "embedding";
  const cost_sonnet_usd = comparable
    ? computeCost(COMPARISON_MODEL, promptTokens, completionTokens, cachedInputTokens)
    : null;

  return {
    user_id: input.userId,
    conversation_id: input.conversationId ?? null,
    kind: input.kind ?? kindForUsageTask(task),
    task,
    tool: input.tool ?? null,
    model,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: promptTokens + completionTokens,
    cached_input_tokens: cachedInputTokens,
    audio_duration_ms: audioDurationMs,
    cost_usd,
    cost_sonnet_usd,
    metadata: {
      ...(input.metadata ?? {}),
      ...(input.durationMs != null ? { duration_ms: input.durationMs } : {}),
    },
  };
}

/**
 * True si el error de PostgREST/Postgres dice que una columna no existe
 * (SQLSTATE 42703). Mismo criterio que `lib/athletes/test-visibility.ts`,
 * duplicado aquí para no acoplar el registro de coste al dominio de atletas.
 */
export function isMissingColumnError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42703") return true;
  return /column .*does not exist/i.test(error.message ?? "");
}

/** Quita las columnas que aporta la migración nueva (fallback pre-deploy). */
export function stripNewColumns(row: AiUsageRow): Omit<AiUsageRow, "task" | "tool"> {
  const { task: _task, tool: _tool, ...rest } = row;
  return rest;
}

/**
 * Quita `total_tokens`, que en la BD es una columna GENERADA
 * (`prompt_tokens + completion_tokens`). Postgres RECHAZA el INSERT entero con
 * «cannot insert a non-DEFAULT value into column "total_tokens"» si se manda,
 * así que mandarla no era un detalle cosmético: tumbaba el registro completo.
 *
 * Cazado el 2026-08-14 corriendo el motor del catálogo de verdad por primera
 * vez. Es la SEGUNDA causa, independiente, de que `ai_usage` llevara desde el
 * 2026-07-31 sin una sola fila (la primera es que `recordAiUsage` se rinde sin
 * usuario, que solo afecta a los scripts — ésta afecta también a producción).
 * `buildAiUsageRow` la sigue devolviendo a propósito: es el total que consumen
 * los tests y quien quiera el número sin releer la fila.
 */
export function stripGeneratedColumns<T extends { total_tokens?: number }>(
  row: T,
): Omit<T, "total_tokens"> {
  const { total_tokens: _total, ...rest } = row;
  return rest;
}

// ---------------------------------------------------------------------------
// Impuro: resolución de contexto + INSERT
// ---------------------------------------------------------------------------

/**
 * Lo que costó UNA llamada, devuelto al que la hizo.
 *
 * Hasta el 2026-08-16 `recordAiUsage` escribía el coste en `ai_usage` y lo
 * tiraba: la pantalla del agente de calentamientos tenía que decir "el coste no
 * lo devuelve la action". El número ya estaba calculado aquí — solo faltaba
 * devolverlo. `registrado` distingue "costó esto Y quedó apuntado" de "costó
 * esto pero no se pudo apuntar" (sin usuario, sin cliente, insert fallido):
 * el coste es un hecho de la llamada, el registro es otro paso.
 */
export interface CosteDeLlamada {
  costUsd: number;
  promptTokens: number;
  completionTokens: number;
  model: string;
  /** `true` solo si la fila aterrizó en `ai_usage`. */
  registrado: boolean;
}

/** Coste de una TANDA de llamadas (las propuestas hacen 2-3 en paralelo). */
export interface CosteAgregado {
  costUsd: number;
  promptTokens: number;
  completionTokens: number;
  /** Cuántas llamadas se pudieron medir. */
  llamadas: number;
  /** De ésas, cuántas NO quedaron apuntadas en `ai_usage`. */
  sinRegistrar: number;
  /** Modelos distintos que intervinieron (normalmente uno). */
  modelos: string[];
}

/**
 * Suma los costes de una tanda DICIENDO cuántos venían sin medir.
 *
 * Un `null` en la lista es una llamada cuyo coste no se pudo calcular; se
 * cuenta aparte en vez de sumarse como 0, porque «costó 0» y «no se sabe» no
 * son lo mismo y presentarlos juntos convierte un hueco en un número falso.
 */
export function sumarCostes(
  costes: ReadonlyArray<CosteDeLlamada | null | undefined>,
): CosteAgregado | null {
  const medidos = costes.filter((c): c is CosteDeLlamada => c != null);
  if (medidos.length === 0) return null;
  return {
    costUsd: medidos.reduce((a, c) => a + c.costUsd, 0),
    promptTokens: medidos.reduce((a, c) => a + c.promptTokens, 0),
    completionTokens: medidos.reduce((a, c) => a + c.completionTokens, 0),
    llamadas: medidos.length,
    sinRegistrar: medidos.filter((c) => !c.registrado).length,
    modelos: [...new Set(medidos.map((c) => c.model))],
  };
}

/**
 * Registra una llamada al LLM en `ai_usage` y DEVUELVE su coste. Best-effort:
 * NUNCA lanza, nunca cambia el resultado de la operación que la envuelve, y
 * todos los call sites que ignoran el retorno siguen valiendo tal cual.
 * `null` solo si ni siquiera se pudo calcular (fallo inesperado).
 */
export async function recordAiUsage(
  input: RecordAiUsageInput,
): Promise<CosteDeLlamada | null> {
  try {
    const supabase = input.supabase ?? (await resolveSupabase());
    const userId = supabase ? (input.userId ?? (await resolveUserId(supabase))) : null;

    // El coste se calcula SIEMPRE que haya modelo+tokens: es un hecho de la
    // llamada, exista o no a quién imputarlo. El userId de relleno no sale de
    // esta función cuando no hay usuario: la fila solo se inserta con uno real.
    const row = buildAiUsageRow({ ...input, userId: userId ?? "(sin usuario)" });
    const coste: CosteDeLlamada = {
      costUsd: row.cost_usd,
      promptTokens: row.prompt_tokens,
      completionTokens: row.completion_tokens,
      model: row.model,
      registrado: false,
    };

    if (!supabase || !userId) return coste; // sin usuario no hay a quién imputar el gasto

    // `total_tokens` es GENERADA en la BD: mandarla hace que Postgres rechace
    // el INSERT entero (ver stripGeneratedColumns).
    const insertable = stripGeneratedColumns(row);

    const { error } = await supabase.from("ai_usage").insert(insertable);
    if (!error) return { ...coste, registrado: true };

    // La migración de `task`/`tool` aún no está aplicada: reintentamos sin
    // ellas para no perder el coste (el desglose llegará cuando se aplique).
    if (isMissingColumnError(error)) {
      const { error: retryError } = await supabase
        .from("ai_usage")
        .insert(stripGeneratedColumns(stripNewColumns(row)));
      if (retryError) {
        console.warn("[recordAiUsage] insert (fallback) error:", retryError.message);
        return coste;
      }
      return { ...coste, registrado: true };
    }

    console.warn("[recordAiUsage] insert error:", error.message);
    return coste;
  } catch (err) {
    console.warn(
      "[recordAiUsage] no se pudo registrar el consumo:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

async function resolveSupabase(): Promise<MinimalSupabase | null> {
  try {
    // Import dinámico a propósito: fuera de un request de Next (harnesses de
    // eval) este módulo no se puede cargar, y eso debe degradar a "no
    // registrar", no a romper la generación.
    const { createClient } = await import("@/lib/supabase/server");
    return (await createClient()) as unknown as MinimalSupabase;
  } catch {
    return null;
  }
}

async function resolveUserId(supabase: MinimalSupabase): Promise<string | null> {
  try {
    // `getCurrentUser` está memoizado por request con React.cache, así que
    // preferirlo evita una RPC extra a Supabase Auth cuando ya se resolvió.
    const { getCurrentUser } = await import("@/lib/auth");
    const user = await getCurrentUser();
    if (user?.id) return user.id;
  } catch {
    // Sin contexto de request (o cliente service-role): probamos con el
    // cliente que nos han dado.
  }
  try {
    const { data } = (await supabase.auth?.getUser()) ?? { data: { user: null } };
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}
