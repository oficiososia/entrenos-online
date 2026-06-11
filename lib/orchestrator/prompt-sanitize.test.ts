import { describe, it, expect } from "vitest";
import { escapeForPrompt } from "./prompt-sanitize";

describe("escapeForPrompt", () => {
  it("replaces triple backticks with triple single quotes", () => {
    const input = "Usa ```python``` para código";
    expect(escapeForPrompt(input)).toBe("Usa '''python''' para código");
  });

  it("truncates strings longer than 2000 chars", () => {
    const long = "a".repeat(2100);
    expect(escapeForPrompt(long)).toHaveLength(2000);
  });

  it("passes through short clean strings unchanged", () => {
    const clean = "Entrena polarizado, 80% Z1";
    expect(escapeForPrompt(clean)).toBe(clean);
  });

  it("handles empty string", () => {
    expect(escapeForPrompt("")).toBe("");
  });

  it("handles exactly 2000 chars without truncation", () => {
    const exact = "b".repeat(2000);
    expect(escapeForPrompt(exact)).toHaveLength(2000);
  });
});
