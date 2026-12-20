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
 * grep por el repo. Por el AI SDK solo va "openai". "anthropic" va por el SDK
 * OFICIAL `@anthropic-ai/sdk` (`lib/ai/claude.ts`), no por un adaptador del
 * AI SDK: hoy solo «Preparar carrera» (`race_report_prose`, decisión del
 * dueño del 28-nov-2026). Esas tareas no tienen `LanguageModel`: su modelo se
 * lee con `claudeModelFor(task)`.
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
  /**
   * "Cuéntame la temporada": traducía el relato del coach a una propuesta sobre
   * los bloques. SIN LLAMANTE desde el 20-dic-2026 (la limpieza de la
   * periodización la borró: lo cubre el copiloto). La entrada se queda porque
   * `ai_usage` tiene filas con esta tarea y su etiqueta las pinta.
   */
  | "season_brief_interpretation"
  /** Redactar un BORRADOR de respuesta al atleta desde su contexto (lib/ai/messages/draft.ts). */
  | "message_draft"
  /**
   * Resumir UNA temporada PASADA de TrainingPeaks (lo planificado del corpus)
   * en bloques, competiciones y progresiones, cada afirmación con sus semanas
   * (lib/ai/resumen-temporada-historica.ts). NO es `season_brief_interpretation`
   * (ya sin llamante): aquel traducía el relato del coach sobre un plan FUTURO.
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
 * Proveedores. "openai" va por el AI SDK (`resolveModel`); "anthropic", por
 * el SDK oficial (`lib/ai/claude.ts`, `claudeModelFor`), nunca por el AI SDK.
 */
export type ModelProvider = "openai" | "anthropic";

/**
 * Los modelos de Claude que la app sabe pagar (`MODEL_PRICING`). Pasar de
 * `claude-opus-5-5` a `claude-sonnet-5-5` o `claude-haiku-5-5` es cambiar el
 * `modelId` de la tarea en `TASK_MODEL_SPEC`: los tres aceptan lo que se les
 * manda (pensamiento adaptativo, `effort`, salida estructurada).
 */
export type ClaudeModelId = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";

/**
 * Catálogo tipado de modelos candidatos. Union cerrada para que
 * `modelFor(task, { override })` no acepte strings arbitrarios.
 */
export type ModelId =
  | "gpt-5"
  | "gpt-5-mini"
  | "gpt-5-nano"
  // Frontera GPT-5.6 (jul 2026). Candidato del A/B de contenido
  // (scripts/eval/swim-model-ab.ts (archivo 2026-10-11-scripts-versionados), dump-generations.ts). NO es default de
  // ninguna tarea: promocionarlo = cambiar el modelId en TASK_MODEL_SPEC.
  | "gpt-5.6-sol"
  // Sin razonamiento: «Pide un entreno» (16-oct-2026), medido 1,2 s y 12/12
  // a la primera frente a 5-6 s de gpt-5-mini (engram ai/workout-request-latencia).
  | "gpt-4.1-mini"
  // Nivel intermedio de la misma frontera ($2/$12 por M, ~6x más barato que
  // Sol y solo ~60% por encima de gpt-5). Elegido por el entrenador para el
  // generador de contenido del catálogo. OJO: por encima del tramo de
  // contexto corto sube a $4/$18 — los prompts del catálogo rondan los 5k
  // tokens, muy por debajo de ese umbral.
  | "gpt-5.6-terra"
  // Gama pequeña de la frontera GPT-6 ($0,10/$0,50 por M): la prosa del
  // informe de carrera (Nexo la usa también para su buscador libre).
  | "gpt-6-luna";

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
      // Claude va por el SDK oficial (`lib/ai/claude.ts`, `claudeModelFor`),
      // no por un adaptador del AI SDK: no hay `LanguageModel` que devolver.
      throw new Error(
        `Proveedor "anthropic": va por el SDK oficial (lib/ai/claude.ts), no por el AI SDK. Modelo solicitado: ${modelId}`,
      );
    default:
      throw new Error(`Proveedor de modelo desconocido: ${provider as string}`);
  }
}

/** Entrada del mapping tarea → (proveedor, modelo). */
type TaskModelSpec =
  | { provider: "openai"; modelId: ModelId }
  | { provider: "anthropic"; modelId: ClaudeModelId };

/**
 * Mapping tarea → (proveedor, modelo). Única fuente de verdad: de aquí se
 * derivan tanto `MODEL_FOR_TASK` (instancias `LanguageModel` para el AI SDK)
 * como `MODEL_KEY_FOR_TASK` en `pricing.ts`, para que no diverjan al cambiar
 * de proveedor.
 */
