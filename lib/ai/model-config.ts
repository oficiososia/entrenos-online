/**
 * Configuración centralizada de modelo IA por tarea.
 *
 * DESDE EL 14-DIC-2026 TODO VA CON CLAUDE (decisión del dueño), salvo los
 * EMBEDDINGS del RAG (`lib/knowledge/embedder.ts`, `text-embedding-3-small`)
 * y la transcripción de voz (`lib/ai/voice.ts`, Whisper), que siguen en
 * OpenAI: Anthropic no tiene ni embeddings ni voz a texto.
 *
 * Modelo por GAMA, sin medir (decisión del dueño), con el de antes en cada
 * entrada para poder volver:
 * - **claude-opus-5-5**: lo que iba a gpt-5 / gpt-5.6-terra / gpt-5.6-sol
 *   (chat con tools, generación de sesiones, resúmenes de temporada…).
 * - **claude-sonnet-5-5**: lo de gpt-5-mini (salida estructurada acotada).
 * - **claude-haiku-5-5**: lo de gpt-5-nano y gpt-4.1-mini (mecánico/latencia).
 *
 * Y el ESFUERZO por tarea (`esfuerzo`): en Opus y Sonnet 5.5 el pensamiento
 * no se apaga y el esfuerzo es el mando de latencia y coste; el defecto de la
 * API es `medium` en Opus/Haiku y `high` en Sonnet, así que va SIEMPRE
 * explícito. Lo mete `lib/ai/ajustes-de-claude.ts` (con `fallbacks`, la caché
 * del sistema y el «pensamiento preservado»); un call site puede pisarlo con
 * `providerOptions.anthropic.effort`.
 *
 * Para cambiar el modelo de una tarea, edita el mapping abajo y se aplica
 * en todos los call sites automáticamente. Volver a OpenAI una tarea es
 * `{ provider: "openai", modelId: "<el de antes>" }` (sigue en `ModelId` y en
 * `MODEL_PRICING`); OJO al volver: el esfuerzo del call site va en
 * `providerOptions.anthropic`, y OpenAI no lo lee.
 *
 * Por qué por el AI SDK (`@ai-sdk/anthropic`) y no por el SDK oficial: el
 * copiloto es `streamText` + `useChat` + herramientas zod, y los generadores
 * son `generateObject`; el proveedor 3.x de esta versión del AI SDK conoce los
 * tres modelos 5.5 (esfuerzo, pensamiento adaptativo, salida estructurada por
 * `output_config.format` en vez de `tool_choice` forzado —que da 400 en Opus y
 * Sonnet 5.5—, `fallbacks`, caché) y quita `temperature`/`top_p`. La ÚNICA
 * tarea por el SDK OFICIAL (`@anthropic-ai/sdk`, `lib/ai/claude.ts`) es
 * «Preparar carrera» (`race_report_prose`, `via: "sdk-oficial"`): su código es
 * el ORIGEN de un espejo en Nexo (`entrenos-atleta/lib/ai/claude.ts`,
 * `npm run espejo:check`), y retirarlo aquí rompería ese espejo. Esa tarea no
 * tiene `LanguageModel`: su modelo se lee con `claudeModelFor(task)`.
 */

import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import { wrapLanguageModel } from "ai";

import { middlewareDeClaude, type ClaudeModelId, type EsfuerzoClaude } from "@/lib/ai/ajustes-de-claude";

