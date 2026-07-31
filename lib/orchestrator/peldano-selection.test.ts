/**
 * Tests for lib/orchestrator/peldano-selection.ts
 *
 * Covers:
 *   1. deriveContinuity — continuity buckets (fragmentado / mixto / continuo / null)
 *   2. selectPeldano — exact-level preference over closest-level
 *   3. selectPeldano — volume matching (zone_volume_seconds)
 *   4. selectPeldano — stateful climb: previousVariationIndex → next rung up
 *   5. selectPeldano — deload: same continuityTarget, prefer LOWER volume rung
 *   6. selectPeldano — unparsed fallback (all structure null)
 *   7. selectPeldano — empty candidates → null
 *   8. deriveContinuity — missing / malformed structure → null
 *   9. selectPeldano — no continuity match → best-effort fallback to volume
 *  10. selectPeldano — stateful climb wraps to highest rung when already at top
 */

import { describe, it, expect } from "vitest"
import {
  deriveContinuity,
  selectPeldano,
} from "./peldano-selection"
import type { PeldanoCandidate, SelectionCriteria, Continuity } from "./peldano-selection"
import type { WorkoutStructure } from "@/lib/workouts/structure"

// ---------------------------------------------------------------------------
// Structure factories
// ---------------------------------------------------------------------------

/** Build a minimal WorkoutStructure with N work intervals (expanded). */
function makeStructure(workIntervals: number): WorkoutStructure {
  if (workIntervals <= 0) {
    // 0 reps → single continuo interval
    return {
      version: 1,
      steps: [
        { type: "interval", duration_s: 3600 },
      ],
    }
  }

  if (workIntervals === 1) {
    return {
      version: 1,
      steps: [{ type: "interval", duration_s: 3600 }],
    }
  }

  // Use repeats to produce N expanded work intervals
  return {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: workIntervals,
        children: [
          { type: "interval", duration_s: 300 },
          { type: "rest", duration_s: 60 },
        ],
      },
    ],
  }
}

// ---------------------------------------------------------------------------
// Candidate factories
// ---------------------------------------------------------------------------

function makeCandidate(
  overrides: Partial<PeldanoCandidate> & { workout_id: number; variation_index: number },
): PeldanoCandidate {
  return {
    block_id: overrides.workout_id * 10,
    level_n: 3,
    zone_volume_seconds: null,
    zone_volume_meters: null,
    structure: null,
    structure_status: null,
    ...overrides,
  }
}

/** Default criteria — override as needed per test. */
function makeCriteria(overrides: Partial<SelectionCriteria> = {}): SelectionCriteria {
  return {
    levelN: 3,
    continuityTarget: "continuo",
    targetZoneVolumeSeconds: 3600,
    targetZoneVolumeMeters: null,
    deloadVolumeTier: false,
    previousVariationIndex: null,
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// 1. deriveContinuity — continuity buckets
// ---------------------------------------------------------------------------

describe("deriveContinuity", () => {
  it("1a. 1 work interval → 'continuo'", () => {
    expect(deriveContinuity(makeStructure(1))).toBe("continuo")
  })

  it("1b. 2 work intervals → 'mixto'", () => {
    expect(deriveContinuity(makeStructure(2))).toBe("mixto")
  })

  it("1c. 3 work intervals → 'mixto'", () => {
    expect(deriveContinuity(makeStructure(3))).toBe("mixto")
  })

  it("1d. 4 work intervals → 'fragmentado'", () => {
    expect(deriveContinuity(makeStructure(4))).toBe("fragmentado")
  })

  it("1e. 8 work intervals → 'fragmentado'", () => {
    expect(deriveContinuity(makeStructure(8))).toBe("fragmentado")
  })

  it("1f. null structure → null", () => {
    expect(deriveContinuity(null)).toBeNull()
  })

  it("1g. undefined structure → null", () => {
    expect(deriveContinuity(undefined)).toBeNull()
  })

  it("1h. object without 'steps' → null", () => {
    expect(deriveContinuity({ foo: "bar" })).toBeNull()
  })

  it("1i. nested repeats expand correctly — 2 reps × 2 intervals = 4 → 'fragmentado'", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 2,
          children: [
            { type: "interval", duration_s: 300 },
            { type: "interval", duration_s: 120 },
          ],
        },
      ],
    }
    expect(deriveContinuity(s)).toBe("fragmentado")
  })
})

