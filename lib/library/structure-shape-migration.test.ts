/**
 * Tests para lib/library/structure-shape-migration.ts
 *
 * Cubren:
 *   - detectShape: blocks / steps / unknown / null
 *   - migrateBlocksToSteps: transformación + invariantes + idempotencia
 *   - fixtures REALES de la DB (sample del bucket MIGRAR_SHAPE) para validar
 *     casos típicos en producción.
 */

import { describe, it, expect } from "vitest"
import {
  detectShape,
  migrateBlocksToSteps,
  type LegacyBlocksStructure,
  type ModernStepsStructure,
} from "@/lib/library/structure-shape-migration"

/* -------------------------------------------------------------------------- */
/* detectShape                                                                */
/* -------------------------------------------------------------------------- */

describe("detectShape", () => {
  it("returns null for null/undefined", () => {
    expect(detectShape(null)).toBeNull()
    expect(detectShape(undefined)).toBeNull()
  })

  it("returns null for non-objects", () => {
    expect(detectShape("string")).toBeNull()
    expect(detectShape(42)).toBeNull()
    expect(detectShape(true)).toBeNull()
  })

  it("detects shape 'blocks' when blocks is an array", () => {
    expect(detectShape({ blocks: [] })).toBe("blocks")
    expect(detectShape({ blocks: [{ zone_code: "Z1" }] })).toBe("blocks")
  })

  it("detects shape 'steps' when steps + version present", () => {
    expect(detectShape({ version: 1, steps: [] })).toBe("steps")
    expect(
      detectShape({
        version: 1,
        steps: [{ type: "interval", target: { zone: "Z1" } }],
      }),
    ).toBe("steps")
  })

  it("prioritises 'steps' over 'blocks' when both are present", () => {
    expect(
      detectShape({ version: 1, steps: [], blocks: [{ zone_code: "Z1" }] }),
    ).toBe("steps")
  })

  it("returns 'unknown' for object without blocks/steps", () => {
    expect(detectShape({ foo: "bar" })).toBe("unknown")
    expect(detectShape({})).toBe("unknown")
  })

  it("returns 'unknown' for steps without version", () => {
    expect(detectShape({ steps: [] })).toBe("unknown")
  })
})

/* -------------------------------------------------------------------------- */
/* migrateBlocksToSteps — casos básicos                                        */
/* -------------------------------------------------------------------------- */

describe("migrateBlocksToSteps — basic cases", () => {
  it("returns null for null/undefined", () => {
    expect(migrateBlocksToSteps(null)).toBeNull()
    expect(migrateBlocksToSteps(undefined)).toBeNull()
  })

  it("returns null for shape steps (idempotent — no re-transform)", () => {
    const input: ModernStepsStructure = {
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z1" }, duration_s: 600 }],
    }
    expect(migrateBlocksToSteps(input)).toBeNull()
  })

  it("returns null for blocks: [] (empty — caller should regenerate)", () => {
    expect(migrateBlocksToSteps({ blocks: [] })).toBeNull()
  })

  it("returns null for unknown shape", () => {
    expect(migrateBlocksToSteps({ foo: "bar" })).toBeNull()
  })

  it("transforms a single block to a single interval step", () => {
    const input: LegacyBlocksStructure = {
      blocks: [
        {
          notes: "Recovery 30 min Z1",
          zone_code: "Z1",
          duration_s: 1800,
          intensity_hint: "muy suave",
          discipline_code: "ciclismo",
        },
      ],
    }
    expect(migrateBlocksToSteps(input)).toEqual({
      version: 1,
      steps: [
        {
          type: "interval",
          target: { zone: "Z1" },
          duration_s: 1800,
          notes: "Recovery 30 min Z1",
          intensity_hint: "muy suave",
        },
      ],
    })
  })

  it("transforms warmup + main + cooldown preserving order", () => {
    const input: LegacyBlocksStructure = {
      blocks: [
        { zone_code: "Z1", duration_s: 600, notes: "Warmup" },
        { zone_code: "Z2", duration_s: 2700, notes: "Main" },
        { zone_code: "Z1", duration_s: 300, notes: "Cooldown" },
      ],
    }
    const out = migrateBlocksToSteps(input)
    expect(out).not.toBeNull()
    expect(out!.steps).toHaveLength(3)
    expect(out!.steps[0].notes).toBe("Warmup")
    expect(out!.steps[1].notes).toBe("Main")
    expect(out!.steps[2].notes).toBe("Cooldown")
  })

  it("drops discipline_code (redundant with workout_blocks.discipline_id)", () => {
    const input: LegacyBlocksStructure = {
      blocks: [
        { zone_code: "Z1", duration_s: 600, discipline_code: "ciclismo" },
      ],
    }
    const out = migrateBlocksToSteps(input)!
    expect(out.steps[0]).not.toHaveProperty("discipline_code")
  })

  it("drops top-level type (e.g. 'brick') because shape NEW has only version + steps", () => {
    const input: Record<string, unknown> = {
      type: "brick",
      blocks: [{ zone_code: "Z1", duration_s: 600 }],
    }
    const out = migrateBlocksToSteps(input)!
    expect(out).not.toHaveProperty("type")
    expect(Object.keys(out).sort()).toEqual(["steps", "version"])
  })

  it("skips block elements without zone_code (defensive)", () => {
    const input = {
      blocks: [
        { zone_code: "Z1", duration_s: 600 },
        { duration_s: 100 }, // sin zone_code
        { zone_code: "Z2", duration_s: 1200 },
      ],
    } as LegacyBlocksStructure
    const out = migrateBlocksToSteps(input)!
    expect(out.steps).toHaveLength(2)
    expect(out.steps.map((s) => s.target.zone)).toEqual(["Z1", "Z2"])
  })

  it("returns null when all blocks are invalid (no zone_code)", () => {
    const input = {
      blocks: [{ duration_s: 100 }, { duration_s: 200 }],
    } as LegacyBlocksStructure
    expect(migrateBlocksToSteps(input)).toBeNull()
  })

  it("preserves distance_m when present (rare in current data)", () => {
    const input: LegacyBlocksStructure = {
      blocks: [{ zone_code: "Z2", distance_m: 1500 }],
    }
    const out = migrateBlocksToSteps(input)!
    expect(out.steps[0].distance_m).toBe(1500)
    expect(out.steps[0]).not.toHaveProperty("duration_s")
  })

  it("omits fields when missing/empty (no undefined leaks in output)", () => {
    const input: LegacyBlocksStructure = {
      blocks: [{ zone_code: "Z1", duration_s: 600 }],
    }
    const out = migrateBlocksToSteps(input)!
    const step = out.steps[0]
    expect(step).not.toHaveProperty("notes")
    expect(step).not.toHaveProperty("intensity_hint")
    expect(step).not.toHaveProperty("distance_m")
  })
})

