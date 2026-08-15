/**
 * Configuración centralizada de modelo IA por tarea.
 *
 * Criterios de selección:
 * - **gpt-5**: razonamiento profundo + multi-step (chat conversacional con tools).
 * - **gpt-5-mini**: structured output con constraints acotados (la mayoría).
 * - **gpt-5-nano**: parsing simple / tareas mecánicas.
 *
 * Para cambiar el modelo de una tarea, edita el mapping abajo y se aplica
 * en todos los call sites automáticamente.
 *
 * Indirección de proveedor (Fase 0, ver docs/specs/copiloto-individualizacion/
 * plan-implementacion.md §2): todos los modelos se resuelven a través de
 * `resolveModel(provider, modelId)`, para que migrar una tarea a otro
 * proveedor sea un cambio de config (catálogo `ModelId` + mapping), no un
 * grep por el repo. V1 solo tiene proveedor "openai" cableado; el hueco para
 * "anthropic" queda documentado abajo (sin instalar `@ai-sdk/anthropic` aún).
 */

import { openai } from "@ai-sdk/openai";

export type AiTask =
  /** Chat conversacional del coach con tools (tools.ts, chat/route.ts). */
  | "chat"
  /** Sugerir 1 de 6 metodologías + alternativas para un atleta. */
  | "methodology_suggestion"
  /** Refinar la propuesta determinista de mesociclos. */
  | "mesocycle_refinement"
  /** Diseñar 5-7 entrenos para un microciclo respetando metodología. */
  | "week_generation"
  /** Parsear texto libre de un coach a estructura JSON de workout. */
  | "workout_parse"
  /** Modificar la estructura de un workout existente. */
  | "workout_modify"
  /** Generar una variación de un workout (escalado por nivel, columna). */
  | "workout_variation"
  /** Generar la escalera de peldaños de una celda (más exigente → modelo grande). */
  | "workout_ladder"
  /** Generar una sesión COMPLETA y variada de natación (estilo OpenSwim). */
  | "swim_session"
  /** Explicar un workout al atleta en lenguaje claro. */
  | "workout_explain"
  /** Extraer parche estructurado sobre el borrador de alta conversacional. */
  | "conversational_draft_extraction"
  /** Interpretar el objetivo de periodo en texto libre (set_period_objective, Fase 5) a delta de zona + rationale citado. */
  | "period_objective_interpretation"
  /** "Cuéntame la temporada": traducir el relato del coach a una propuesta estructurada sobre los bloques existentes (lib/ai/season-brief.ts). */
  | "season_brief_interpretation"
  /** Redactar un BORRADOR de respuesta al atleta desde su contexto (lib/ai/messages/draft.ts). */
  | "message_draft";

/**
 * Proveedores soportados por `resolveModel`. Solo "openai" está cableado en
 * V1; "anthropic" es el hueco para el A/B/migración de V2 (no instalar
 * `@ai-sdk/anthropic` todavía, ver plan-implementacion.md Fase 0).
 */
export type ModelProvider = "openai" | "anthropic";

/**
 * Catálogo tipado de modelos candidatos. Union cerrada para que
 * `modelFor(task, { override })` no acepte strings arbitrarios.
 */
export type ModelId =
  | "gpt-5"
  | "gpt-5-mini"
  | "gpt-5-nano"
  // Frontera GPT-5.6 (jul 2026). Candidato del A/B de contenido
  // (scripts/eval/swim-model-ab.ts, dump-generations.ts). NO es default de
  // ninguna tarea: promocionarlo = cambiar el modelId en TASK_MODEL_SPEC.
  | "gpt-5.6-sol"
  // Nivel intermedio de la misma frontera ($2/$12 por M, ~6x más barato que
  // Sol y solo ~60% por encima de gpt-5). Elegido por el entrenador para el
  // generador de contenido del catálogo. OJO: por encima del tramo de
  // contexto corto sube a $4/$18 — los prompts del catálogo rondan los 5k
  // tokens, muy por debajo de ese umbral.
  | "gpt-5.6-terra";

/**
 * Despacha un `(provider, modelId)` al SDK del proveedor correspondiente.
 * Punto único de indirección: cambiar de proveedor para una tarea es
 * cambiar el `provider` aquí (o en el mapping de abajo), no tocar call sites.
 */
export function resolveModel(provider: ModelProvider, modelId: ModelId) {
  switch (provider) {
    case "openai":
      return openai(modelId);
    case "anthropic":
      // TODO(V2): cablear `@ai-sdk/anthropic` cuando el A/B lo justifique
      // (ver plan-implementacion.md §2, "V2: habilitar A/B real"). No
      // instalar la dependencia todavía.
      throw new Error(
        `Proveedor "anthropic" aún no está cableado (V2). Modelo solicitado: ${modelId}`,
      );
    default:
      throw new Error(`Proveedor de modelo desconocido: ${provider as string}`);
  }
}

