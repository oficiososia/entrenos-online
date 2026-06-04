import { describe, it, expect } from "vitest";

import { addDaysISO } from "@/lib/ai/generate-week-utils";

describe("addDaysISO", () => {
  it("offset 0 returns the same date", () => {
    expect(addDaysISO("2025-01-06", 0)).toBe("2025-01-06");
  });

  it("day_of_week=1 (Monday) → same as week_start (offset 0)", () => {
    // day_of_week 1 → addDaysISO(weekStart, 1 - 1) = addDaysISO(weekStart, 0)
    expect(addDaysISO("2025-06-02", 0)).toBe("2025-06-02");
  });

  it("day_of_week=7 (Sunday) → weekStart + 6 days", () => {
    expect(addDaysISO("2025-06-02", 6)).toBe("2025-06-08");
  });

  it("handles month boundary correctly", () => {
    expect(addDaysISO("2025-01-29", 3)).toBe("2025-02-01");
  });

  it("handles leap year Feb 28 + 1 = Feb 29", () => {
    expect(addDaysISO("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("handles year boundary (Dec 30 + 2 = Jan 1)", () => {
    expect(addDaysISO("2024-12-30", 2)).toBe("2025-01-01");
  });

  it("offset 1 advances by one day", () => {
    expect(addDaysISO("2025-03-15", 1)).toBe("2025-03-16");
  });

  it("offset 6 advances by six days", () => {
    expect(addDaysISO("2025-03-10", 6)).toBe("2025-03-16");
  });
});
