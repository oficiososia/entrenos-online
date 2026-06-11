import { describe, it, expect } from "vitest";
import { defaultCtlObjetivo } from "./ctl-objetivo";

describe("defaultCtlObjetivo", () => {
  it("base phase: adds 20% to current CTL", () => {
    expect(defaultCtlObjetivo(100, "base")).toBe(120);
  });

  it("build phase: adds 15% to current CTL", () => {
    expect(defaultCtlObjetivo(100, "build")).toBe(115);
  });

  it("peak phase: adds 5% to current CTL", () => {
    expect(defaultCtlObjetivo(100, "peak")).toBe(105);
  });

  it("race phase: reduces by 5%", () => {
    expect(defaultCtlObjetivo(100, "race")).toBe(95);
  });

  it("transition phase: reduces by 10%", () => {
    expect(defaultCtlObjetivo(100, "transition")).toBe(90);
  });

  it("unknown phase: uses conservative 10% gain", () => {
    expect(defaultCtlObjetivo(100, "unknown_phase")).toBe(110);
  });

  it("clamps to 0 minimum", () => {
    expect(defaultCtlObjetivo(0, "race")).toBe(0);
  });

  it("clamps to 400 maximum", () => {
    expect(defaultCtlObjetivo(380, "build")).toBe(400);
  });

  it("rounds to integer", () => {
    const result = defaultCtlObjetivo(101, "base");
    expect(Number.isInteger(result)).toBe(true);
  });
});
