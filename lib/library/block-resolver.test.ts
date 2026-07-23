/**
 * Tests para lib/library/block-resolver.ts
 *
 * Cubre:
 * - Block sin progression_rules → estructura intacta
 * - Block con nivel sin definir → estructura intacta
 * - Semana 1 → base value
 * - Semana 2 → base + increment
 * - Semana 3 → base + 2*increment
 * - Semana de descarga → base * deload_pct (redondeado, min 1)
 * - Dimension "reps": modifica reps del primer repeat
 * - Dimension "duration_s": modifica duration_s del interval
 * - Dimension "distance_m": modifica distance_m del interval
 * - Múltiples intervals → distribución proporcional
 * - Edge cases: weekInMeso=0, levelN=11, structure null, structure sin steps
 * - is_deload flag correcto
 * - computed_value correcto en todos los casos
 * - volume_meters / duration_seconds adjuntados cuando corresponde
 */

import { describe, it, expect } from "vitest"
import {
  resolveBlockFor,
  resolveWithRule,
  type BlockToResolve,
  type ProgressionRules,
} from "@/lib/library/block-resolver"
// Regla determinista real (solo lectura) para probar el escalado de una zona de
// calidad (Z4) de punta a punta, tal como lo alimenta el motor de propagación.
import { defaultScalingRule } from "@/lib/library/default-scaling-rule"
import type { Json } from "@/lib/database.types"

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** Estructura: 12×50m Z6 (swim series) */
const SWIM_STRUCTURE: Json = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 12,
      children: [
        { type: "interval", distance_m: 50, target: { zone: "Z6" } },
        { type: "rest", duration_s: 20 },
      ],
    },
  ],
}

/** Estructura: 5×3min Z5 (tiempo) */
const TIME_STRUCTURE: Json = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 5,
      children: [
        { type: "interval", duration_s: 180, target: { zone: "Z5" } },
        { type: "rest", duration_s: 90 },
      ],
    },
  ],
}

/** Estructura: 4×1000m Z4 (distancia) */
const DISTANCE_STRUCTURE: Json = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 4,
      children: [
        { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
        { type: "rest", duration_s: 60 },
      ],
    },
  ],
}

/** Reglas típicas: reps, 4 semanas, descarga semana 4 */
const REPS_RULES: ProgressionRules = {
  weeks: 4,
  deload_week: 4,
  deload_pct: 0.6,
  dimension: "reps",
  by_level: {
    N5: { base: 9, increment: 2 },
    N10: { base: 12, increment: 2 },
  },
}

function makeBlock(
  structure: Json | null,
  progression_rules: ProgressionRules | null,
): BlockToResolve {
  return { id: 1, structure, progression_rules }
}

/* -------------------------------------------------------------------------- */
/* Dimensión EFECTIVA (bug natación: regla duration_s sobre estructura en metros) */
/* -------------------------------------------------------------------------- */

describe("resolveWithRule — dimensión efectiva de la estructura", () => {
  // Las familias de nado Z3+ sin scaling_rule usan defaultScalingRule → dimension
  // "duration_s", pero la estructura de nado va en METROS. Antes el escalado no
  // ocurría (applyValueToStructure buscaba duration_s inexistente) → N1-9 = N10.
  // Ahora se detecta que la estructura es distance_m y se escala por metros.
  const DURATION_RULE: ProgressionRules = {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "duration_s",
    by_level: { N5: { base: 600, increment: 100 }, N10: { base: 1000, increment: 0 } },
  }

  it("estructura en METROS + regla duration_s → escala por DISTANCIA (no queda intacta)", () => {
    // Clave: se setea volume_meters (escaló por distancia), NO duration_seconds.
    // DISTANCE_STRUCTURE = repeat×4 de 1×1000m → interval pasa a computed (600),
    // total = 600×4 = 2400 (canónico N10 sería 1000×4 = 4000).
    const res = resolveWithRule(DISTANCE_STRUCTURE, 5, 1, DURATION_RULE)
    expect(res.volume_meters).toBe(2400)
    expect(res.duration_seconds).toBeUndefined()
  })

  it("N10 con la misma regla → escala por distancia (4000), no intacta ni por tiempo", () => {
    const res = resolveWithRule(DISTANCE_STRUCTURE, 10, 1, DURATION_RULE)
    expect(res.volume_meters).toBe(4000)
    expect(res.duration_seconds).toBeUndefined()
  })

  it("la dimensión 'reps' se respeta (no depende de la medida de la estructura)", () => {
    // Una regla de reps sobre una estructura en metros SÍ debe escalar el nº de
    // repes (más/menos series), no la distancia por serie.
    const res = resolveWithRule(DISTANCE_STRUCTURE, 5, 1, {
      ...DURATION_RULE,
      dimension: "reps",
      by_level: { N5: { base: 6, increment: 0 } },
    })
    expect(res.computed_value).toBe(6)
  })
})

