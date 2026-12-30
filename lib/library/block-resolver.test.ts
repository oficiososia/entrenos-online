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
 * - MODO RELATIVO (§8): la semilla manda — dos estructuras distintas producen
 *   escaleras distintas; monotonía por nivel con ancla 8 y 10; el aeróbico no
 *   progresa por semana; la calidad conserva las series y mueve la medida;
 *   `10x200 Z2` no se convierte en `10x3600`; el modo absoluto es retrocompatible
 * - Cuantización a unidad legible (§9): minutos / medios minutos / 5" / 25 m
 * - Progresión de DENSIDAD (§10): Z7/Z8 acortan el descanso sin tocar el trabajo
 */

import { describe, it, expect } from "vitest"
import {
  resolveBlockFor,
  resolveWithRule,
  type BlockToResolve,
  type ProgressionRules,
} from "@/lib/library/block-resolver"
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
/* Reglas RELATIVAS del test (factores por nivel, N10 = 1.00)                  */
/* -------------------------------------------------------------------------- */

/** Factor de cada nivel, N1…N10, por tipo de zona. */
const FACTORES = {
  aerobico: [0.5, 0.56, 0.62, 0.67, 0.72, 0.77, 0.83, 0.89, 0.94, 1],
  umbral: [0.45, 0.51, 0.57, 0.62, 0.68, 0.74, 0.8, 0.86, 0.93, 1],
  calidad: [0.364, 0.364, 0.436, 0.458, 0.553, 0.661, 0.727, 0.806, 0.909, 1],
  alta: [0.4, 0.4, 0.5, 0.5, 0.6, 0.6, 0.8, 0.8, 1, 1],
}

/**
 * Qué mueve la regla en cada zona: la MEDIDA de la serie (`duration_s`) o el nº
 * de series (`reps`), cuánto crece por semana (fracción de la base) y si acorta
 * el descanso.
 */
const POR_ZONA: Record<
  string,
  Pick<ProgressionRules, "dimension" | "rest_progression"> & { factores: number[]; crece: number }
> = {
  Z1: { factores: FACTORES.aerobico, dimension: "duration_s", crece: 0 },
  Z2: { factores: FACTORES.aerobico, dimension: "duration_s", crece: 0 },
  Z3: { factores: FACTORES.umbral, dimension: "duration_s", crece: 0.1 },
  Z4: { factores: FACTORES.calidad, dimension: "duration_s", crece: 0.1 },
  Z5: { factores: FACTORES.calidad, dimension: "duration_s", crece: 0.1 },
  Z6: { factores: FACTORES.alta, dimension: "reps", crece: 0.1 },
  Z8: {
    factores: FACTORES.alta,
    dimension: "reps",
    crece: 0,
    rest_progression: { factor_per_week: 0.75, min_s: 30 },
  },
}

/** La regla relativa de una zona; `ancla` es el nivel que vale 1.00 (la semilla). */
function reglaRelativa(zona: string, ancla = 10): ProgressionRules {
  const { factores, crece, dimension, rest_progression } = POR_ZONA[zona]
  const r4 = (n: number) => Math.round(n * 10000) / 10000
  const by_level: ProgressionRules["by_level"] = {}
  factores.forEach((f, i) => {
    const base = r4(f / factores[ancla - 1])
    by_level[`N${i + 1}`] = { base, increment: r4(base * crece) }
  })
  return {
    weeks: 4,
    deload_week: 4,
    deload_pct: 0.6,
    dimension,
    mode: "relative",
    by_level,
    ...(rest_progression ? { rest_progression } : {}),
  }
}

/* -------------------------------------------------------------------------- */
/* Dimensión EFECTIVA (bug natación: regla duration_s sobre estructura en metros) */
/* -------------------------------------------------------------------------- */