/* -------------------------------------------------------------------------- */
/* Invariantes                                                                */
/* -------------------------------------------------------------------------- */

describe("migrateBlocksToSteps — invariantes", () => {
  function sumDuration(steps: { duration_s?: number }[]): number {
    return steps.reduce((acc, s) => acc + (s.duration_s ?? 0), 0)
  }

  it("preserves total duration_s sum", () => {
    const input: LegacyBlocksStructure = {
      blocks: [
        { zone_code: "Z1", duration_s: 600 },
        { zone_code: "Z2", duration_s: 2700 },
        { zone_code: "Z1", duration_s: 300 },
      ],
    }
    const inSum = input.blocks.reduce(
      (acc, b) => acc + (b.duration_s ?? 0),
      0,
    )
    const out = migrateBlocksToSteps(input)!
    expect(sumDuration(out.steps)).toBe(inSum)
  })

  it("preserves all zones in original order", () => {
    const input: LegacyBlocksStructure = {
      blocks: [
        { zone_code: "Z1", duration_s: 600 },
        { zone_code: "Z3", duration_s: 900 },
        { zone_code: "Z1", duration_s: 300 },
        { zone_code: "Z3", duration_s: 900 },
      ],
    }
    const out = migrateBlocksToSteps(input)!
    expect(out.steps.map((s) => s.target.zone)).toEqual(["Z1", "Z3", "Z1", "Z3"])
  })

  it("is idempotent — applying twice yields same result", () => {
    const input: LegacyBlocksStructure = {
      blocks: [{ zone_code: "Z2", duration_s: 1800, notes: "main" }],
    }
    const first = migrateBlocksToSteps(input)!
    // Aplicar a la salida (que ya es shape steps) devuelve null.
    const second = migrateBlocksToSteps(first)
    expect(second).toBeNull()
  })

  it("is deterministic — same input → same output across runs", () => {
    const input: LegacyBlocksStructure = {
      blocks: [
        { zone_code: "Z1", duration_s: 600, notes: "a" },
        { zone_code: "Z2", duration_s: 1200, notes: "b" },
      ],
    }
    const a = migrateBlocksToSteps(input)
    const b = migrateBlocksToSteps(input)
    expect(a).toEqual(b)
  })
})

/* -------------------------------------------------------------------------- */
/* Fixtures reales de la DB (sample del bucket MIGRAR_SHAPE)                  */
/* -------------------------------------------------------------------------- */

