import { describe, it, expect } from "vitest";
import {
  CONTENT_TYPE_DEFAULT,
  CONTENT_TYPE_VALUES,
  GROUP_BY_DEFAULT,
  GROUP_BY_VALUES,
  type ContentType,
  type GroupBy,
} from "@/lib/library/types";

describe("library/types — constantes", () => {
  it("CONTENT_TYPE_DEFAULT es 'main'", () => {
    expect(CONTENT_TYPE_DEFAULT).toBe("main");
  });

  it("CONTENT_TYPE_VALUES incluye main, warmup, cooldown, sessions, my_blocks (en ese orden)", () => {
    expect(CONTENT_TYPE_VALUES).toEqual([
      "main",
      "warmup",
      "cooldown",
      "sessions",
      "my_blocks",
    ]);
  });

  it("GROUP_BY_DEFAULT es 'zone'", () => {
    expect(GROUP_BY_DEFAULT).toBe("zone");
  });

  it("GROUP_BY_VALUES contiene zone, level y objective", () => {
    expect(GROUP_BY_VALUES).toContain("zone");
    expect(GROUP_BY_VALUES).toContain("level");
    expect(GROUP_BY_VALUES).toContain("objective");
    expect(GROUP_BY_VALUES.length).toBe(3);
  });

  it("type ContentType permite asignar los valores válidos", () => {
    const t: ContentType = "warmup";
    expect(CONTENT_TYPE_VALUES).toContain(t);
  });

  it("type GroupBy permite asignar los valores válidos", () => {
    const g: GroupBy = "level";
    expect(GROUP_BY_VALUES).toContain(g);
  });
});