export type { ClaudeModelId, EsfuerzoClaude } from "@/lib/ai/ajustes-de-claude";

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
  /** Componer las casillas de una celda del catálogo: forma libre anclada en sus peldaños. */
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
  | "message_draft"
  /**
   * Resumir UNA temporada PASADA de TrainingPeaks (lo planificado del corpus)
   * en bloques, competiciones y progresiones, cada afirmación con sus semanas
   * (lib/ai/resumen-temporada-historica.ts). NO es `season_brief_interpretation`:
   * aquel traduce el relato del coach sobre un plan FUTURO.
   */
  | "season_history_summary"
  /**
   * «Pide un entreno»: proponer UNA sesión (y en la semana 1 de un bloque, su
   * escalera) cuando en su biblioteca no hay nada que encaje
   * (lib/ai/pedido-de-entreno.ts). Poco anclada a propósito: el prompt lleva
   * su notación, no sus peldaños.
   */
  | "workout_request"
  /**
   * «Revisar con IA» en «Duplicar semana» con «Progresar» del plan del grupo:
   * el código propone la N+1 y el modelo la corrige con su doctrina
   * (lib/ai/progresion-semana-modelo.ts; el prompt, el del banco,
   * lib/ai/progresion-semana-prompt.ts). A petición, nunca en cada refresco.
   */
  | "week_progression_review"
  /**
   * La prosa del informe «Preparar carrera» en la regeneración de D-7 (cron,
   * lib/preparacion-carrera/regenerar-d7.ts): párrafos cortos con marcadores
   * encima de cifras por reglas. La primera versión la escribe Nexo
   * (`entrenos-atleta/lib/ai/modelos.ts`, misma elección de modelo). Con
   * Claude por el SDK oficial (`lib/ai/claude.ts`); la guía en PDF
   * (`scripts/guia-carrera/generar.ts --con-ia`) usa el mismo modelo.
   */
  | "race_report_prose";

/**
 * Proveedores. Los dos van por el AI SDK (`resolveModel`). «Preparar carrera»
 * va además por el SDK oficial de Anthropic (`via: "sdk-oficial"`).
 */
export type ModelProvider = "openai" | "anthropic";

/** Los modelos de OpenAI que la app usaba hasta el 14-dic-2026 (para volver, y los A/B de `scripts/eval`). */
export type OpenAIModelId =
  | "gpt-5"
  | "gpt-5-mini"
  | "gpt-5-nano"
  // Frontera GPT-5.6 (jul 2026). Candidato del A/B de contenido
  // (scripts/eval/swim-model-ab.ts (archivo 2026-10-11-scripts-versionados), dump-generations.ts).
  | "gpt-5.6-sol"
  // Sin razonamiento: «Pide un entreno» (16-oct-2026), medido 1,2 s y 12/12
  // a la primera frente a 5-6 s de gpt-5-mini (engram ai/workout-request-latencia).
  | "gpt-4.1-mini"
  // Nivel intermedio de la misma frontera ($2/$12 por M). Elegido por el
  // entrenador para el generador de contenido del catálogo.
  | "gpt-5.6-terra"
  // Gama pequeña de la frontera GPT-6 ($0,10/$0,50 por M).
  | "gpt-6-luna";

/**
 * Catálogo tipado de modelos candidatos. Union cerrada para que
 * `modelFor(task, { override })` no acepte strings arbitrarios.
 */
export type ModelId = ClaudeModelId | OpenAIModelId;

/** El proveedor de un modelo, por su id (`claude-…` es Anthropic). */
export function proveedorDe(modelId: string): ModelProvider {
  return modelId.startsWith("claude-") ? "anthropic" : "openai";
}

/** La clave de `MODEL_PRICING` / `ai_usage` de un modelo: `<proveedor>/<id>`. */
export function claveDeModelo(modelId: string): string {
  return `${proveedorDe(modelId)}/${modelId}`;
}

/**
 * Despacha un `(provider, modelId)` al proveedor del AI SDK. Punto único de
 * indirección: cambiar de proveedor para una tarea es cambiar el `provider`
 * en el mapping de abajo, no tocar call sites. Claude va envuelto en los
 * ajustes de la tarea (`lib/ai/ajustes-de-claude.ts`); sin ajustes (un
 * `override` de un A/B), en el esfuerzo `medium` y sin caché.
 */