// ---------------------------------------------------------------------------
// 2. selectPeldano — exact-level preference
// ---------------------------------------------------------------------------

describe("selectPeldano — exact level preference", () => {
  it("2a. exact-level candidate beats closest-level candidate", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({
        workout_id: 1, variation_index: 1, level_n: 5, // further
        zone_volume_seconds: 3600,
        structure: makeStructure(1),
      }),
      makeCandidate({
        workout_id: 2, variation_index: 1, level_n: 3, // exact match
        zone_volume_seconds: 3600,
        structure: makeStructure(1),
      }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ levelN: 3 }))
    expect(result?.workout_id).toBe(2)
  })

  it("2b. when no exact level, picks closest (level 4 over level 6 for target N3)", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 6, zone_volume_seconds: 3600, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 1, level_n: 4, zone_volume_seconds: 3600, structure: makeStructure(1) }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ levelN: 3 }))
    expect(result?.workout_id).toBe(2)
  })
})

// ---------------------------------------------------------------------------
// 3. selectPeldano — volume matching
// ---------------------------------------------------------------------------

describe("selectPeldano — volume matching", () => {
  it("3a. picks candidate whose zone_volume_seconds is closest to target", () => {
    const target = 3600
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 1800, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 1, level_n: 3, zone_volume_seconds: 3500, structure: makeStructure(1) }), // closest
      makeCandidate({ workout_id: 3, variation_index: 1, level_n: 3, zone_volume_seconds: 5400, structure: makeStructure(1) }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ targetZoneVolumeSeconds: target }))
    expect(result?.workout_id).toBe(2)
  })

  it("3b. falls back to meters when seconds not available", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_meters: 500, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 1, level_n: 3, zone_volume_meters: 1900, structure: makeStructure(1) }), // closest to 2000
    ]

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: null,
      targetZoneVolumeMeters: 2000,
    }))
    expect(result?.workout_id).toBe(2)
  })
})

// ---------------------------------------------------------------------------
// 4. selectPeldano — stateful climb
// ---------------------------------------------------------------------------

describe("selectPeldano — stateful climb", () => {
  it("4a. climbs to next rung above previousVariationIndex", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 4000, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 3, variation_index: 3, level_n: 3, zone_volume_seconds: 4500, structure: makeStructure(1) }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ previousVariationIndex: 1 }))
    // Next rung above 1 is variation_index=2
    expect(result?.variation_index).toBe(2)
    expect(result?.workout_id).toBe(2)
  })

  it("4b. climbs to rung 3 when previous was 2", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 4000, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 3, variation_index: 3, level_n: 3, zone_volume_seconds: 4500, structure: makeStructure(1) }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ previousVariationIndex: 2 }))
    expect(result?.variation_index).toBe(3)
  })

  it("4c. no previousVariationIndex → picks best volume match (not forced to climb)", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(1) }), // exact match
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 5000, structure: makeStructure(1) }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ previousVariationIndex: null, targetZoneVolumeSeconds: 3600 }))
    expect(result?.workout_id).toBe(1)
  })

  it("4d. wraps to highest rung when already at the top", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3000, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 3, variation_index: 3, level_n: 3, zone_volume_seconds: 4200, structure: makeStructure(1) }),
    ]

    // previous = 3, which is the highest; should wrap to 3 (the highest available)
    const result = selectPeldano(candidates, makeCriteria({ previousVariationIndex: 3 }))
    expect(result?.variation_index).toBe(3)
  })
})

// ---------------------------------------------------------------------------
// 5. selectPeldano — deload tier
// ---------------------------------------------------------------------------