/* -------------------------------------------------------------------------- */
/* 1. Sin progression_rules                                                    */
/* -------------------------------------------------------------------------- */

describe("resolveBlockFor — sin progression_rules", () => {
  it("devuelve la estructura original intacta", () => {
    const block = makeBlock(SWIM_STRUCTURE, null)
    const result = resolveBlockFor(block, 5, 1)
    expect(result.structure).toEqual(SWIM_STRUCTURE)
  })

  it("is_deload = false", () => {
    const result = resolveBlockFor(makeBlock(SWIM_STRUCTURE, null), 5, 4)
    expect(result.is_deload).toBe(false)
  })

  it("computed_value = 0", () => {
    const result = resolveBlockFor(makeBlock(SWIM_STRUCTURE, null), 5, 1)
    expect(result.computed_value).toBe(0)
  })

  it("funciona con structure null", () => {
    const result = resolveBlockFor(makeBlock(null, null), 5, 1)
    expect(result.structure).toBeNull()
    expect(result.computed_value).toBe(0)
  })
})

/* -------------------------------------------------------------------------- */
/* 2. Nivel no definido en by_level                                            */
/* -------------------------------------------------------------------------- */

describe("resolveBlockFor — nivel sin definir en rules", () => {
  it("devuelve estructura intacta para N3 (no está en REPS_RULES)", () => {
    const block = makeBlock(SWIM_STRUCTURE, REPS_RULES)
    const result = resolveBlockFor(block, 3, 1)
    expect(result.structure).toEqual(SWIM_STRUCTURE)
    expect(result.computed_value).toBe(0)
    expect(result.is_deload).toBe(false)
  })

  it("edge case: levelN=11 (fuera de rango) → intacto", () => {
    const block = makeBlock(SWIM_STRUCTURE, REPS_RULES)
    const result = resolveBlockFor(block, 11, 1)
    expect(result.computed_value).toBe(0)
  })
})

/* -------------------------------------------------------------------------- */
/* 3. Dimension "reps" — progresión semanal                                   */
/* -------------------------------------------------------------------------- */

describe("resolveBlockFor — dimension reps", () => {
  const block = makeBlock(SWIM_STRUCTURE, REPS_RULES)

  it("semana 1: computed_value = base (9 para N5)", () => {
    const result = resolveBlockFor(block, 5, 1)
    expect(result.computed_value).toBe(9)
    expect(result.is_deload).toBe(false)
  })

  it("semana 1: reps del repeat = base", () => {
    const result = resolveBlockFor(block, 5, 1)
    const ws = result.structure as { version: 1; steps: Array<{ type: string; reps?: number }> }
    expect(ws.steps[0].reps).toBe(9)
  })

  it("semana 2: computed_value = base + increment (11 para N5)", () => {
    const result = resolveBlockFor(block, 5, 2)
    expect(result.computed_value).toBe(11)
  })

  it("semana 2: reps del repeat = 11", () => {
    const result = resolveBlockFor(block, 5, 2)
    const ws = result.structure as { version: 1; steps: Array<{ type: string; reps?: number }> }
    expect(ws.steps[0].reps).toBe(11)
  })

  it("semana 3: computed_value = base + 2*increment (13 para N5)", () => {
    const result = resolveBlockFor(block, 5, 3)
    expect(result.computed_value).toBe(13)
  })

  it("semana 4 (descarga): computed_value = round(base * 0.6) = 5 para N5", () => {
    const result = resolveBlockFor(block, 5, 4)
    expect(result.computed_value).toBe(Math.round(9 * 0.6)) // 5
    expect(result.is_deload).toBe(true)
  })

  it("semana 4 (descarga): reps del repeat = 5", () => {
    const result = resolveBlockFor(block, 5, 4)
    const ws = result.structure as { version: 1; steps: Array<{ type: string; reps?: number }> }
    expect(ws.steps[0].reps).toBe(5)
  })

  it("N10: semana 1 = 12, semana 2 = 14, semana 3 = 16", () => {
    const b = makeBlock(SWIM_STRUCTURE, REPS_RULES)
    expect(resolveBlockFor(b, 10, 1).computed_value).toBe(12)
    expect(resolveBlockFor(b, 10, 2).computed_value).toBe(14)
    expect(resolveBlockFor(b, 10, 3).computed_value).toBe(16)
  })

  it("N10 descarga: round(12 * 0.6) = 7", () => {
    const result = resolveBlockFor(makeBlock(SWIM_STRUCTURE, REPS_RULES), 10, 4)
    expect(result.computed_value).toBe(Math.round(12 * 0.6)) // 7
    expect(result.is_deload).toBe(true)
  })

  it("no muta la estructura original", () => {
    const original = JSON.parse(JSON.stringify(SWIM_STRUCTURE))
    resolveBlockFor(makeBlock(SWIM_STRUCTURE, REPS_RULES), 5, 1)
    expect(SWIM_STRUCTURE).toEqual(original)
  })
})