describe("resolveWithRule — dimensión efectiva de la estructura", () => {
  // Una regla puede venir con dimension "duration_s" y la estructura de nado ir
  // en METROS. Antes el escalado no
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

  // CAMBIADO con la cuantización a unidad legible: la descarga de 120 s es
  // 120×0.6 = 72 s = 1'12". Nadie prescribe 1'12": `quantizeForDimension` lo
  // deja en 1' (medio minuto es la unidad entre 30" y 3'). Es el único número
  // que se mueve en modo ABSOLUTO, y solo porque el valor crudo era ilegible.
  it("semana 4 (descarga): 120×0.6 = 72 s → 60 s (unidad legible: medio minuto)", () => {
    const result = resolveBlockFor(makeBlock(TIME_STRUCTURE, DURATION_RULES), 5, 4)
    expect(result.computed_value).toBe(60)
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

  // CAMBIADO (incoherencia vieja, ya visible en el título del test): 800×0.6 =
  // 480, que NO es múltiplo de 25. Antes `computed_value` decía 480 mientras la
  // estructura recibía 475 — el resolver reportaba un número que no era el que
  // había escrito. Con la cuantización, `computed_value` y la estructura dicen
  // lo mismo: 475.
  it("semana 4 (descarga): 800×0.6 = 480 → 475 m (múltiplo de piscina) y coincide con la estructura", () => {
    const result = resolveBlockFor(makeBlock(DISTANCE_STRUCTURE, DISTANCE_RULES), 5, 4)
    expect(result.computed_value).toBe(475)
    expect(result.is_deload).toBe(true)
    const ws = result.structure as { steps: Array<{ children?: Array<{ type: string; distance_m?: number }> }> }
    expect(ws.steps[0].children?.find((s) => s.type === "interval")?.distance_m).toBe(475)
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

  /** 8×100 Z6 (serie de zona alta): misma forma, otra zona → otra palanca. */
  const QUALITY_8x100_Z6: Json = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 8,
        children: [
          { type: "interval", distance_m: 100, target: { zone: "Z6" } },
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

  /* ── Reglas relativas por zona (`reglaRelativa`) ────────────────────────── */
  // CAMBIO DE PALANCA (medido sobre 2.466 entrenos del entrenador):
  // - Z4/Z5 (CALIDAD) → conserva el nº de series y cambia su MEDIDA. Antes esta
  //   sección afirmaba "8 series → N5=6, N3=5, N1=4"; esos números salían del
  //   `REFERENCE_VALUE = 10` constante de la regla, no de la semilla — la misma
  //   escalera para `8x100`, `4x1'` o `14x50`. Ya no: la semilla manda.
  // - Z6 (ALTA) → ahí sí la palanca es el nº de series.
  const Z4_RULE = reglaRelativa("Z4")
  const Z6_RULE = reglaRelativa("Z6")

  it("8×100 Z4 → N5 conserva las 8 SERIES y baja la MEDIDA (100 → 50 m)", () => {
    const res = resolveWithRule(QUALITY_8x100_Z4, 5, 1, Z4_RULE)
    // Doctrina medida: el nº de repeticiones apenas se mueve; lo que cae es el
    // volumen (N5 = 0.553 → 100 × 0.553 = 55.3 m → 50 m, múltiplo de piscina).
    expect(firstRepeatReps(res.structure)).toBe(8)
    expect(firstIntervalDistance(res.structure)).toBe(50)
    expect(res.computed_value).toBe(50)
  })

  it("8×100 Z4 → la escalera de MEDIDA baja por niveles y respeta la piscina", () => {
    const escalera = Array.from({ length: 10 }, (_, i) =>
      firstIntervalDistance(resolveWithRule(QUALITY_8x100_Z4, i + 1, 1, Z4_RULE).structure)!,
    )
    expect(escalera).toEqual([25, 25, 50, 50, 50, 75, 75, 75, 100, 100])
    for (const m of escalera) expect(m % 25).toBe(0)
    // Y las 8 series se conservan en TODOS los niveles.
    for (let n = 1; n <= 10; n++) {
      expect(firstRepeatReps(resolveWithRule(QUALITY_8x100_Z4, n, 1, Z4_RULE).structure)).toBe(8)
    }
  })

  it("8×100 Z6 → la escalera quita SERIES enteras y NO toca los metros", () => {
    // Z6 highzone medido = [0.40,0.40,0.50,0.50,0.60,0.60,0.80,0.80,1.00,1.00]
    // sobre una semilla de 8 series → 3,3,4,4,5,5,6,6,8,8.
    const escalera = Array.from({ length: 10 }, (_, i) =>
      firstRepeatReps(resolveWithRule(QUALITY_8x100_Z6, i + 1, 1, Z6_RULE).structure)!,
    )
    expect(escalera).toEqual([3, 3, 4, 4, 5, 5, 6, 6, 8, 8])
    // Cada serie conserva sus 100 m: la palanca es el nº de series.
    expect(firstIntervalDistance(resolveWithRule(QUALITY_8x100_Z6, 1, 1, Z6_RULE).structure)).toBe(100)
  })

  it("en TODOS los niveles el nº de series es ENTERO y ≥ 1 (nunca fracción ni 0)", () => {
    for (let n = 1; n <= 10; n++) {
      const reps = firstRepeatReps(resolveWithRule(QUALITY_8x100_Z6, n, 1, Z6_RULE).structure)!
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
      const reps = firstRepeatReps(resolveWithRule(QUALITY_8x100_Z6, n, 1, Z6_RULE).structure)!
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

/* -------------------------------------------------------------------------- */
/* 8. Modo RELATIVO: la SEMILLA manda (el fix del motor de escalado)           */
/* -------------------------------------------------------------------------- */

/**
 * El bug que esta sección fija: en modo absoluto la regla genérica no conocía la
 * estructura y emitía una constante (10 reps / 3600 s). Consecuencias medidas:
 * `8x100`, `4x1'` y `14x50` producían la MISMA escalera; `10x200 Z2` salía como
 * `10x3600` (36 km); un `45'` se encogía a `60'`. Con `mode: "relative"` los
 * `base`/`increment` son factores y el valor sale de medir la semilla.
 */
describe("resolveWithRule — modo relativo: la semilla manda", () => {
  /* helpers de lectura de estructura */
  const reps = (s: unknown) =>
    (s as { steps?: Array<{ type: string; reps?: number }> }).steps?.find((x) => x.type === "repeat")?.reps
  const perRepDistance = (s: unknown) => {
    const ws = s as { steps?: Array<{ type: string; children?: Array<{ type: string; distance_m?: number }> }> }
    const r = ws.steps?.find((x) => x.type === "repeat")
    return r?.children?.find((c) => c.type === "interval")?.distance_m
  }
  const perRepDuration = (s: unknown) => {
    const ws = s as {
      steps?: Array<{ type: string; duration_s?: number; children?: Array<{ type: string; duration_s?: number }> }>
    }
    const r = ws.steps?.find((x) => x.type === "repeat")
    if (r) return r.children?.find((c) => c.type === "interval")?.duration_s
    return ws.steps?.find((x) => x.type === "interval")?.duration_s
  }

  /** Serie de nado: N series de M metros con descanso. */
  function swimSeries(n: number, meters: number, zone: string, restS = 20): Json {
    return {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: n,
          children: [
            { type: "interval", distance_m: meters, target: { zone } },
            { type: "rest", duration_s: restS },
          ],
        },
      ],
    } as unknown as Json
  }

  /** Continuo sin repeat: un solo interval de N segundos. */
  function continuo(seconds: number, zone: string): Json {
    return {
      version: 1,
      steps: [{ type: "interval", duration_s: seconds, target: { zone } }],
    } as unknown as Json
  }

  /* ── (a) dos semillas distintas → dos escaleras distintas ──────────────── */

  it("(a) 8x100 y 14x50 producen escaleras DISTINTAS — la semilla entra en el cálculo", () => {
    const z6 = reglaRelativa("Z6") //  zona alta → palanca = nº de series
    const s8x100 = swimSeries(8, 100, "Z6")
    const s14x50 = swimSeries(14, 50, "Z6")

    const esc8 = Array.from({ length: 10 }, (_, i) => reps(resolveWithRule(s8x100, i + 1, 1, z6).structure))
    const esc14 = Array.from({ length: 10 }, (_, i) => reps(resolveWithRule(s14x50, i + 1, 1, z6).structure))

    expect(esc8).toEqual([3, 3, 4, 4, 5, 5, 6, 6, 8, 8]) //     8 series × [0.40…1.00]
    expect(esc14).toEqual([6, 6, 7, 7, 8, 8, 11, 11, 14, 14]) // 14 series × idem
    expect(esc8).not.toEqual(esc14)
  })

  it("(a-bis) también en zona de CALIDAD: 8x100 y 14x50 dan medidas distintas", () => {
    const z4 = reglaRelativa("Z4")
    const esc8 = Array.from({ length: 10 }, (_, i) =>
      perRepDistance(resolveWithRule(swimSeries(8, 100, "Z4"), i + 1, 1, z4).structure),
    )
    const esc14 = Array.from({ length: 10 }, (_, i) =>
      perRepDistance(resolveWithRule(swimSeries(14, 50, "Z4"), i + 1, 1, z4).structure),
    )
    expect(esc8).not.toEqual(esc14)
    // La semilla de 50 m ya está cerca del suelo de piscina: se comprime contra
    // los 25 m en los niveles bajos. Es el redondeo de piscina, no un bug.
    expect(esc8[0]).toBe(25)
    expect(esc8[9]).toBe(100)
    expect(esc14[9]).toBe(50)
  })

  /* ── (b) monotonía por nivel con ancla 8 y 10 ──────────────────────────── */

  it("(b) la escalera es monótona no decreciente por nivel, con ancla 10 y con ancla 8", () => {
    const seeds: Array<[string, Json]> = [
      ["8x100 nado", swimSeries(8, 100, "Z4")],
      ["14x50 nado", swimSeries(14, 50, "Z6")],
      ["5x3' bici", TIME_STRUCTURE],
      ["4x1000 m", DISTANCE_STRUCTURE],
    ]
    for (const zone of ["Z2", "Z3", "Z4", "Z6", "Z8"]) {
      for (const anchor of [8, 10]) {
        const rule = reglaRelativa(zone, anchor)
        for (const [label, seed] of seeds) {
          let prev = -1
          for (let n = 1; n <= 10; n++) {
            const v = resolveWithRule(seed, n, 1, rule).computed_value
            expect(v, `${label} ${zone} ancla ${anchor} N${n}`).toBeGreaterThanOrEqual(prev)
            prev = v
          }
        }
      }
    }
  })

  it("(b-bis) el nivel ANCLA conserva la semilla intacta (factor 1.00)", () => {
    for (const anchor of [3, 6, 8, 10]) {
      const rule = reglaRelativa("Z6", anchor)
      const res = resolveWithRule(swimSeries(8, 100, "Z6"), anchor, 1, rule)
      expect(reps(res.structure), `ancla ${anchor}`).toBe(8)
    }
  })

  /* ── (c) el aeróbico NO progresa entre semanas ─────────────────────────── */

  it("(c) aeróbico Z1/Z2: semanas 1-3 IDÉNTICAS (escala por nivel, no por semana)", () => {
    // Doctrina P13: zona + duración es la prescripción completa.
    for (const zone of ["Z1", "Z2"]) {
      const rule = reglaRelativa(zone)
      const seed = continuo(2700, zone)
      const w1 = resolveWithRule(seed, 5, 1, rule)
      const w2 = resolveWithRule(seed, 5, 2, rule)
      const w3 = resolveWithRule(seed, 5, 3, rule)
      expect(w2.structure).toEqual(w1.structure)
      expect(w3.structure).toEqual(w1.structure)
      expect(w2.computed_value).toBe(w1.computed_value)
      expect(w3.computed_value).toBe(w1.computed_value)
      // La descarga SÍ baja (descargar no es progresar).
      const w4 = resolveWithRule(seed, 5, 4, rule)
      expect(w4.is_deload).toBe(true)
      expect(w4.computed_value).toBeLessThan(w1.computed_value)
    }
  })

  it("(c-bis) una zona que SÍ progresa (Z4) crece de la semana 1 a la 3", () => {
    const rule = reglaRelativa("Z4")
    const seed = swimSeries(6, 400, "Z4")
    const w1 = resolveWithRule(seed, 10, 1, rule).computed_value
    const w3 = resolveWithRule(seed, 10, 3, rule).computed_value
    expect(w3).toBeGreaterThan(w1)
  })

  /* ── (d) calidad: conserva las series, cambia la medida ────────────────── */

  it("(d) Z4/Z5 conservan el nº de REPETICIONES y cambian su MEDIDA", () => {
    for (const zone of ["Z4", "Z5"]) {
      const rule = reglaRelativa(zone)
      const seed = swimSeries(8, 100, zone)
      const medidas = new Set<number | undefined>()
      for (let n = 1; n <= 10; n++) {
        const res = resolveWithRule(seed, n, 1, rule)
        expect(reps(res.structure), `${zone} N${n}`).toBe(8) // las series NO se tocan
        medidas.add(perRepDistance(res.structure))
      }
      expect(medidas.size).toBeGreaterThan(1) // la medida SÍ se mueve
    }
  })

  it("(d-bis) en bici/carrera (tiempo) la calidad también mueve la medida, no las series", () => {
    const rule = reglaRelativa("Z4")
    const seed = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 5,
          children: [
            { type: "interval", duration_s: 600, target: { zone: "Z4" } },
            { type: "rest", duration_s: 120 },
          ],
        },
      ],
    } as unknown as Json
    const n5 = resolveWithRule(seed, 5, 1, rule)
    expect(reps(n5.structure)).toBe(5)
    expect(perRepDuration(n5.structure)).toBe(Math.round((600 * 0.553) / 60) * 60) // 331.8 s → 5'
    // El descanso no se toca: la palanca es el trabajo.
    const ws = n5.structure as { steps: Array<{ children?: Array<{ type: string; duration_s?: number }> }> }
    expect(ws.steps[0].children?.find((s) => s.type === "rest")?.duration_s).toBe(120)
  })

  /* ── (e) el desastre de unidades cruzadas ──────────────────────────────── */

  it("(e) 10x200 Z2 NO produce 10x3600 (segundos aplicados como metros)", () => {
    const rule = reglaRelativa("Z2") //  dimension "duration_s" en la regla…
    const seed = swimSeries(10, 200, "Z2")
    for (let n = 1; n <= 10; n++) {
      const res = resolveWithRule(seed, n, 1, rule)
      // …pero la estructura va en METROS → se corrige a distance_m.
      expect(res.duration_seconds).toBeUndefined()
      expect(perRepDistance(res.structure)!, `N${n}`).toBeLessThanOrEqual(200)
      expect(res.volume_meters!, `N${n}`).toBeLessThanOrEqual(2000)
      expect(reps(res.structure)).toBe(10) //  siguen siendo 10 series
    }
    // El techo (N10) reproduce la semilla EXACTA, no 3600 m por serie.
    const n10 = resolveWithRule(seed, 10, 1, rule)
    expect(perRepDistance(n10.structure)).toBe(200)
    expect(n10.volume_meters).toBe(2000)
  })

  it("(e-bis) un 45' de Z2 no se convierte en 60' ni en 37'12\"", () => {
    const rule = reglaRelativa("Z2")
    for (let n = 1; n <= 10; n++) {
      const d = perRepDuration(resolveWithRule(continuo(2700, "Z2"), n, 1, rule).structure)!
      expect(d, `N${n}`).toBeLessThanOrEqual(2700) //  nunca CRECE sobre la semilla
      expect(d % 60, `N${n} minuto entero`).toBe(0) // unidad legible: minutos
    }
  })

  /* ── (f) retrocompatibilidad del modo absoluto ─────────────────────────── */

  it("(f) modo 'absolute' (reglas ya persistidas) ignora la semilla y aplica base/increment tal cual", () => {
    const persisted: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      // sin `mode` → absoluto, como las scaling_rule ya guardadas en DB
      by_level: { N5: { base: 9, increment: 2 }, N10: { base: 12, increment: 2 } },
    }
    // DOS semillas muy distintas → el MISMO resultado: eso ES el modo absoluto.
    const a = resolveWithRule(swimSeries(8, 100, "Z4"), 5, 1, persisted)
    const b = resolveWithRule(swimSeries(14, 50, "Z4"), 5, 1, persisted)
    expect(a.computed_value).toBe(9)
    expect(b.computed_value).toBe(9)
    expect(reps(a.structure)).toBe(9)
    expect(reps(b.structure)).toBe(9)
    // …y la progresión semanal sigue siendo base + (w-1)·increment.
    expect(resolveWithRule(swimSeries(8, 100, "Z4"), 5, 2, persisted).computed_value).toBe(11)
    expect(resolveWithRule(swimSeries(8, 100, "Z4"), 5, 3, persisted).computed_value).toBe(13)
  })

  it("(f-bis) 'absolute' explícito == omitir el campo `mode`", () => {
    const rules: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "distance_m",
      by_level: { N5: { base: 800, increment: 200 } },
    }
    const implicit = resolveWithRule(DISTANCE_STRUCTURE, 5, 2, rules)
    const explicit = resolveWithRule(DISTANCE_STRUCTURE, 5, 2, { ...rules, mode: "absolute" })
    expect(explicit).toEqual(implicit)
  })

  /* ── semilla no medible → estructura INTACTA (nunca un absoluto inventado) ─ */

  it("semilla no medible (solo rampa) → estructura intacta y computed_value 0", () => {
    // LIMITACIÓN CONOCIDA documentada en `seedMeasureFor`: las rampas no se
    // miden (summarizeWorkload tampoco las cuenta). Los ~49 entrenos de bici Z6
    // que son SOLO rampa salen idénticos en los 10 niveles — visible y honesto,
    // mejor que inventar un valor y sobreescribir el entreno del entrenador.
    const soloRampa = {
      version: 1,
      steps: [{ type: "ramp", duration_s: 1200, ramp_from: { zone: "Z2" }, ramp_to: { zone: "Z6" } }],
    } as unknown as Json
    const res = resolveWithRule(soloRampa, 3, 1, reglaRelativa("Z6"))
    expect(res.structure).toEqual(soloRampa)
    expect(res.computed_value).toBe(0)
  })

  it("estructura null en modo relativo → null, sin inventar valor", () => {
    const res = resolveWithRule(null, 3, 1, reglaRelativa("Z4"))
    expect(res.structure).toBeNull()
    expect(res.computed_value).toBe(0)
  })

  it("regla de reps sobre un CONTINUO (sin repeat) → cae a la medida en vez de no morder", () => {
    // En absoluto "reps" se respeta (y simplemente no muerde: N1..N10 iguales).
    // En relativo eso dejaría los 10 niveles idénticos, que es el bug de raíz.
    const rule = reglaRelativa("Z6") // dimension "reps"
    const n1 = resolveWithRule(continuo(1200, "Z6"), 1, 1, rule)
    const n10 = resolveWithRule(continuo(1200, "Z6"), 10, 1, rule)
    expect(perRepDuration(n1.structure)!).toBeLessThan(perRepDuration(n10.structure)!)
    expect(perRepDuration(n10.structure)).toBe(1200)
  })
})

/* -------------------------------------------------------------------------- */
/* 9. Cuantización a unidad legible                                            */
/* -------------------------------------------------------------------------- */

describe("resolveWithRule — cuantización a unidad legible", () => {
  const dur = (s: unknown) => (s as { steps: Array<{ duration_s?: number }> }).steps[0].duration_s

  function continuo(seconds: number, zone: string): Json {
    return {
      version: 1,
      steps: [{ type: "interval", duration_s: seconds, target: { zone } }],
    } as unknown as Json
  }

  it("un 45' escalado nunca sale en 37'12\" ni 33'36\": siempre minutos enteros", () => {
    for (const zone of ["Z1", "Z2", "Z3", "Z4"]) {
      const rule = reglaRelativa(zone)
      for (let n = 1; n <= 10; n++) {
        for (let w = 1; w <= 4; w++) {
          const d = dur(resolveWithRule(continuo(2700, zone), n, w, rule).structure)!
          expect(d % 60, `${zone} N${n} sem${w} → ${d}s`).toBe(0)
        }
      }
    }
  })

  it("entre 30\" y 3' la unidad es el medio minuto", () => {
    const rule = reglaRelativa("Z4")
    for (let n = 1; n <= 10; n++) {
      const d = dur(resolveWithRule(continuo(150, "Z4"), n, 1, rule).structure)!
      expect(d % 30, `N${n} → ${d}s`).toBe(0)
    }
  })

  it("un sprint corto NO se redondea a 30\" (duplicaría el esfuerzo): múltiplos de 5\"", () => {
    const rule = reglaRelativa("Z8")
    for (let n = 1; n <= 10; n++) {
      const d = dur(resolveWithRule(continuo(15, "Z8"), n, 1, rule).structure)!
      expect(d % 5, `N${n} → ${d}s`).toBe(0)
      expect(d).toBeLessThanOrEqual(15)
      expect(d).toBeGreaterThanOrEqual(5)
    }
  })

  it("los metros siempre caen en múltiplos de 25 (largo de piscina), mínimo 25", () => {
    const seed = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 6,
          children: [
            { type: "interval", distance_m: 300, target: { zone: "Z4" } },
            { type: "rest", duration_s: 30 },
          ],
        },
      ],
    } as unknown as Json
    const rule = reglaRelativa("Z4")
    for (let n = 1; n <= 10; n++) {
      const res = resolveWithRule(seed, n, 1, rule)
      expect(res.computed_value % 25, `N${n}`).toBe(0)
      expect(res.computed_value).toBeGreaterThanOrEqual(25)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* 9-bis. Redondeo de ENTRENADOR en continuos a escala de sesión               */
/*        (petición del coach 2026-08-03: "151' no; 150', que son 2h30")       */
/* -------------------------------------------------------------------------- */

describe("resolveWithRule — redondeo de entrenador en continuos de sesión (bici/carrera)", () => {
  const dur = (s: unknown) => (s as { steps: Array<{ duration_s?: number }> }).steps[0].duration_s

  function continuo(seconds: number, zone: string): Json {
    return {
      version: 1,
      steps: [{ type: "interval", duration_s: seconds, target: { zone } }],
    } as unknown as Json
  }

  it("EL CASO DE LA COLA 'POR VALIDAR': 170' continuo Z2 escalado a N8 sale 150' (9000 s), no 151' (9060 s)", () => {
    const rule = reglaRelativa("Z2") // aeróbico: factor N8 = 0.89 → 151,3'
    const res = resolveWithRule(continuo(170 * 60, "Z2"), 8, 1, rule)
    expect(dur(res.structure)).toBe(9000)
    expect(res.computed_value).toBe(9000)
    expect(res.duration_seconds).toBe(9000) // el derivado sale coherente, no se recalcula aparte
  })

  it("toda la escalera de un 170' continuo cae en múltiplos de entrenador (5'/10'/15' según banda), ≤ semilla y monótona", () => {
    const rule = reglaRelativa("Z2")
    let prev = 0
    for (let n = 1; n <= 9; n++) {
      const d = dur(resolveWithRule(continuo(170 * 60, "Z2"), n, 1, rule).structure)!
      const min = d / 60
      const multiple = min <= 60 ? 5 : min <= 120 ? 10 : 15
      expect(min % multiple, `N${n} → ${min}'`).toBe(0)
      expect(d, `N${n}`).toBeLessThanOrEqual(170 * 60)
      expect(d, `N${n} monótona`).toBeGreaterThanOrEqual(prev)
      prev = d
    }
  })

  it("el nivel ANCLA conserva el número del coach TAL CUAL, aunque no sea múltiplo de entrenador (170' → 170')", () => {
    const rule = reglaRelativa("Z2")
    const res = resolveWithRule(continuo(170 * 60, "Z2"), 10, 1, rule)
    expect(dur(res.structure)).toBe(170 * 60) // 170 no es múltiplo de 15: la mano del coach no se reescribe
  })

  it("un ancla con minuto impar tampoco se toca en semana sin progresión (46' se queda en 46')", () => {
    const rule = reglaRelativa("Z2") // aeróbico: increment 0 → semanas 1-3 idénticas
    for (const w of [1, 2, 3]) {
      expect(dur(resolveWithRule(continuo(46 * 60, "Z2"), 10, w, rule).structure), `semana ${w}`).toBe(46 * 60)
    }
  })

  it("un continuo CORTO (por debajo de la puerta de sesión) conserva la precisión de minuto de siempre", () => {
    // 15' Z4 a N5 (×0.553) = 8,3' — es una pieza de calidad, no una sesión:
    // sale 8' (480 s, minuto entero), NO redondeada a 10' de banda.
    const rule = reglaRelativa("Z4")
    expect(dur(resolveWithRule(continuo(15 * 60, "Z4"), 5, 1, rule).structure)).toBe(480)
  })

  it("las series FRACCIONADAS no cambian: la pieza de un 5x10' Z4 conserva la cuantización fina", () => {
    const seed = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 5,
          children: [
            { type: "interval", duration_s: 600, target: { zone: "Z4" } },
            { type: "rest", duration_s: 120 },
          ],
        },
      ],
    } as unknown as Json
    const rule = reglaRelativa("Z4")
    const n5 = resolveWithRule(seed, 5, 1, rule)
    // Idéntico al contrato previo (test d-bis): Math.round((600 × 0.553) / 60) × 60.
    const perRep = (n5.structure as { steps: Array<{ children?: Array<{ type: string; duration_s?: number }> }> })
      .steps[0].children?.find((s) => s.type === "interval")?.duration_s
    expect(perRep).toBe(Math.round((600 * 0.553) / 60) * 60)
  })
})

/* -------------------------------------------------------------------------- */
/* 10. Progresión de DENSIDAD (Z7/Z8: el descanso se acorta, el trabajo no)    */
/* -------------------------------------------------------------------------- */

describe("resolveWithRule — rest_progression (densidad neuromuscular)", () => {
  /** 8x25 sprint con 3' de descanso. */
  const SPRINT_8x25: Json = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 8,
        children: [
          { type: "interval", distance_m: 25, target: { zone: "Z8" } },
          { type: "rest", duration_s: 180 },
        ],
      },
    ],
  } as unknown as Json

  const restOf = (s: unknown) => {
    const ws = s as { steps: Array<{ children?: Array<{ type: string; duration_s?: number }> }> }
    return ws.steps[0].children?.find((c) => c.type === "rest")?.duration_s
  }
  const repsOf = (s: unknown) => (s as { steps: Array<{ reps?: number }> }).steps[0].reps
  const distOf = (s: unknown) => {
    const ws = s as { steps: Array<{ children?: Array<{ type: string; distance_m?: number }> }> }
    return ws.steps[0].children?.find((c) => c.type === "interval")?.distance_m
  }

  const Z8 = reglaRelativa("Z8")

  it("el TRABAJO no cambia entre semanas 1-3 (mismas series, mismos metros)", () => {
    for (const w of [1, 2, 3]) {
      const r = resolveWithRule(SPRINT_8x25, 10, w, Z8)
      expect(repsOf(r.structure)).toBe(8)
      expect(distOf(r.structure)).toBe(25)
    }
  })

  it("el DESCANSO se acorta semana a semana (factor compuesto)", () => {
    const r = [1, 2, 3].map((w) => restOf(resolveWithRule(SPRINT_8x25, 10, w, Z8).structure)!)
    expect(r[0]).toBe(180) //  semana 1 = el descanso de la semilla (3')
    expect(r[1]).toBe(135) //  180 × 0.75      = 135    (2'15")
    expect(r[2]).toBe(100) //  180 × 0.75²     = 101.25 → 100 (1'40", múltiplo de 5")
  })

  it("en DESCARGA el descanso vuelve al de la semana 1 (descargar no es subir densidad)", () => {
    const w4 = resolveWithRule(SPRINT_8x25, 10, 4, Z8)
    expect(w4.is_deload).toBe(true)
    expect(restOf(w4.structure)).toBe(180)
    // …y además baja el trabajo (8 × 0.6 = 4.8 → 5 series).
    expect(repsOf(w4.structure)).toBe(5)
  })

  it("Z6 NO lleva progresión de densidad: el descanso se queda igual", () => {
    const Z6 = reglaRelativa("Z6")
    for (const w of [1, 2, 3]) {
      expect(restOf(resolveWithRule(SPRINT_8x25, 10, w, Z6).structure)).toBe(180)
    }
  })

  it("respeta el suelo `min_s` y nunca deja el descanso en 0", () => {
    const agresiva: ProgressionRules = {
      weeks: 12,
      deload_week: 99,
      deload_pct: 0.6,
      dimension: "reps",
      mode: "relative",
      by_level: { N10: { base: 1, increment: 0 } },
      rest_progression: { factor_per_week: 0.1, min_s: 30 },
    }
    expect(restOf(resolveWithRule(SPRINT_8x25, 10, 8, agresiva).structure)).toBe(30)
  })

  it("factor_per_week fuera de (0,1] → no-op (no alarga el descanso)", () => {
    const invalida: ProgressionRules = {
      weeks: 4,
      deload_week: 4,
      deload_pct: 0.6,
      dimension: "reps",
      mode: "relative",
      by_level: { N10: { base: 1, increment: 0 } },
      rest_progression: { factor_per_week: 1.5, min_s: 30 },
    }
    expect(restOf(resolveWithRule(SPRINT_8x25, 10, 3, invalida).structure)).toBe(180)
  })
})