describe("selectPeldano — deload volume tier", () => {
  it("5a. deload=true picks the rung BELOW target volume (closest to target from below)", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 1800, structure: makeStructure(1) }), // below
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 3400, structure: makeStructure(1) }), // below, closest to 3600
      makeCandidate({ workout_id: 3, variation_index: 3, level_n: 3, zone_volume_seconds: 4500, structure: makeStructure(1) }), // above target
    ]

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: true,
    }))
    // Should pick workout_id=2 (3400s is highest below 3600s)
    expect(result?.workout_id).toBe(2)
  })

  it("5b. deload=true — all candidates above target → picks smallest volume", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 4000, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 5000, structure: makeStructure(1) }),
    ]

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: true,
    }))
    // All above → pick smallest (4000)
    expect(result?.workout_id).toBe(1)
  })

  it("5c. deload=false → picks closest, not below-target preference", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3400, structure: makeStructure(1) }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 3700, structure: makeStructure(1) }), // closest to 3600
    ]

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: false,
    }))
    expect(result?.workout_id).toBe(2)
  })

  // ── Degenerate catalog: every peldaño shares the SAME zone_volume_* ────────
  //
  // Production reality (assign-catalog-workouts.ts:347-374, measured 2026-07):
  // (family_id, level_id) is 1:1 with workout_blocks, so zone_volume_seconds/
  // meters is IDENTICAL across every variation_index of a family (1.402
  // consecutive pairs measured: 0 differ). When that happens, volume-based
  // ranking can't discriminate between rungs, and pickDeload used to fall
  // through to the LOWEST variation_index in the whole pool (via the
  // volume-tie variation_index tiebreak in the sort) instead of stepping down
  // ONE rung — "se desploma al 1 en vez de bajar UNO". These tests pin the fix:
  // same spirit as stepFamilyLadder's deload branch (Motor A) — exactly one
  // rung below previousVariationIndex, clamped at the floor (1).

  it("5d. empate total de volumen: baja EXACTAMENTE un peldaño (5→4), no se desploma al mínimo", () => {
    const candidates: PeldanoCandidate[] = [1, 2, 3, 4, 5].map((vi) =>
      makeCandidate({
        workout_id: vi,
        variation_index: vi,
        level_n: 3,
        zone_volume_seconds: 3600, // idéntico en los 5 peldaños — el caso real
        structure: makeStructure(1),
      }),
    )

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: true,
      previousVariationIndex: 5,
    }))

    expect(result?.variation_index).toBe(4)
    expect(result?.workout_id).toBe(4)
  })

  it("5e. empate total + previousVariationIndex=1 (ya en el suelo): se queda en 1", () => {
    const candidates: PeldanoCandidate[] = [1, 2, 3].map((vi) =>
      makeCandidate({
        workout_id: vi,
        variation_index: vi,
        level_n: 3,
        zone_volume_seconds: 3600,
        structure: makeStructure(1),
      }),
    )

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: true,
      previousVariationIndex: 1,
    }))

    expect(result?.variation_index).toBe(1)
  })

  it("5f. empate total + sin previousVariationIndex (primera vez): elige el peldaño más bajo disponible", () => {
    const candidates: PeldanoCandidate[] = [3, 5, 1].map((vi) =>
      makeCandidate({
        workout_id: vi,
        variation_index: vi,
        level_n: 3,
        zone_volume_seconds: 3600,
        structure: makeStructure(1),
      }),
    )

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: true,
      previousVariationIndex: null,
    }))

    expect(result?.variation_index).toBe(1)
  })

  it("5g. sin señal de volumen alguna (todo null): mismo paso-abajo de un peldaño, no colapsa por falta de datos", () => {
    const candidates: PeldanoCandidate[] = [1, 2, 3, 4].map((vi) =>
      makeCandidate({
        workout_id: vi,
        variation_index: vi,
        level_n: 3,
        zone_volume_seconds: null,
        zone_volume_meters: null,
        structure: makeStructure(1),
      }),
    )

    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600, // el criterio pide volumen, pero ningún candidato lo tiene
      deloadVolumeTier: true,
      previousVariationIndex: 4,
    }))

    expect(result?.variation_index).toBe(3)
  })

  it("5h. escalera con huecos: falta prev-1, baja al peldaño disponible más alto por debajo (nunca sube)", () => {
    const candidates: PeldanoCandidate[] = [1, 3, 6].map((vi) =>
      makeCandidate({
        workout_id: vi,
        variation_index: vi,
        level_n: 3,
        zone_volume_seconds: 3600,
        structure: makeStructure(1),
      }),
    )

    // previous=6 → target=5, pero no existe el 5 → cae al más alto por debajo (3).
    const result = selectPeldano(candidates, makeCriteria({
      targetZoneVolumeSeconds: 3600,
      deloadVolumeTier: true,
      previousVariationIndex: 6,
    }))

    expect(result?.variation_index).toBe(3)
  })
})

