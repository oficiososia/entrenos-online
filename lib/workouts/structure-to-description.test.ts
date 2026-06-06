import { describe, it, expect } from "vitest";
import {
  formatDurationShort,
  structureToDescription,
  structureToCustomDescription,
  type ProposedBlock,
  type ProposedWorkoutStructure,
  type ProposedMeta,
} from "@/lib/workouts/structure-to-description";

/* -------------------------------------------------------------------------- */
/* formatDurationShort                                                         */
/* -------------------------------------------------------------------------- */

describe("formatDurationShort", () => {
  it("returns 0\" for 0 seconds", () => {
    expect(formatDurationShort(0)).toBe('0"');
  });

  it("returns seconds only when < 60", () => {
    expect(formatDurationShort(30)).toBe('30"');
    expect(formatDurationShort(59)).toBe('59"');
  });

  it("returns minutes when divisible by 60", () => {
    expect(formatDurationShort(60)).toBe("1'");
    expect(formatDurationShort(120)).toBe("2'");
    expect(formatDurationShort(600)).toBe("10'");
  });

  it("returns minutes and seconds for mixed durations", () => {
    expect(formatDurationShort(90)).toBe("1'30\"");
    expect(formatDurationShort(125)).toBe("2'5\"");
  });

  it("rounds fractional seconds", () => {
    expect(formatDurationShort(61.4)).toBe("1'1\"");
    expect(formatDurationShort(60.9)).toBe("1'1\"");
  });
});

/* -------------------------------------------------------------------------- */
/* structureToDescription                                                      */
/* -------------------------------------------------------------------------- */

describe("structureToDescription", () => {
  it("returns fallback for null structure and meta", () => {
    expect(structureToDescription(null, null)).toBe("Workout personalizado");
  });

  it("uses structure.description if blocks are absent", () => {
    const structure: ProposedWorkoutStructure = {
      description: "Rodaje Z2",
      total_duration_s: 3600,
    };
    const result = structureToDescription(structure, null);
    expect(result).toContain("Rodaje Z2");
  });

  it("renders single block as token", () => {
    const structure: ProposedWorkoutStructure = {
      blocks: [{ duration_s: 600, zone_code: "Z4" }],
    };
    const result = structureToDescription(structure, null);
    expect(result).toContain("10'");
    expect(result).toContain("Z4");
  });

  it("joins multiple blocks with +", () => {
    const structure: ProposedWorkoutStructure = {
      blocks: [
        { duration_s: 300, zone_code: "Z1" },
        { duration_s: 600, zone_code: "Z4" },
        { duration_s: 300, zone_code: "Z1" },
      ],
    };
    const result = structureToDescription(structure, null);
    expect(result).toContain("+");
  });

  it("includes repeats in block token", () => {
    const structure: ProposedWorkoutStructure = {
      blocks: [{ duration_s: 600, zone_code: "Z5", repeats: 4 }],
    };
    const result = structureToDescription(structure, null);
    expect(result).toContain("4x");
  });

  it("appends meta info after em-dash", () => {
    const meta: ProposedMeta = {
      discipline_code: "natacion",
      primary_zone: "Z4",
      total_duration_s: 2700,
      objective_code: "umbral",
    };
    const result = structureToDescription(null, meta);
    expect(result).toContain("—");
    expect(result).toContain("Nat");
    expect(result).toContain("Z4");
    expect(result).toContain("Obj: umbral");
  });

  it("uses meta.total_duration_s over structure.total_duration_s", () => {
    const structure: ProposedWorkoutStructure = { total_duration_s: 1800 };
    const meta: ProposedMeta = { total_duration_s: 2700 };
    const result = structureToDescription(structure, meta);
    // 2700s = 45' should appear
    expect(result).toContain("45'");
    expect(result).not.toContain("30'");
  });

  it("handles ciclismo discipline label", () => {
    const meta: ProposedMeta = { discipline_code: "ciclismo" };
    const result = structureToDescription(null, meta);
    expect(result).toContain("Cic");
  });

  it("handles carrera discipline label", () => {
    const meta: ProposedMeta = { discipline_code: "carrera" };
    const result = structureToDescription(null, meta);
    expect(result).toContain("Car");
  });

  it("includes block notes when present", () => {
    const structure: ProposedWorkoutStructure = {
      blocks: [{ duration_s: 300, zone_code: "Z2", notes: "recovery" }],
    };
    const result = structureToDescription(structure, null);
    expect(result).toContain("recovery");
  });
});

/* -------------------------------------------------------------------------- */
/* structureToCustomDescription                                                */
/* -------------------------------------------------------------------------- */

describe("structureToCustomDescription", () => {
  it("returns fallback for null inputs", () => {
    expect(structureToCustomDescription(null, null)).toBe(
      "Workout personalizado generado por IA",
    );
  });

  it("includes name on first line when present in meta", () => {
    const meta: ProposedMeta = {
      name: "Carrera larga Z2",
      discipline_code: "carrera",
      total_duration_s: 5400,
    };
    const result = structureToCustomDescription(null, meta);
    const lines = result.split("\n");
    expect(lines[0]).toBe("Carrera larga Z2");
  });

  it("includes all meta fields in summary line", () => {
    const meta: ProposedMeta = {
      name: "Test workout",
      discipline_code: "natacion",
      primary_zone: "Z4",
      total_duration_s: 2700,
      objective_code: "umbral",
      tags: ["intensidad", "piscina"],
    };
    const result = structureToCustomDescription(null, meta);
    expect(result).toContain("Natación");
    expect(result).toContain("Z4");
    expect(result).toContain("45 min");
    expect(result).toContain("umbral");
    expect(result).toContain("intensidad");
  });

  it("renders blocks in second line when structure has blocks", () => {
    const structure: ProposedWorkoutStructure = {
      blocks: [
        { duration_s: 600, zone_code: "Z2" },
        { duration_s: 1800, zone_code: "Z4" },
      ],
    };
    const result = structureToCustomDescription(structure, null);
    expect(result).toContain("+");
    expect(result).toContain("Z4");
  });

  it("uses structure.name when meta.name is absent", () => {
    const structure: ProposedWorkoutStructure = { name: "Fondo ciclismo" };
    const result = structureToCustomDescription(structure, null);
    const lines = result.split("\n");
    expect(lines[0]).toBe("Fondo ciclismo");
  });
});