export function resolveModel(
  provider: ModelProvider,
  modelId: ModelId,
  ajustes?: { esfuerzo: EsfuerzoClaude; cachearSistema?: boolean; cachearConversacion?: boolean },
) {
  switch (provider) {
    case "openai":
      return openai(modelId);
    case "anthropic":
      return wrapLanguageModel({
        model: anthropic(modelId),
        middleware: middlewareDeClaude({ modelId: modelId as ClaudeModelId, esfuerzo: "medium", ...ajustes }),
      });
    default:
      throw new Error(`Proveedor de modelo desconocido: ${provider as string}`);
  }
}

/**
 * Un modelo por su id, con el proveedor que le toca (los `opts.modelId` de los
 * arneses de A/B: `claude-…` va a Anthropic, el resto a OpenAI).
 */
export function modeloPorId(modelId: string) {
  return resolveModel(proveedorDe(modelId), modelId as ModelId);
}

/** Entrada del mapping tarea → (proveedor, modelo). */
type TaskModelSpec =
  | { provider: "openai"; modelId: OpenAIModelId }
  | {
      provider: "anthropic";
      modelId: ClaudeModelId;
      /** El `effort` de la tarea (ver cabecera). */
      esfuerzo: EsfuerzoClaude;
      /** Caché de prompt en el sistema: solo donde el mismo sistema se repite. */
      cachearSistema?: boolean;
      /** Además, caché hasta el último mensaje (bucle de herramientas del chat). */
      cachearConversacion?: boolean;
      /** Va por el SDK oficial (`lib/ai/claude.ts`), no por el AI SDK. */
      via?: "sdk-oficial";
    };

/**
 * Mapping tarea → (proveedor, modelo). Única fuente de verdad: de aquí se
 * derivan tanto `MODEL_FOR_TASK` (instancias `LanguageModel` para el AI SDK)
 * como `MODEL_KEY_FOR_TASK` en `pricing.ts`, para que no diverjan al cambiar
 * de proveedor.
 */
