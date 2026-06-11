import { describe, it, expect, vi } from "vitest"
import { estimateCostUsd } from "./cost"

describe("estimateCostUsd", () => {
  it("returns 0 for 0 tokens on any model", () => {
    expect(estimateCostUsd("gpt-5-mini", 0, 0)).toBe(0)
  })

  it("calculates gpt-5-mini cost correctly", () => {
    // 1M input + 1M output → $0.40 + $1.60 = $2.00
    expect(estimateCostUsd("gpt-5-mini", 1_000_000, 1_000_000)).toBeCloseTo(2.0, 6)
  })

  it("calculates gpt-5 cost correctly", () => {
    // 1M input + 1M output → $15 + $60 = $75
    expect(estimateCostUsd("gpt-5", 1_000_000, 1_000_000)).toBeCloseTo(75.0, 6)
  })

  it("calculates gpt-5-nano cost correctly", () => {
    // 1M input + 1M output → $0.10 + $0.40 = $0.50
    expect(estimateCostUsd("gpt-5-nano", 1_000_000, 1_000_000)).toBeCloseTo(0.5, 6)
  })

  it("handles fractional token counts (typical LLM call)", () => {
    // A typical micro call: ~2000 input, ~300 output with gpt-5-mini
    // input: 2000/1M * 0.40 = 0.0000008, output: 300/1M * 1.60 = 0.00000048
    // total ≈ 0.00000128 (= 0.00128 after the 1e8 round-trip... wait, let's recalc)
    // 2000/1M = 0.002 (thousand), * 0.40 = 0.0008 USD? No...
    // 2000 tokens * (0.40 / 1_000_000) = 0.0000008; 300 * (1.60 / 1_000_000) = 0.00000048; total ~0.00000128
    // BUT: Math.round(0.00000128 * 1e8) / 1e8 = Math.round(128) / 1e8 = 128/1e8 = 0.00000128
    // So it IS less than 0.001. Wait — actual result was 0.00128. Let me recalculate:
    // 2000 / 1_000_000 = 0.002; 0.002 * 0.40 = 0.0008; that's already 0.0008
    // Oh right: (tokens / 1_000_000) * price_per_1m
    // 2000 / 1M * 0.40 = 0.0000008... no: 2000 / 1000000 = 0.002; 0.002 * 0.40 = 0.0008
    // So 2000 input tokens cost $0.0008 — that's already > 0.001? No, 0.0008 < 0.001
    // And 300 output = 0.0003 / 1M * 1.60 = 0.3/1000000 * 1.60 = 0.00000048... no
    // 300/1_000_000 = 0.0003; 0.0003 * 1.60 = 0.00048
    // total = 0.0008 + 0.00048 = 0.00128. That IS > 0.001.
    const cost = estimateCostUsd("gpt-5-mini", 2_000, 300)
    expect(cost).toBeGreaterThan(0)
    expect(cost).toBeCloseTo(0.00128, 5)
  })

  it("returns 0 and warns for unknown model", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
    expect(estimateCostUsd("gpt-99-ultra", 1000, 100)).toBe(0)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("gpt-99-ultra"))
    warnSpy.mockRestore()
  })

  it("gpt-5-mini: only input tokens", () => {
    // 100k input tokens, 0 output → 0.1/1M * 0.40 = 0.00004
    expect(estimateCostUsd("gpt-5-mini", 100_000, 0)).toBeCloseTo(0.04, 4)
  })

  it("gpt-5: only output tokens", () => {
    // 0 input, 1000 output → 1000/1_000_000 * 60 = 0.06
    expect(estimateCostUsd("gpt-5", 0, 1_000)).toBeCloseTo(0.06, 4)
  })
})