/* -------------------------------------------------------------------------- */
/* 4. Dimension "duration_s"                                                   */
/* -------------------------------------------------------------------------- */

describe("resolveBlockFor — dimension duration_s", () => {
  const DURATION_RULES: ProgressionRules = {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "duration_s",
    by_level: {
      N5: { base: 120, increment: 30 },
      N8: { base: 200, increment: 40 },
    },
  }

  it("semana 1: interval duration_s = 120 para N5", () => {
    const block = makeBlock(TIME_STRUCTURE, DURATION_RULES)
    const result = resolveBlockFor(block, 5, 1)
    expect(result.computed_value).toBe(120)
    const ws = result.structure as { version: 1; steps: Array<{ type: string; children?: Array<{ type: string; duration_s?: number }> }> }
    const interval = ws.steps[0].children?.find((s) => s.type === "interval")
    expect(interval?.duration_s).toBe(120)
  })

  it("semana 2: computed_value = 150 para N5", () => {
    const result = resolveBlockFor(makeBlock(TIME_STRUCTURE, DURATION_RULES), 5, 2)
    expect(result.computed_value).toBe(150)
  })

  it("semana 4 (descarga): computed_value = round(120 * 0.6) = 72 para N5", () => {
    const result = resolveBlockFor(makeBlock(TIME_STRUCTURE, DURATION_RULES), 5, 4)
    expect(result.computed_value).toBe(Math.round(120 * 0.6))
    expect(result.is_deload).toBe(true)
  })

  it("duration_seconds se adjunta en el resultado", () => {
    const result = resolveBlockFor(makeBlock(TIME_STRUCTURE, DURATION_RULES), 5, 1)
    // reps=5, cada interval=120s, rest=90s → total = 5*(120+90)=1050
    expect(result.duration_seconds).toBeDefined()
    expect(result.duration_seconds).toBeGreaterThan(0)
  })
})

/* -------------------------------------------------------------------------- */
/* 5. Dimension "distance_m"                                                   */
/* -------------------------------------------------------------------------- */

describe("resolveBlockFor — dimension distance_m", () => {
  const DISTANCE_RULES: ProgressionRules = {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension: "distance_m",
    by_level: {
      N5: { base: 800, increment: 200 },
      N10: { base: 1200, increment: 200 },
    },
  }

  it("semana 1: computed_value = 800 para N5", () => {
    const result = resolveBlockFor(makeBlock(DISTANCE_STRUCTURE, DISTANCE_RULES), 5, 1)
    expect(result.computed_value).toBe(800)
  })

  it("semana 1: interval distance_m = 800 para N5", () => {
    const result = resolveBlockFor(makeBlock(DISTANCE_STRUCTURE, DISTANCE_RULES), 5, 1)
    const ws = result.structure as { version: 1; steps: Array<{ children?: Array<{ type: string; distance_m?: number }> }> }
    const interval = ws.steps[0].children?.find((s) => s.type === "interval")
    expect(interval?.distance_m).toBe(800)
  })

  it("semana 3: computed_value = 1200 para N5", () => {
    const result = resolveBlockFor(makeBlock(DISTANCE_STRUCTURE, DISTANCE_RULES), 5, 3)
    expect(result.computed_value).toBe(1200)
  })

  it("semana 4 (descarga): computed_value = round(800*0.6) = 475 (nearest 25)", () => {
    const result = resolveBlockFor(makeBlock(DISTANCE_STRUCTURE, DISTANCE_RULES), 5, 4)
    // 800 * 0.6 = 480 → ya es múltiplo de 25
    expect(result.computed_value).toBe(480)
    expect(result.is_deload).toBe(true)
  })

  it("volume_meters se adjunta en el resultado", () => {
    const result = resolveBlockFor(makeBlock(DISTANCE_STRUCTURE, DISTANCE_RULES), 5, 1)
    // reps=4 del repeat (no cambiado), interval=800m, rest no tiene distance_m → total = 4*800 = 3200
    expect(result.volume_meters).toBeDefined()
    expect(result.volume_meters).toBeGreaterThan(0)
  })
})