const TASK_MODEL_SPEC = {
  // ─── Opus 5.5 (antes gpt-5): tareas complejas con razonamiento ─────
  // Antes: gpt-5 con `reasoningEffort: "minimal"` en la ruta (latencia del
  // chat). Opus no apaga el pensamiento: `low` es lo más cerca. Caché del
  // sistema Y de la conversación: cada paso del bucle de herramientas reenvía
  // sistema + herramientas + historial, y lo lee de caché (0,20 $/M en vez de 4).
  chat: { provider: "anthropic", modelId: "claude-opus-5-5", esfuerzo: "low", cachearSistema: true, cachearConversacion: true },
  // A/B (scripts/eval/swim-model-ab.ts (archivo 2026-10-11-scripts-versionados)): gpt-5 >> gpt-5-mini para sesiones de
  // natación — más variedad y sofisticación (rampas de activación reales, no el
  // priming enlatado) y MÁS FIABLE (gpt-5-mini soltaba sesiones sin serie
  // principal). Latencia comparable (~60-70 s). Vale el coste extra por calidad.
  // Antes: gpt-5. Esfuerzo `low` y NO `high`: medido el 30-oct con gpt-5, el
  // razonamiento `low` llevaba cada llamada a 50-139 s y no cabía en el
  // presupuesto de 90 s de la sesión (`SWIM_SESSION_BUDGET_MS`); se dejó en
  // `minimal` (5-9 s). Opus no tiene `minimal`: `low` es lo más cerca. Si la
  // latencia de Opus aguanta, éste es el dial de calidad.
  swim_session: { provider: "anthropic", modelId: "claude-opus-5-5", esfuerzo: "low", cachearSistema: true },
  // Resumen de una temporada PASADA (corpus histórico, F4 del importador de
  // TP). gpt-5 y no mini porque es la tarea más «de entrenador» de la app:
  // leer ~550 filas en SU notación (que cambia entre temporadas) y deducir
  // dónde empieza y acaba cada bloque sin que nadie lo haya escrito — y el
  // resultado se guarda y lo leen él y el copiloto durante años. Es UNA
  // llamada por temporada y una sola vez (≈0,05-0,20 $, propuesta §5.9): el
  // ahorro de mini no compensa un resumen peor que hay que regenerar.
  // Esfuerzo de razonamiento BAJO (`RESUMEN_GUARDAS`, en el módulo): las
  // reglas de lectura van escritas en el prompt (lib/corpus/reglas-de-lectura.ts),
  // así que el modelo no tiene que descubrirlas, y el razonamiento cuenta
  // dentro del tope de salida — medio o alto es justo el camino por el que
  // dos llamadas devolvieron CERO caracteres. El A/B sin ejecutar
  // (scripts/eval/resumen-temporada-ab.ts) compara gpt-5 con gpt-5-mini y
  // `--esfuerzo medium` antes del lote de 20-90 temporadas.
  // Antes: gpt-5 (con `reasoningEffort: "low"`, `RESUMEN_GUARDAS`, que ahora
  // es `effort: "low"`: el pensamiento cuenta dentro del tope de salida).
  season_history_summary: { provider: "anthropic", modelId: "claude-opus-5-5", esfuerzo: "low" },

  // ─── Opus 5.5 (antes gpt-5.6-terra): casillas y revisión ───────────
  // *«Pero es IA y tiene que ser un buen modelo.»* (él, 2026-08-21), sobre el
  // generador de casillas. Estaba en `gpt-5-mini` —con su propio comentario
  // diciendo «más exigente → modelo grande», que era falso— y con la forma
  // ATADA por el prompt. Soltada la forma, se midieron los tres candidatos
  // sobre la misma columna de su natación·Z6·mantenimiento·N10, en holdout
  // (las anclas salen de sus peldaños 1-5 y se generan las 9 casillas):
  //
  // | modelo        | sin violación | de su familia | piezas | bloques | $/columna |
  // |---------------|--------------:|--------------:|-------:|--------:|----------:|
  // | gpt-5-mini    |          100% |          100% |   2,00 |    1,44 |    $0,023 |
  // | gpt-5         |          100% |          100% |   2,00 |    1,78 |    $0,137 |
  // | gpt-5.6-terra |      **100%** |      **100%** | **2,22** | **2,33** | **$0,047** |
  //
  // (Él escribe 2,00 piezas y 1,60 bloques en esa celda; la rejilla escribía
  // 1,56 y 1,00. El generador ATADO que había: 22% sin violación, 1,00 piezas,
  // 100% de casillas planas.)
  //
  // Terra gana en riqueza y empata en lo innegociable por **un tercio** del
  // precio de gpt-5 —gasta ~3.500 tokens de salida contra 13.400—, y ya era el
  // modelo de 26 de los 28 eventos de esta tarea registrados en `ai_usage`.
  //
  // SIN LLAMANTE desde el 2026-10-15: el generador de casillas y su arnés
  // (`liston-generador.ts`) se retiraron con la matriz aritmética. La entrada
  // se queda porque `ai_usage` tiene filas con esta tarea y su etiqueta las pinta.
  //
  // Lo que NO cierra esta medida: es UNA columna de UNA celda, una tirada por
  // modelo. Y ojo con leer el 2,33 de bloques como «terra se pasa»: los cinco
  // peldaños que vio de ancla encadenan 2,20 de media, así que copió lo que le
  // enseñaron. Sobre la celda ENTERA él escribe 1,60 — cuántos bloques lleva
  // cada casilla lo elige el entrenador por celda
  // (`ParametrosLibres.bloquesPorCasilla`), y ése es el mando para ajustarlo.
  // Antes: gpt-5.6-terra. Sin llamante (ver arriba).
  workout_ladder: { provider: "anthropic", modelId: "claude-opus-5-5", esfuerzo: "medium" },
  // «Revisar con IA» de la progresión de la semana del grupo (2-nov-2026).
  // Decisión del entrenador POR GAMA, no por marca: en el banco
  // (scripts/eval/progresion-semana-bucle.ts, juez ciego «¿lo aceptaría él?»
  // 0-10) el código solo saca 5,0; código + un modelo de GAMA MEDIA, 6,3
  // (2,0 retoques por semana frente a 2,9); su semana real, 6,6. El de gama
  // pequeña no mejoraba al código (más saltos sobre el techo). Terra es la
  // gama media de esta frontera y la que ya se paga aquí; el prompt ronda
  // 8-10k tokens (bajo el tramo de contexto largo).
  // Antes: gpt-5.6-terra sin razonamiento (`RAZONAMIENTO_DE_LA_REVISION`
  // "none"): `low`, lo más cerca en Opus.
  // MEDIDO el 14-dic-2026 (banco v2 de PRUEBA, 19 casos, duelo ciego con el
  // juez Opus 5.5 de `claude-banco-progresion.ts`): Sonnet 5.5 `medium` pierde
  // 6-13 frente a Opus `low` (nota 6,21 frente a 7,00; IMPACTO 1-5), con p50
  // 23,5 s frente a 26,4 s, p95 46,7 s frente a 34,5 s y 0,053 $ frente a
  // 0,098 $ por semana. La calidad baja de forma apreciable: se queda Opus.
  // Para volver a probarlo (y `RAZONAMIENTO_DE_LA_REVISION` a "medium": el
  // call site pisa el esfuerzo de aquí):
  //   week_progression_review: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
  week_progression_review: { provider: "anthropic", modelId: "claude-opus-5-5", esfuerzo: "low" },

  // ─── Sonnet 5.5 (antes gpt-5-mini): structured output acotado ──────
  // Todas antes: gpt-5-mini. Sonnet 5.5 tiene `high` por defecto; se fija
  // `medium` para la salida estructurada acotada, `high` para GENERAR
  // entrenos de la semana y `low` para lo que solo explica o extrae.
  methodology_suggestion: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
  mesocycle_refinement: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
  week_generation: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "high", cachearSistema: true },
  workout_modify: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
  workout_variation: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium", cachearSistema: true },
  workout_explain: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "low" },
  conversational_draft_extraction: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "low" },
  period_objective_interpretation: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
  season_brief_interpretation: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "medium" },
  // Borrador de mensaje: salida CORTA (3-4 frases) con contexto acotado, y el
  // coach la edita antes de enviar — el listón es "punto de partida útil", no
  // "texto final". `gpt-5` sería pagar precio de razonamiento profundo por un
  // párrafo. Si los borradores salen sosos, esto es lo que hay que subir.
  // Antes: gpt-5-mini.
  message_draft: { provider: "anthropic", modelId: "claude-sonnet-5-5", esfuerzo: "low" },
  // «Pide un entreno» (16-oct-2026). Él pidió «gpt 5.5 mini», que NO está en
  // `ModelId`; se empezó con gpt-5-mini y tardaba 13-21 s (casi todo
  // razonamiento). Medido el 16-oct: gpt-4.1-mini, sin razonamiento y
  // escribiendo solo la principal, 1,2 s y 12/12 a la primera. Cambiar de
  // modelo es cambiar ESTA línea (y darlo de alta en `ModelId` y `MODEL_PRICING`).
  // Antes: gpt-4.1-mini (SIN razonamiento, por latencia). Haiku 5.5 piensa
  // por defecto: `low` lo acorta (y en lo simple lo salta); el tope de salida
  // de `GUARDAS_DEL_PEDIDO` se subió porque el pensamiento cuenta dentro.
  workout_request: { provider: "anthropic", modelId: "claude-haiku-5-5", esfuerzo: "low" },

  // ─── Haiku 5.5 (antes gpt-5-nano): parsing y tareas mecánicas ──────
  // Antes: gpt-5-nano.
  workout_parse: { provider: "anthropic", modelId: "claude-haiku-5-5", esfuerzo: "low" },

  // ─── Claude: prosa corta con marcadores (Preparar carrera) ─────────
  // Decisión del dueño (28-nov-2026): la prueba del sistema va con Claude, no
  // con OpenAI, por el SDK oficial (`lib/ai/claude.ts`). La IA no pone
  // ninguna cifra (las pone el código, marcadores `{{…}}`) y un validador
  // rechaza lo que no cumpla. El mismo modelo que Nexo para la primera
  // versión (`entrenos-atleta/lib/ai/modelos.ts`, `CLAUDE_DE_PREPARAR_CARRERA`),
  // así la D-7 suena igual que el original: si cambia allí, que cambie aquí.
  // Cambiar de modelo es ESTA línea (sonnet o haiku 5.5, ya en `MODEL_PRICING`).
  race_report_prose: { provider: "anthropic", modelId: "claude-opus-5-5", esfuerzo: "medium", via: "sdk-oficial" },
} as const satisfies Record<AiTask, TaskModelSpec>;