const TASK_MODEL_SPEC = {
  // ─── gpt-5: tareas complejas con razonamiento ──────────────────────
  chat: { provider: "openai", modelId: "gpt-5" },
  // A/B (scripts/eval/swim-model-ab.ts (archivo 2026-10-11-scripts-versionados)): gpt-5 >> gpt-5-mini para sesiones de
  // natación — más variedad y sofisticación (rampas de activación reales, no el
  // priming enlatado) y MÁS FIABLE (gpt-5-mini soltaba sesiones sin serie
  // principal). Latencia comparable (~60-70 s). Vale el coste extra por calidad.
  swim_session: { provider: "openai", modelId: "gpt-5" },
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
  season_history_summary: { provider: "openai", modelId: "gpt-5" },

  // ─── gpt-5.6-terra: componer casillas del catálogo ─────────────────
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
  workout_ladder: { provider: "openai", modelId: "gpt-5.6-terra" },
  // «Revisar con IA» de la progresión de la semana del grupo (2-nov-2026).
  // Decisión del entrenador POR GAMA, no por marca: en el banco
  // (scripts/eval/progresion-semana-bucle.ts, juez ciego «¿lo aceptaría él?»
  // 0-10) el código solo saca 5,0; código + un modelo de GAMA MEDIA, 6,3
  // (2,0 retoques por semana frente a 2,9); su semana real, 6,6. El de gama
  // pequeña no mejoraba al código (más saltos sobre el techo). Terra es la
  // gama media de esta frontera y la que ya se paga aquí; el prompt ronda
  // 8-10k tokens (bajo el tramo de contexto largo).
  week_progression_review: { provider: "openai", modelId: "gpt-5.6-terra" },

  // ─── gpt-5-mini: structured output con constraints ─────────────────
  methodology_suggestion: { provider: "openai", modelId: "gpt-5-mini" },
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
  // «Pide un entreno» (16-oct-2026). Él pidió «gpt 5.5 mini», que NO está en
  // `ModelId`; se empezó con gpt-5-mini y tardaba 13-21 s (casi todo
  // razonamiento). Medido el 16-oct: gpt-4.1-mini, sin razonamiento y
  // escribiendo solo la principal, 1,2 s y 12/12 a la primera. Cambiar de
  // modelo es cambiar ESTA línea (y darlo de alta en `ModelId` y `MODEL_PRICING`).
  workout_request: { provider: "openai", modelId: "gpt-4.1-mini" },

  // ─── gpt-5-nano: parsing y tareas mecánicas ────────────────────────
  workout_parse: { provider: "openai", modelId: "gpt-5-nano" },

  // ─── Claude: prosa corta con marcadores (Preparar carrera) ─────────
  // Decisión del dueño (28-nov-2026): la prueba del sistema va con Claude, no
  // con OpenAI, por el SDK oficial (`lib/ai/claude.ts`). La IA no pone
  // ninguna cifra (las pone el código, marcadores `{{…}}`) y un validador
  // rechaza lo que no cumpla. El mismo modelo que Nexo para la primera
  // versión (`entrenos-atleta/lib/ai/modelos.ts`, `CLAUDE_DE_PREPARAR_CARRERA`),
  // así la D-7 suena igual que el original: si cambia allí, que cambie aquí.
  // Cambiar de modelo es ESTA línea (sonnet o haiku 5.5, ya en `MODEL_PRICING`).
  race_report_prose: { provider: "anthropic", modelId: "claude-opus-5-5" },
} as const satisfies Record<AiTask, TaskModelSpec>;

/** Las tareas que van con Claude por el SDK oficial (no tienen `LanguageModel`). */
export type ClaudeTask = {
  [K in AiTask]: (typeof TASK_MODEL_SPEC)[K]["provider"] extends "anthropic" ? K : never;
}[AiTask];

/** Las tareas que van por el AI SDK. */
export type AiSdkTask = Exclude<AiTask, ClaudeTask>;

/** El modelo de Claude de una tarea que va por el SDK oficial (`lib/ai/claude.ts`). */
export function claudeModelFor(task: ClaudeTask): ClaudeModelId {
  return TASK_MODEL_SPEC[task].modelId;
}

/**
 * Modelo Vercel AI SDK por tarea. Usado por los endpoints. Solo las tareas
 * del AI SDK: las de Claude no tienen `LanguageModel` (`claudeModelFor`).
 *
 * El parámetro de retorno tiene el tipo de `resolveModel(...)` para que se
 * pueda pasar directo a `generateObject`, `streamObject`, `streamText`.
 */
export const MODEL_FOR_TASK = Object.fromEntries(
  (Object.entries(TASK_MODEL_SPEC) as [AiTask, TaskModelSpec][]).flatMap(([task, spec]) =>
    spec.provider === "openai" ? [[task, resolveModel(spec.provider, spec.modelId)]] : [],
  ),
) as Record<AiSdkTask, ReturnType<typeof resolveModel>>;

/**
 * Devuelve el modelo a usar para una tarea concreta.
 *
 * `opts.override` permite forzar un modelo distinto del default de la tarea
 * (base del A/B de V2, ver plan-implementacion.md Fase 0). Sin `override`,
 * el comportamiento es idéntico al de antes de la indirección.
 */
export function modelFor(task: AiSdkTask, opts?: { override?: ModelId }) {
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