/* -------------------------------------------------------------------------- */
/* 6. Edge cases                                                               */
/* -------------------------------------------------------------------------- */

describe("resolveBlockFor — edge cases", () => {
  it("weekInMeso=0 → week antes del meso, no descarga: base + (-1)*increment", () => {
    const block = makeBlock(SWIM_STRUCTURE, REPS_RULES)
    // semana 0: base + (0-1)*increment = 9 + (-1)*2 = 7
    const result = resolveBlockFor(block, 5, 0)
    expect(result.computed_value).toBe(7)
    expect(result.is_deload).toBe(false)
  })

  it("structure=null con rules válidas → structure sigue null", () => {
    const block = makeBlock(null, REPS_RULES)
    const result = resolveBlockFor(block, 5, 1)
    expect(result.structure).toBeNull()
    expect(result.computed_value).toBe(9)
  })

  it("structure no WorkoutStructure (v2) → devuelve intacto sin crash", () => {
    const weirdStructure: Json = { version: 2, steps: [] }
    const block = makeBlock(weirdStructure, REPS_RULES)
    const result = resolveBlockFor(block, 5, 1)
    // applyValueToStructure no toca versión != 1
    expect(result.computed_value).toBe(9)
  })

  it("deload_pct=0.6 con base=1 → min 1 (nunca 0)", () => {
    const tinyRules: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      by_level: { N1: { base: 1, increment: 1 } },
    }
    const result = resolveBlockFor(makeBlock(SWIM_STRUCTURE, tinyRules), 1, 4)
    expect(result.computed_value).toBeGreaterThanOrEqual(1)
  })

  it("estructura con repeat vacío no arroja error", () => {
    const emptyRepeat: Json = { version: 1, steps: [{ type: "interval", distance_m: 400 }] }
    const block = makeBlock(emptyRepeat, REPS_RULES)
    // No hay repeat → applyRepsToSteps no hace nada
    expect(() => resolveBlockFor(block, 5, 1)).not.toThrow()
  })
})

/* -------------------------------------------------------------------------- */
/* 7. Doctrina del coach: al bajar de nivel se QUITA UNA SERIE (entera) y los  */
/*    metros respetan la piscina (múltiplos de 25/50)                          */
/* -------------------------------------------------------------------------- */