describe("migrateBlocksToSteps — fixtures reales", () => {
  it("block #307 (recovery Z1 30 min, ciclismo)", () => {
    const input = {
      blocks: [
        {
          notes:
            "Todo Z1. Cadencia 95-105 rpm. FC <= 65% FCmax. Sesión de recuperación activa completa.",
          zone_code: "Z1",
          duration_s: 1800,
          intensity_hint: "muy suave",
          discipline_code: "ciclismo",
        },
      ],
    }
    const out = migrateBlocksToSteps(input)!
    expect(out.version).toBe(1)
    expect(out.steps).toHaveLength(1)
    expect(out.steps[0]).toEqual({
      type: "interval",
      target: { zone: "Z1" },
      duration_s: 1800,
      notes:
        "Todo Z1. Cadencia 95-105 rpm. FC <= 65% FCmax. Sesión de recuperación activa completa.",
      intensity_hint: "muy suave",
    })
  })

  it("block #311 (warmup+main+cooldown, ciclismo)", () => {
    const input = {
      blocks: [
        {
          notes: "Warmup 10 min Z1",
          zone_code: "Z1",
          duration_s: 600,
          intensity_hint: "suave",
          discipline_code: "ciclismo",
        },
        {
          notes:
            "Main 45 min Z2. Cadencia 85-95 rpm. FC 68-75% FCmax.",
          zone_code: "Z2",
          duration_s: 2700,
          intensity_hint: "aeróbico base",
          discipline_code: "ciclismo",
        },
        {
          notes: "Cooldown 5 min Z1",
          zone_code: "Z1",
          duration_s: 300,
          intensity_hint: "muy suave",
          discipline_code: "ciclismo",
        },
      ],
    }
    const out = migrateBlocksToSteps(input)!
    expect(out.steps).toHaveLength(3)
    // Invariante: duración total preservada (600 + 2700 + 300 = 3600).
    const totalIn = input.blocks.reduce(
      (acc, b) => acc + (b.duration_s ?? 0),
      0,
    )
    const totalOut = out.steps.reduce(
      (acc, s) => acc + (s.duration_s ?? 0),
      0,
    )
    expect(totalIn).toBe(3600)
    expect(totalOut).toBe(3600)
  })

  it("block #365 (brick con type top-level + 10 sub-blocks)", () => {
    const input = {
      type: "brick",
      blocks: [
        { notes: "Warmup bici 15 min Z1", zone_code: "Z1", duration_s: 900, intensity_hint: "suave", discipline_code: "ciclismo" },
        { notes: "Bici 35 min Z2", zone_code: "Z2", duration_s: 2100, intensity_hint: "aerobico", discipline_code: "ciclismo" },
        { notes: "1er intervalo 15 min Z3", zone_code: "Z3", duration_s: 900, intensity_hint: "tempo", discipline_code: "ciclismo" },
        { notes: "Rec 5 min Z1", zone_code: "Z1", duration_s: 300, intensity_hint: "recuperacion", discipline_code: "ciclismo" },
        { notes: "2do intervalo 15 min Z3", zone_code: "Z3", duration_s: 900, intensity_hint: "tempo", discipline_code: "ciclismo" },
        { notes: "Rec 5 min Z1", zone_code: "Z1", duration_s: 300, intensity_hint: "recuperacion", discipline_code: "ciclismo" },
        { notes: "3er intervalo 15 min Z3", zone_code: "Z3", duration_s: 900, intensity_hint: "tempo", discipline_code: "ciclismo" },
        { notes: "Cooldown bici 10 min Z1", zone_code: "Z1", duration_s: 600, intensity_hint: "suave", discipline_code: "ciclismo" },
        { notes: "Transicion", zone_code: "Z1", duration_s: 120, intensity_hint: "transicion", discipline_code: "carrera" },
        { notes: "Carrera 30 min Z3. La sesión más exigente del ciclo — brick de competición.", zone_code: "Z3", duration_s: 1800, intensity_hint: "tempo", discipline_code: "carrera" },
      ],
    }
    const out = migrateBlocksToSteps(input)!
    // type top-level descartado.
    expect(out).not.toHaveProperty("type")
    expect(out.steps).toHaveLength(10)

    // Invariante: total duration preservado.
    const totalIn = input.blocks.reduce(
      (acc, b) => acc + (b.duration_s ?? 0),
      0,
    )
    const totalOut = out.steps.reduce(
      (acc, s) => acc + (s.duration_s ?? 0),
      0,
    )
    expect(totalOut).toBe(totalIn)

    // Todas las zonas presentes.
    const zonesIn = new Set(input.blocks.map((b) => b.zone_code))
    const zonesOut = new Set(out.steps.map((s) => s.target.zone))
    expect(zonesOut).toEqual(zonesIn)

    // Discipline_code descartado en todos los steps.
    for (const step of out.steps) {
      expect(step).not.toHaveProperty("discipline_code")
    }

    // Primer step preservado correctamente.
    expect(out.steps[0]).toEqual({
      type: "interval",
      target: { zone: "Z1" },
      duration_s: 900,
      notes: "Warmup bici 15 min Z1",
      intensity_hint: "suave",
    })
  })
})
