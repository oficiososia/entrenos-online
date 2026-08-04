/**
 * llm-caller.ts — Generic wrapper over generateObject for the orchestrator.
 *
 * - AbortController timeout (default 30s).
 * - Maps AbortError → OrchestrateError(504, "AITimeout").
 * - Maps any other generateObject error → OrchestrateError(502, "AIError").
 * - Logs token usage + latency without PII.
 * - Model routing: first call with gpt-5-mini; if quality_score < threshold,
 *   retries once with gpt-5 and picks the result with the better score.
 */

import { generateObject } from "ai";
import type { z } from "zod";

import { modelFor, MODEL_FOR_TASK } from "@/lib/ai/model-config";
import type { AiTask } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { OrchestrateError } from "@/lib/orchestrator/db-helpers";
import { estimateCostUsd } from "@/lib/orchestrator/cost";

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
  /**
   * If provided, enables model escalation: if the caller scores the result
   * below this threshold, we retry with the larger model (gpt-5) and pick
   * the best result. Set to undefined to disable routing.
   */
  escalationThreshold?: number;
  /**
   * Scorer function: receives the LLM output and returns a numeric quality
   * score (0-100). Required when escalationThreshold is set.
   */
  scoreResult?: (obj: z.infer<T>) => number;
};

export interface LLMCallMeta {
  model: string;
  tokens_in: number;
  tokens_out: number;
  latency_ms: number;
}

export interface LLMCallResult<T> {
  object: T;
  meta: LLMCallMeta;
  ai_meta: {
    model_used: string;
    escalated: boolean;
    attempts: number;
    tokens_in_total: number;
    tokens_out_total: number;
    /** Total latency across all attempts (ms). */
    latency_ms_total: number;
    /** Estimated USD cost for all LLM calls in this result. */
    estimated_cost_usd: number;
  };
}

// ---------------------------------------------------------------------------
// callOrchestrateLLM
// ---------------------------------------------------------------------------

export async function callOrchestrateLLM<T extends z.ZodTypeAny>(
  opts: CallOrchestrateLLMOpts<T>,
): Promise<LLMCallResult<z.infer<T>>> {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const modelInstance = modelFor(opts.task);

  const modelId =
    typeof (modelInstance as { modelId?: string }).modelId === "string"
      ? (modelInstance as { modelId: string }).modelId
      : opts.task;

  // ── First attempt: use configured model (gpt-5-mini by default) ──────────
  const firstResult = await _callOnce(opts.schema, opts.systemPrompt, opts.userPrompt, modelInstance, timeoutMs, opts.task);

  const firstScore = opts.escalationThreshold != null && opts.scoreResult
    ? opts.scoreResult(firstResult.object)
    : null;

  // ── Escalation: retry with gpt-5 if score below threshold ────────────────
  const ESCALATION_THRESHOLD = opts.escalationThreshold ?? 60;
  const shouldEscalate =
    opts.escalationThreshold != null &&
    opts.scoreResult != null &&
    firstScore != null &&
    firstScore < ESCALATION_THRESHOLD;

  if (shouldEscalate && opts.scoreResult) {
    const largeModel = MODEL_FOR_TASK.chat; // gpt-5 — full reasoning model
    const largeModelId =
      typeof (largeModel as { modelId?: string }).modelId === "string"
        ? (largeModel as { modelId: string }).modelId
        : "gpt-5";

    let secondResult: Awaited<ReturnType<typeof _callOnce<T>>> | null = null;
    try {
      secondResult = await _callOnce(opts.schema, opts.systemPrompt, opts.userPrompt, largeModel, timeoutMs * 2, opts.task);
    } catch {
      // If the large model fails, fall back to the first result
    }

    if (secondResult) {
      const secondScore = opts.scoreResult(secondResult.object);

      console.info(
        "[orchestrate] escalated model=%s first_score=%d second_score=%d",
        largeModelId,
        firstScore,
        secondScore,
      );

      const best = secondScore >= firstScore ? secondResult : firstResult;
      const bestModelId = secondScore >= firstScore ? largeModelId : modelId;
      const totalTokensIn = firstResult.meta.tokens_in + secondResult.meta.tokens_in;
      const totalTokensOut = firstResult.meta.tokens_out + secondResult.meta.tokens_out;
      const totalLatency = firstResult.meta.latency_ms + secondResult.meta.latency_ms;
      // Cost: first call on mini + second call on large model
      const costFirst = estimateCostUsd(modelId, firstResult.meta.tokens_in, firstResult.meta.tokens_out);
      const costSecond = estimateCostUsd(largeModelId, secondResult.meta.tokens_in, secondResult.meta.tokens_out);

      return {
        object: best.object,
        meta: best.meta,
        ai_meta: {
          model_used: bestModelId,
          escalated: true,
          attempts: 2,
          tokens_in_total: totalTokensIn,
          tokens_out_total: totalTokensOut,
          latency_ms_total: totalLatency,
          estimated_cost_usd: costFirst + costSecond,
        },
      };
    }
  }

  const singleCost = estimateCostUsd(modelId, firstResult.meta.tokens_in, firstResult.meta.tokens_out);
  return {
    object: firstResult.object,
    meta: firstResult.meta,
    ai_meta: {
      model_used: modelId,
      escalated: false,
      attempts: 1,
      tokens_in_total: firstResult.meta.tokens_in,
      tokens_out_total: firstResult.meta.tokens_out,
      latency_ms_total: firstResult.meta.latency_ms,
      estimated_cost_usd: singleCost,
    },
  };
}

// ---------------------------------------------------------------------------
// _callOnce — single LLM call, no routing logic
// ---------------------------------------------------------------------------

async function _callOnce<T extends z.ZodTypeAny>(
  schema: T,
  systemPrompt: string,
  userPrompt: string,
  modelInstance: ReturnType<typeof modelFor>,
  timeoutMs: number,
  task: AiTask,
): Promise<{ object: z.infer<T>; meta: LLMCallMeta }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const modelId =
    typeof (modelInstance as { modelId?: string }).modelId === "string"
      ? (modelInstance as { modelId: string }).modelId
      : "unknown";

  try {
    const start = Date.now();
    const { object, usage } = await generateObject({
      model: modelInstance,
      schema,
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: controller.signal,
    });

    const latency_ms = Date.now() - start;
    const tokens_in = usage?.inputTokens ?? 0;
    const tokens_out = usage?.outputTokens ?? 0;

    // El modelo se toma del `modelInstance` REAL, no de la task: en la llamada
    // escalada es gpt-5 y no el mini de la task. Con escalada salen dos filas
    // (fueron dos llamadas de verdad).
    await recordAiUsage({
      task,
      usage,
      model: modelId !== "unknown" ? `openai/${modelId}` : undefined,
      durationMs: latency_ms,
    });

    console.info(
      "[orchestrate] llm model=%s tokens_in=%d tokens_out=%d latency_ms=%d",
      modelId,
      tokens_in,
      tokens_out,
      latency_ms,
    );

    return {
      object: object as z.infer<T>,
      meta: { model: modelId, tokens_in, tokens_out, latency_ms },
    };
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