// ---------------------------------------------------------------------------
// 6. selectPeldano — unparsed fallback
// ---------------------------------------------------------------------------

describe("selectPeldano — unparsed fallback", () => {
  it("6a. all candidates have null structure → fallback by variation_index, climb from previous", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, structure: null }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, structure: null }),
      makeCandidate({ workout_id: 3, variation_index: 3, level_n: 3, structure: null }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ previousVariationIndex: 1 }))
    expect(result?.variation_index).toBe(2)
    expect(result?.workout_id).toBe(2)
  })

  it("6b. all null + no previous → picks lowest variation_index", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 5, variation_index: 5, level_n: 3, structure: null }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, structure: null }),
    ]

    const result = selectPeldano(candidates, makeCriteria({ previousVariationIndex: null }))
    expect(result?.variation_index).toBe(2)
    expect(result?.workout_id).toBe(2)
  })

  it("6c. deload=true + all null structure + previousVariationIndex=4 → does NOT advance to 5", () => {
    // Bug 6 regression: unparsedFallback must honour deloadVolumeTier.
    // With prev=4 and deload=true the result must be <=4, never 5.
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 2, level_n: 3, structure: null }),
      makeCandidate({ workout_id: 2, variation_index: 4, level_n: 3, structure: null }),
      makeCandidate({ workout_id: 3, variation_index: 5, level_n: 3, structure: null }),
    ]

    const result = selectPeldano(candidates, makeCriteria({
      deloadVolumeTier: true,
      previousVariationIndex: 4,
    }))
    // Must NOT climb to 5.
    expect(result?.variation_index).not.toBe(5)
    // Must maintain prev=4 (exact match exists) or fall to a lower rung.
    expect(result?.variation_index).toBeLessThanOrEqual(4)
    expect(result?.workout_id).toBe(2) // variation_index=4 is present → pick it
  })
})

// ---------------------------------------------------------------------------
// 7. selectPeldano — empty → null
// ---------------------------------------------------------------------------

describe("selectPeldano — empty candidates", () => {
  it("7a. returns null for empty candidate list", () => {
    expect(selectPeldano([], makeCriteria())).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 8. selectPeldano — no continuity match (best-effort fallback)
// ---------------------------------------------------------------------------

describe("selectPeldano — continuity mismatch fallback", () => {
  it("8a. when no candidate matches continuityTarget, falls back to full level pool + volume match", () => {
    // All candidates are 'fragmentado', but target is 'continuo'
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(6) }),
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 3500, structure: makeStructure(8) }), // closest to 3600
    ]

    const result = selectPeldano(candidates, makeCriteria({
      continuityTarget: "continuo",
      targetZoneVolumeSeconds: 3600,
    }))
    // Falls back to volume matching — workout_id=1 has 3600s (exact match)
    expect(result?.workout_id).toBe(1)
  })
})

// ---------------------------------------------------------------------------
// 9. selectPeldano — continuity type routing
// ---------------------------------------------------------------------------

describe("selectPeldano — continuity type routing", () => {
  it("9a. prefers 'mixto' candidate over 'continuo' when target is mixto", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(1) }), // continuo
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(2) }), // mixto ✓
      makeCandidate({ workout_id: 3, variation_index: 3, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(6) }), // fragmentado
    ]

    const result = selectPeldano(candidates, makeCriteria({ continuityTarget: "mixto" }))
    expect(result?.workout_id).toBe(2)
  })

  it("9b. prefers 'fragmentado' candidate when target is fragmentado", () => {
    const candidates: PeldanoCandidate[] = [
      makeCandidate({ workout_id: 1, variation_index: 1, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(1) }), // continuo
      makeCandidate({ workout_id: 2, variation_index: 2, level_n: 3, zone_volume_seconds: 3600, structure: makeStructure(4) }), // fragmentado ✓
    ]

    const result = selectPeldano(candidates, makeCriteria({ continuityTarget: "fragmentado" }))
    expect(result?.workout_id).toBe(2)
  })
})
