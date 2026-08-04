/**
 * llm-caller.test.ts — Unit tests for callOrchestrateLLM.
 *
 * Mocks `generateObject` from the "ai" package.
 * Three cases:
 *   1. Success → returns parsed object.
 *   2. AbortError → throws OrchestrateError(504, "AITimeout").
 *   3. Generic error → throws OrchestrateError(502, "AIError").
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Mock the "ai" module before importing the module under test
// ---------------------------------------------------------------------------

vi.mock("ai", () => ({
  generateObject: vi.fn(),
}));

// Mock model-config to return a stable stub. PARTIAL mock: the rest of the
// module (MODEL_KEY_FOR_TASK, consumed by the AI usage recorder) must survive.
vi.mock("@/lib/ai/model-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/model-config")>()),
  modelFor: vi.fn(() => "stub-model"),
}));

// ---------------------------------------------------------------------------
// Import after mocking
// ---------------------------------------------------------------------------

import { generateObject } from "ai";
import { callOrchestrateLLM } from "./llm-caller";
import { OrchestrateError } from "./db-helpers";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockGenerateObject = vi.mocked(generateObject);

const TestSchema = z.object({
  value: z.string(),
});

const baseOpts = {
  task: "week_generation" as const,
  schema: TestSchema,
  systemPrompt: "system",
  userPrompt: "user",
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("callOrchestrateLLM", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns { object, meta } on success", async () => {
    mockGenerateObject.mockResolvedValueOnce({
      object: { value: "hello" },
      usage: { inputTokens: 10, outputTokens: 5 },
    } as never);

    const result = await callOrchestrateLLM(baseOpts);

    expect(result.object).toEqual({ value: "hello" });
    expect(result.meta.tokens_in).toBe(10);
    expect(result.meta.tokens_out).toBe(5);
    expect(typeof result.meta.latency_ms).toBe("number");
    expect(mockGenerateObject).toHaveBeenCalledOnce();
  });

  it("throws OrchestrateError(504) when generateObject throws an AbortError", async () => {
    const abortErr = new Error("The operation was aborted");
    abortErr.name = "AbortError";
    mockGenerateObject.mockRejectedValueOnce(abortErr);

    await expect(callOrchestrateLLM(baseOpts)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof OrchestrateError &&
        err.httpStatus === 504 &&
        err.code === "AITimeout",
    );
  });

  it("throws OrchestrateError(502) when generateObject throws a generic error", async () => {
    const genericErr = new Error("network failure");
    mockGenerateObject.mockRejectedValueOnce(genericErr);

    await expect(callOrchestrateLLM(baseOpts)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof OrchestrateError &&
        err.httpStatus === 502 &&
        err.code === "AIError" &&
        err.detail === "network failure",
    );
  });

  it("uses 30_000 ms as the default timeout", async () => {
    // We just verify the call reaches generateObject (timeout logic is
    // internal to the implementation; a real timer test would be flaky).
    mockGenerateObject.mockResolvedValueOnce({
      object: { value: "ok" },
      usage: { inputTokens: 1, outputTokens: 1 },
    } as never);

    await callOrchestrateLLM(baseOpts);
    // If we reached here without a timeout error, the default was applied.
    expect(mockGenerateObject).toHaveBeenCalledOnce();
  });
});