/** Las tareas que van con Claude por el SDK OFICIAL (no tienen `LanguageModel`). */
export type SdkOficialTask = {
  [K in AiTask]: (typeof TASK_MODEL_SPEC)[K] extends { via: "sdk-oficial" } ? K : never;
}[AiTask];

/** Las tareas que van por el AI SDK. */
export type AiSdkTask = Exclude<AiTask, SdkOficialTask>;

/** El modelo de Claude de una tarea que va por el SDK oficial (`lib/ai/claude.ts`). */
export function claudeModelFor(task: SdkOficialTask): ClaudeModelId {
  return TASK_MODEL_SPEC[task].modelId;
}

/**
 * El id del modelo de una tarea, vaya por la vía que vaya. Para DEJAR
 * CONSTANCIA de con qué se generó algo (la retroalimentación del entrenador,
 * `lib/ai/retroalimentacion/`), no para llamarlo.
 */
export function idDelModeloDe(task: AiTask): string {
  return TASK_MODEL_SPEC[task].modelId;
}

/** El esfuerzo de una tarea que va por el SDK oficial (lo manda ella en `output_config.effort`). */
export function claudeEsfuerzoFor(task: SdkOficialTask): EsfuerzoClaude {
  return TASK_MODEL_SPEC[task].esfuerzo;
}

