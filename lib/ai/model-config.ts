/**
 * Configuración centralizada de modelo OpenAI por tarea.
 *
 * Criterios de selección:
 * - **gpt-5**: razonamiento profundo + multi-step (chat conversacional con tools).
 * - **gpt-5-mini**: structured output con constraints acotados (la mayoría).
 * - **gpt-5-nano**: parsing simple / tareas mecánicas.
 *
 * Para cambiar el modelo de una tarea, edita el mapping abajo y se aplica
 * en todos los call sites automáticamente.
 */

import { openai } from "@ai-sdk/openai";

export type AiTask =
  /** Chat conversacional del coach con tools (tools.ts). */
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
  | "workout_explain";

/**
 * Modelo Vercel AI SDK por tarea. Usado por los endpoints.
 *
 * El parámetro de retorno tiene el tipo de `openai("...")` para que se
 * pueda pasar directo a `generateObject`, `streamObject`, `streamText`.
 */
export const MODEL_FOR_TASK = {
  // ─── gpt-5: tareas complejas con razonamiento ──────────────────────
  chat: openai("gpt-5"),

  // ─── gpt-5-mini: structured output con constraints ─────────────────
  methodology_suggestion: openai("gpt-5-mini"),
  workout_ladder: openai("gpt-5-mini"),
  mesocycle_refinement: openai("gpt-5-mini"),
  week_generation: openai("gpt-5-mini"),
  workout_modify: openai("gpt-5-mini"),
  workout_variation: openai("gpt-5-mini"),
  swim_session: openai("gpt-5-mini"),
  workout_explain: openai("gpt-5-mini"),

  // ─── gpt-5-nano: parsing y tareas mecánicas ────────────────────────
  workout_parse: openai("gpt-5-nano"),
} as const satisfies Record<AiTask, ReturnType<typeof openai>>;

/** Devuelve el modelo a usar para una tarea concreta. */
export function modelFor(task: AiTask) {
  return MODEL_FOR_TASK[task];
}

/**
 * Mapping de la tarea a la clave usada en `pricing.ts` para tracking de
 * costes. Mantén ambos sincronizados manualmente.
 */
export const MODEL_KEY_FOR_TASK: Record<AiTask, string> = {
  chat: "openai/gpt-5",
  workout_ladder: "openai/gpt-5-mini",
  methodology_suggestion: "openai/gpt-5-mini",
  mesocycle_refinement: "openai/gpt-5-mini",
  week_generation: "openai/gpt-5-mini",
  workout_modify: "openai/gpt-5-mini",
  workout_variation: "openai/gpt-5-mini",
  swim_session: "openai/gpt-5-mini",
  workout_explain: "openai/gpt-5-mini",
  workout_parse: "openai/gpt-5-nano",
};
