/**
 * llm-caller.ts — Generic wrapper over generateObject for the orchestrator.
 *
 * - AbortController timeout (default 30s).
 * - Maps AbortError → OrchestrateError(504, "AITimeout").
 * - Maps any other generateObject error → OrchestrateError(502, "AIError").
 * - Logs token usage + latency without PII.
 */

import { generateObject } from "ai";
import type { z } from "zod";

import { modelFor } from "@/lib/ai/model-config";
import type { AiTask } from "@/lib/ai/model-config";
import { OrchestrateError } from "@/lib/orchestrator/db-helpers";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CallOrchestrateLLMOpts<T extends z.ZodTypeAny> = {
  /** AI task key — maps to model via modelFor(). */
  task: AiTask;
  /** Zod schema for generateObject structured output. */
  schema: T;
  systemPrompt: string;
  userPrompt: string;
  /** Abort timeout in ms. Default 30_000. */
  timeoutMs?: number;
};

// ---------------------------------------------------------------------------
// callOrchestrateLLM
// ---------------------------------------------------------------------------

export async function callOrchestrateLLM<T extends z.ZodTypeAny>(
  opts: CallOrchestrateLLMOpts<T>,
): Promise<z.infer<T>> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const start = Date.now();
    const { object, usage } = await generateObject({
      model: modelFor(opts.task),
      schema: opts.schema,
      system: opts.systemPrompt,
      prompt: opts.userPrompt,
      abortSignal: controller.signal,
    });

    console.info(
      "[orchestrate] llm tokens_in=%d tokens_out=%d latency_ms=%d",
      usage?.inputTokens ?? 0,
      usage?.outputTokens ?? 0,
      Date.now() - start,
    );

    return object as z.infer<T>;
  } catch (err) {
    if (
      (err as Error).name === "AbortError" ||
      controller.signal.aborted
    ) {
      throw new OrchestrateError(504, "AITimeout");
    }
    throw new OrchestrateError(502, "AIError", (err as Error).message);
  } finally {
    clearTimeout(timer);
  }
}