/** El `LanguageModel` de una entrada del mapping (Claude, con los ajustes de su tarea). */
function modeloDeLaEntrada(spec: TaskModelSpec) {
  if (spec.provider === "openai") return resolveModel("openai", spec.modelId);
  return resolveModel("anthropic", spec.modelId, {
    esfuerzo: spec.esfuerzo,
    cachearSistema: spec.cachearSistema,
    cachearConversacion: spec.cachearConversacion,
  });
}

/**
 * Modelo Vercel AI SDK por tarea. Usado por los endpoints. Solo las tareas
 * del AI SDK: las del SDK oficial no tienen `LanguageModel` (`claudeModelFor`).
 *
 * El parámetro de retorno tiene el tipo de `resolveModel(...)` para que se
 * pueda pasar directo a `generateObject`, `streamObject`, `streamText`.
 */
export const MODEL_FOR_TASK = Object.fromEntries(
  (Object.entries(TASK_MODEL_SPEC) as [AiTask, TaskModelSpec][]).flatMap(([task, spec]) =>
    spec.provider === "anthropic" && spec.via === "sdk-oficial" ? [] : [[task, modeloDeLaEntrada(spec)]],
  ),
) as Record<AiSdkTask, ReturnType<typeof resolveModel>>;

/**
 * Devuelve el modelo a usar para una tarea concreta.
 *
 * `opts.override` permite forzar un modelo distinto del default de la tarea
 * (base de los A/B, ver plan-implementacion.md Fase 0); el proveedor sale del
 * id (`claude-…` → Anthropic). Sin `override`, el modelo de la tarea con sus
 * ajustes.
 */
export function modelFor(task: AiSdkTask, opts?: { override?: ModelId }) {
  if (opts?.override) return modeloPorId(opts.override);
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