/** Entrada del mapping tarea → (proveedor, modelo). */
interface TaskModelSpec {
  provider: ModelProvider;
  modelId: ModelId;
}

/**
 * Mapping tarea → (proveedor, modelo). Única fuente de verdad: de aquí se
 * derivan tanto `MODEL_FOR_TASK` (instancias `LanguageModel` para el AI SDK)
 * como `MODEL_KEY_FOR_TASK` en `pricing.ts`, para que no diverjan al cambiar
 * de proveedor.
 */
const TASK_MODEL_SPEC = {
  // ─── gpt-5: tareas complejas con razonamiento ──────────────────────
  chat: { provider: "openai", modelId: "gpt-5" },
  // A/B (scripts/eval/swim-model-ab.ts): gpt-5 >> gpt-5-mini para sesiones de
  // natación — más variedad y sofisticación (rampas de activación reales, no el
  // priming enlatado) y MÁS FIABLE (gpt-5-mini soltaba sesiones sin serie
  // principal). Latencia comparable (~60-70 s). Vale el coste extra por calidad.
  swim_session: { provider: "openai", modelId: "gpt-5" },

  // ─── gpt-5-mini: structured output con constraints ─────────────────
  methodology_suggestion: { provider: "openai", modelId: "gpt-5-mini" },
  workout_ladder: { provider: "openai", modelId: "gpt-5-mini" },
  mesocycle_refinement: { provider: "openai", modelId: "gpt-5-mini" },
  week_generation: { provider: "openai", modelId: "gpt-5-mini" },
  workout_modify: { provider: "openai", modelId: "gpt-5-mini" },
  workout_variation: { provider: "openai", modelId: "gpt-5-mini" },
  workout_explain: { provider: "openai", modelId: "gpt-5-mini" },
  conversational_draft_extraction: { provider: "openai", modelId: "gpt-5-mini" },
  period_objective_interpretation: { provider: "openai", modelId: "gpt-5-mini" },
  season_brief_interpretation: { provider: "openai", modelId: "gpt-5-mini" },
  // Borrador de mensaje: salida CORTA (3-4 frases) con contexto acotado, y el
  // coach la edita antes de enviar — el listón es "punto de partida útil", no
  // "texto final". `gpt-5` sería pagar precio de razonamiento profundo por un
  // párrafo. Si los borradores salen sosos, esto es lo que hay que subir.
  message_draft: { provider: "openai", modelId: "gpt-5-mini" },

  // ─── gpt-5-nano: parsing y tareas mecánicas ────────────────────────
  workout_parse: { provider: "openai", modelId: "gpt-5-nano" },
} as const satisfies Record<AiTask, TaskModelSpec>;

/**
 * Modelo Vercel AI SDK por tarea. Usado por los endpoints.
 *
 * El parámetro de retorno tiene el tipo de `resolveModel(...)` para que se
 * pueda pasar directo a `generateObject`, `streamObject`, `streamText`.
 */
export const MODEL_FOR_TASK = Object.fromEntries(
  (Object.entries(TASK_MODEL_SPEC) as [AiTask, TaskModelSpec][]).map(
    ([task, spec]) => [task, resolveModel(spec.provider, spec.modelId)],
  ),
) as Record<AiTask, ReturnType<typeof resolveModel>>;

/**
 * Devuelve el modelo a usar para una tarea concreta.
 *
 * `opts.override` permite forzar un modelo distinto del default de la tarea
 * (base del A/B de V2, ver plan-implementacion.md Fase 0). Sin `override`,
 * el comportamiento es idéntico al de antes de la indirección.
 */
export function modelFor(task: AiTask, opts?: { override?: ModelId }) {
  if (opts?.override) {
    const spec = TASK_MODEL_SPEC[task];
    return resolveModel(spec.provider, opts.override);
  }
  return MODEL_FOR_TASK[task];
}

/**
 * Mapping de la tarea a la clave usada en `pricing.ts` para tracking de
 * costes. Derivado del mismo `TASK_MODEL_SPEC` que `MODEL_FOR_TASK` para que
 * ambos no puedan divergir al cambiar de proveedor/modelo.
 */
export const MODEL_KEY_FOR_TASK: Record<AiTask, string> = Object.fromEntries(
  (Object.entries(TASK_MODEL_SPEC) as [AiTask, TaskModelSpec][]).map(
    ([task, spec]) => [task, `${spec.provider}/${spec.modelId}`],
  ),
) as Record<AiTask, string>;