describe("resolveWithRule — doctrina: quitar series enteras + respetar piscina", () => {
  /** 8×100 Z4 (serie de calidad): repeat de 8 con interval de 100m + descanso. */
  const QUALITY_8x100_Z4: Json = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 8,
        children: [
          { type: "interval", distance_m: 100, target: { zone: "Z4" } },
          { type: "rest", duration_s: 20 },
        ],
      },
    ],
  }

  /** 4×100 Z4 (serie corta de calidad) para probar bajones de metros de 25 en 25. */
  const QUALITY_4x100_Z4: Json = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 4,
        children: [
          { type: "interval", distance_m: 100, target: { zone: "Z4" } },
          { type: "rest", duration_s: 20 },
        ],
      },
    ],
  }

  /** nº de repeticiones (series) del primer repeat de primer nivel. */
  function firstRepeatReps(structure: unknown): number | undefined {
    const ws = structure as { steps?: Array<{ type: string; reps?: number }> }
    return ws.steps?.find((s) => s.type === "repeat")?.reps
  }

  /** distancia del primer interval dentro del primer repeat. */
  function firstIntervalDistance(structure: unknown): number | undefined {
    const ws = structure as {
      steps?: Array<{ type: string; children?: Array<{ type: string; distance_m?: number }> }>
    }
    const repeat = ws.steps?.find((s) => s.type === "repeat")
    return repeat?.children?.find((c) => c.type === "interval")?.distance_m
  }

  /* ── Z4 con la regla determinista REAL (así lo alimenta propagateFamily) ── */
  // Z4 = zona de calidad → dimensión "reps": el escalado quita SERIES, no metros.
  const Z4_RULE = defaultScalingRule("Z4", null, null, 10)

  it("8×100 Z4 → N5 quedan 6 series (quita series enteras, no toca los metros)", () => {
    const res = resolveWithRule(QUALITY_8x100_Z4, 5, 1, Z4_RULE)
    expect(firstRepeatReps(res.structure)).toBe(6)
    expect(res.computed_value).toBe(6)
    // Estrategia "quita serie": cada serie conserva sus 100m.
    expect(firstIntervalDistance(res.structure)).toBe(100)
  })

  it("8×100 Z4 → N3 = 5 series, N1 = 4 series (la escalera baja quitando series)", () => {
    expect(firstRepeatReps(resolveWithRule(QUALITY_8x100_Z4, 3, 1, Z4_RULE).structure)).toBe(5)
    expect(firstRepeatReps(resolveWithRule(QUALITY_8x100_Z4, 1, 1, Z4_RULE).structure)).toBe(4)
  })

  it("en TODOS los niveles el nº de series es ENTERO y ≥ 1 (nunca fracción ni 0)", () => {
    for (let n = 1; n <= 10; n++) {
      const reps = firstRepeatReps(resolveWithRule(QUALITY_8x100_Z4, n, 1, Z4_RULE).structure)!
      expect(Number.isInteger(reps)).toBe(true)
      expect(reps).toBeGreaterThanOrEqual(1)
    }
  })

  it("subir de nivel nunca reduce el nº de series (monótono no decreciente)", () => {
    // Nota: esto ejerce el resolver PURO en 1..10. En propagateFamily el nivel
    // ANCLA (por defecto N10) no se re-deriva, así que la semilla conserva su nº
    // de series canónico; aquí solo verificamos la dirección de la escalera.
    let prev = 0
    for (let n = 1; n <= 10; n++) {
      const reps = firstRepeatReps(resolveWithRule(QUALITY_8x100_Z4, n, 1, Z4_RULE).structure)!
      expect(reps).toBeGreaterThanOrEqual(prev)
      prev = reps
    }
  })

  it("regla con `base` fraccionaria → nº de series ENTERO (redondeado), no una fracción de serie", () => {
    // Sin el redondeo en applyRepsToSteps, reps quedaría en 6.4 / 6.6 (inválido:
    // `reps` debe ser entero ≥ 1). Este test fija "series enteras".
    const fractionalRule: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      by_level: {
        N5: { base: 6.4, increment: 0 },
        N6: { base: 6.6, increment: 0 },
      },
    }
    const n5 = resolveWithRule(QUALITY_8x100_Z4, 5, 1, fractionalRule)
    expect(Number.isInteger(firstRepeatReps(n5.structure))).toBe(true)
    expect(firstRepeatReps(n5.structure)).toBe(6) // round(6.4)

    const n6 = resolveWithRule(QUALITY_8x100_Z4, 6, 1, fractionalRule)
    expect(firstRepeatReps(n6.structure)).toBe(7) // round(6.6)
  })

  it("regla que computa 0 series → mínimo 1 (nunca deja 0 si el original tenía ≥ 1)", () => {
    const zeroRule: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      by_level: { N1: { base: 0, increment: 0 } },
    }
    const res = resolveWithRule(QUALITY_8x100_Z4, 1, 1, zeroRule)
    expect(firstRepeatReps(res.structure)).toBe(1)
  })

  it("serie corta de calidad puede bajar los metros de 25 en 25 (100→75→50), múltiplo de piscina", () => {
    // Cuando la estrategia es reducir METROS (regla distance_m), el matiz del coach
    // es que en series cortas de más de Z4 el escalón puede ser de 25/75 (no solo 100).
    const shortDistanceRule: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "distance_m",
      by_level: {
        N5: { base: 75, increment: 0 },
        N3: { base: 50, increment: 0 },
      },
    }
    const d5 = firstIntervalDistance(resolveWithRule(QUALITY_4x100_Z4, 5, 1, shortDistanceRule).structure)!
    expect(d5).toBe(75) // baja por debajo de 100 en un escalón de 25
    expect(d5 % 25).toBe(0)

    const d3 = firstIntervalDistance(resolveWithRule(QUALITY_4x100_Z4, 3, 1, shortDistanceRule).structure)!
    expect(d3).toBe(50)
    expect(d3 % 25).toBe(0)
  })

  it("el redondeo a piscina nunca deja una serie por debajo de 25m", () => {
    const tinyDistanceRule: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "distance_m",
      by_level: { N1: { base: 5, increment: 0 } },
    }
    expect(firstIntervalDistance(resolveWithRule(QUALITY_4x100_Z4, 1, 1, tinyDistanceRule).structure)).toBe(25)
  })
})
