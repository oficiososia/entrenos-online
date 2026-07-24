/**
 * Tests para lib/library/default-scaling-rule.ts
 *
 * Cubre:
 * - defaultScalingRule: determinismo (misma entrada → misma salida)
 * - Zonas aeróbicas (Z1–Z2) escalan más suave que calidad (Z6–Z8)
 * - N10 siempre tiene factor máximo (base ~ REFERENCE_VALUE)
 * - N1 tiene factor mínimo por zona
 * - Metodología "polarized" comprime más Z3 que Z1
 * - Fase "pico" produce incremento mayor que "base"
 * - La regla es compatible con ProgressionRules (tiene weeks, by_level N1–N10)
 * - levelFactor: N10 = 1.0, N1 < 1.0, valores dentro del rango
 * - Casos borde: zona desconocida, metodología null, fase null
 */

import { describe, it, expect } from "vitest"
import { defaultScalingRule, levelFactor } from "@/lib/library/default-scaling-rule"

/* -------------------------------------------------------------------------- */
/* 1. Determinismo                                                             */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — determinismo", () => {
  it("misma entrada produce exactamente el mismo resultado (referencial)", () => {
    const r1 = defaultScalingRule("Z4", "polarized", "base")
    const r2 = defaultScalingRule("Z4", "polarized", "base")
    expect(r1).toEqual(r2)
  })

  it("distintas zonas producen reglas distintas", () => {
    const aerobic = defaultScalingRule("Z1")
    const quality = defaultScalingRule("Z6")
    expect(aerobic.by_level["N1"].base).not.toEqual(quality.by_level["N1"].base)
  })
})

/* -------------------------------------------------------------------------- */
/* 2. Estructura de la regla                                                   */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — estructura ProgressionRules", () => {
  it("tiene weeks=4, deload_week=4, deload_pct=0.6", () => {
    const rule = defaultScalingRule("Z4")
    expect(rule.weeks).toBe(4)
    expect(rule.deload_week).toBe(4)
    expect(rule.deload_pct).toBe(0.6)
  })

  it("tiene by_level con claves N1..N10", () => {
    const rule = defaultScalingRule("Z4")
    for (let n = 1; n <= 10; n++) {
      expect(rule.by_level[`N${n}`]).toBeDefined()
      expect(typeof rule.by_level[`N${n}`].base).toBe("number")
      expect(typeof rule.by_level[`N${n}`].increment).toBe("number")
    }
  })

  it("N10 tiene el base más alto de todos los niveles", () => {
    const rule = defaultScalingRule("Z5")
    const n10Base = rule.by_level["N10"].base
    for (let n = 1; n <= 9; n++) {
      expect(rule.by_level[`N${n}`].base).toBeLessThanOrEqual(n10Base)
    }
  })

  it("N1 tiene el base más bajo de todos los niveles", () => {
    const rule = defaultScalingRule("Z5")
    const n1Base = rule.by_level["N1"].base
    for (let n = 2; n <= 10; n++) {
      expect(rule.by_level[`N${n}`].base).toBeGreaterThanOrEqual(n1Base)
    }
  })

  it("incremento de N10 > 0 en fases de base y superiores", () => {
    const rule = defaultScalingRule("Z4", null, "especifico")
    expect(rule.by_level["N10"].increment).toBeGreaterThan(0)
  })
})

/* -------------------------------------------------------------------------- */
/* 3. Zona: aeróbica vs. calidad                                               */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — variación por zona", () => {
  it("Z1 (aeróbica): N1/N10 ratio > Z6 (highzone) N1/N10 ratio", () => {
    const aeroRule = defaultScalingRule("Z1")
    const highRule = defaultScalingRule("Z6")
    const aeroRatio = aeroRule.by_level["N1"].base / aeroRule.by_level["N10"].base
    const highRatio = highRule.by_level["N1"].base / highRule.by_level["N10"].base
    // Z1 escala más suave → ratio N1/N10 mayor
    expect(aeroRatio).toBeGreaterThan(highRatio)
  })

  it("Z1 usa dimension duration_s", () => {
    const rule = defaultScalingRule("Z1")
    expect(rule.dimension).toBe("duration_s")
  })

  it("Z2 usa dimension duration_s", () => {
    const rule = defaultScalingRule("Z2")
    expect(rule.dimension).toBe("duration_s")
  })

  it("Z3 usa dimension duration_s", () => {
    const rule = defaultScalingRule("Z3")
    expect(rule.dimension).toBe("duration_s")
  })

  // CAMBIADO: antes Z4/Z5 emitían "reps" (quitar series). Lo medido dice lo
  // contrario — el entrenador CONSERVA el nº de series (ratio 0.80 en N1) y
  // cambia su medida (ratio de volumen 0.364). "duration_s" significa aquí "la
  // MEDIDA de la serie": resolveWithRule la corrige a distance_m en natación.
  it("Z4 usa la MEDIDA de la serie (zona de calidad), no reps", () => {
    const rule = defaultScalingRule("Z4")
    expect(rule.dimension).toBe("duration_s")
  })

  it("Z5 usa la MEDIDA de la serie (zona de calidad), no reps", () => {
    const rule = defaultScalingRule("Z5")
    expect(rule.dimension).toBe("duration_s")
  })

  it("Z6 usa dimension reps (highzone: la palanca sí es el nº de series)", () => {
    const rule = defaultScalingRule("Z6")
    expect(rule.dimension).toBe("reps")
  })

  it("Z7/Z8 usan dimension reps (neuromuscular)", () => {
    expect(defaultScalingRule("Z7").dimension).toBe("reps")
    expect(defaultScalingRule("Z8").dimension).toBe("reps")
  })
})

/* -------------------------------------------------------------------------- */
/* 3-bis. Modo relativo + las tres mecánicas medidas                          */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — modo relativo (la semilla manda)", () => {
  it("emite mode 'relative' en todas las zonas", () => {
    for (const z of ["Z1", "Z3", "Z4", "Z6", "Z8"] as const) {
      expect(defaultScalingRule(z).mode).toBe("relative")
    }
  })

  it("base/increment son FACTORES adimensionales: el ancla vale exactamente 1.00", () => {
    // Antes eran absolutos inventados (REFERENCE_VALUE 10 reps / 3600 s), que es
    // justo lo que hacía que `8x100` y `14x50` colapsaran a la misma escalera.
    for (const z of ["Z1", "Z4", "Z6"] as const) {
      expect(defaultScalingRule(z).by_level["N10"].base).toBe(1)
      expect(defaultScalingRule(z, null, null, 6).by_level["N6"].base).toBe(1)
    }
  })

  it("zona ALTA (Z6–Z8): escalera MEDIDA escalonada por pares", () => {
    const rule = defaultScalingRule("Z6")
    const escalera = Array.from({ length: 10 }, (_, i) => rule.by_level[`N${i + 1}`].base)
    expect(escalera).toEqual([0.4, 0.4, 0.5, 0.5, 0.6, 0.6, 0.8, 0.8, 1, 1])
  })

  it("zona CALIDAD (Z4–Z5): escalera MEDIDA continua, NO escalonada", () => {
    const rule = defaultScalingRule("Z4")
    const escalera = Array.from({ length: 10 }, (_, i) => rule.by_level[`N${i + 1}`].base)
    expect(escalera).toEqual([0.364, 0.364, 0.436, 0.458, 0.553, 0.661, 0.727, 0.806, 0.909, 1])
  })

  it("AERÓBICO (Z1/Z2): increment = 0 en TODOS los niveles y fases (doctrina P13)", () => {
    // Zona + duración es la prescripción completa: escala por nivel, no progresa
    // por semana. El volumen semanal lo mueve el plan, no el bloque.
    for (const z of ["Z1", "Z2"] as const) {
      for (const phase of ["base", "especifico", "pico", null] as const) {
        const rule = defaultScalingRule(z, null, phase)
        for (let n = 1; n <= 10; n++) {
          expect(rule.by_level[`N${n}`].increment).toBe(0)
        }
      }
    }
  })

  it("NEUROMUSCULAR (Z7/Z8): sin crecimiento de volumen pero CON rest_progression", () => {
    for (const z of ["Z7", "Z8"] as const) {
      const rule = defaultScalingRule(z, null, "especifico")
      // El trabajo total NO se reduce ni crece entre semanas…
      for (let n = 1; n <= 10; n++) expect(rule.by_level[`N${n}`].increment).toBe(0)
      // …lo que progresa es la DENSIDAD.
      expect(rule.rest_progression).toBeDefined()
      expect(rule.rest_progression!.factor_per_week).toBeGreaterThan(0)
      expect(rule.rest_progression!.factor_per_week).toBeLessThanOrEqual(1)
      expect(rule.rest_progression!.min_s).toBeGreaterThan(0)
    }
  })

  it("Z6 NO lleva rest_progression (solo el neuromuscular Z7/Z8)", () => {
    expect(defaultScalingRule("Z6").rest_progression).toBeUndefined()
    expect(defaultScalingRule("Z4").rest_progression).toBeUndefined()
  })
})

/* -------------------------------------------------------------------------- */
/* 4. Metodología                                                              */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — variación por metodología", () => {
  it("polarized: Z3 comprime más que Z3 con metodología default", () => {
    const polarizedZ3 = defaultScalingRule("Z3", "polarized")
    const defaultZ3 = defaultScalingRule("Z3", null)
    const polarizedRatio = polarizedZ3.by_level["N1"].base / polarizedZ3.by_level["N10"].base
    const defaultRatio = defaultZ3.by_level["N1"].base / defaultZ3.by_level["N10"].base
    // En polarized, Z3 se comprime más (ratio menor)
    expect(polarizedRatio).toBeLessThan(defaultRatio)
  })

  it("threshold: Z3 comprime igual o menos que default (Z3 es el núcleo)", () => {
    const thresholdZ3 = defaultScalingRule("Z3", "threshold")
    const defaultZ3 = defaultScalingRule("Z3", null)
    const thresholdRatio = thresholdZ3.by_level["N1"].base / thresholdZ3.by_level["N10"].base
    const defaultRatio = defaultZ3.by_level["N1"].base / defaultZ3.by_level["N10"].base
    // threshold usa aerobic factors para Z3 → ratio >= default (menos compresión)
    expect(thresholdRatio).toBeGreaterThanOrEqual(defaultRatio)
  })

  it("metodología desconocida → fallback a defaults medios (no lanza)", () => {
    expect(() => defaultScalingRule("Z4", "mi_metodologia_rara")).not.toThrow()
    const rule = defaultScalingRule("Z4", "mi_metodologia_rara")
    expect(rule.by_level["N5"]).toBeDefined()
  })

  it("metodología null → igual que omitir el parámetro", () => {
    const r1 = defaultScalingRule("Z4", null)
    const r2 = defaultScalingRule("Z4")
    expect(r1).toEqual(r2)
  })
})

/* -------------------------------------------------------------------------- */
/* 5. Fase                                                                     */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — variación por fase", () => {
  it("fase 'pico' produce increment mayor o igual que 'base' para Z4", () => {
    const baseRule = defaultScalingRule("Z4", null, "base")
    const picoRule = defaultScalingRule("Z4", null, "pico")
    // pico tiene incrMult=1.2 vs base=0.8
    // Para N10 (base=10 reps): pico increment = round(10*0.1*1.2)=1, base=round(10*0.1*0.8)=1
    // El efecto es visible en niveles con base más alto (Z1/duration_s)
    expect(picoRule.by_level["N10"].increment).toBeGreaterThanOrEqual(baseRule.by_level["N10"].increment)
  })

  // CAMBIADO: este test usaba Z1 porque con REFERENCE_VALUE=3600 el redondeo
  // hacía visible la diferencia de fase. Ahora Z1 es AERÓBICO → increment = 0
  // siempre (doctrina P13), así que la fase no puede moverlo. La diferencia se
  // comprueba donde la fase sí actúa: una zona que progresa (Z4).
  it("fase 'pico' produce increment ESTRICTAMENTE mayor que 'base' en zonas que progresan", () => {
    const baseRule = defaultScalingRule("Z4", null, "base") //  incrMult 0.8 → 0.08
    const picoRule = defaultScalingRule("Z4", null, "pico") //  incrMult 1.2 → 0.12
    expect(picoRule.by_level["N10"].increment).toBeGreaterThan(baseRule.by_level["N10"].increment)
  })

  it("fase 'descarga' produce increment muy bajo o cero para Z6", () => {
    const descargaRule = defaultScalingRule("Z6", null, "descarga")
    // descarga incrMult=0.5 → incrementos bajos
    const n10Inc = descargaRule.by_level["N10"].increment
    expect(n10Inc).toBeGreaterThanOrEqual(0)
  })

  it("fase null → comportamiento neutro (no lanza)", () => {
    expect(() => defaultScalingRule("Z4", null, null)).not.toThrow()
  })

  it("fase legacy 'build' equivale a 'especifico' en incremento", () => {
    const buildRule = defaultScalingRule("Z4", null, "build")
    const especiRule = defaultScalingRule("Z4", null, "especifico")
    // ambas tienen incrMult=1.0
    expect(buildRule.by_level["N10"].increment).toBe(especiRule.by_level["N10"].increment)
  })
})

/* -------------------------------------------------------------------------- */
/* 6. levelFactor                                                              */
/* -------------------------------------------------------------------------- */

describe("levelFactor", () => {
  it("N10 siempre = 1.0 para cualquier zona", () => {
    for (const z of ["Z1", "Z3", "Z5", "Z8"] as const) {
      expect(levelFactor(10, z)).toBe(1.0)
    }
  })

  it("N1 < 1.0 para cualquier zona", () => {
    for (const z of ["Z1", "Z3", "Z5", "Z8"] as const) {
      expect(levelFactor(1, z)).toBeLessThan(1.0)
    }
  })

  it("factores son monótonamente no decrecientes (N1 ≤ N2 ≤ … ≤ N10)", () => {
    for (const z of ["Z1", "Z4", "Z7"] as const) {
      let prev = 0
      for (let n = 1; n <= 10; n++) {
        const f = levelFactor(n, z)
        expect(f).toBeGreaterThanOrEqual(prev)
        prev = f
      }
    }
  })

  it("Z1 (aeróbico): N1 = 0.50 [heurística NO validada — sin datos del coach]", () => {
    expect(levelFactor(1, "Z1")).toBe(0.50)
  })

  // CAMBIADOS: 0.40 y 0.35 eran heurísticas. Estas dos tablas están MEDIDAS
  // sobre los entrenos reales del entrenador (calidad n=50/5 familias;
  // alta n=148/16 familias/3 disciplinas).
  it("Z4 (calidad, MEDIDO): N1 = 0.364", () => {
    expect(levelFactor(1, "Z4")).toBe(0.364)
  })

  it("Z8 (neuromuscular, MEDIDO): N1 = 0.40", () => {
    expect(levelFactor(1, "Z8")).toBe(0.40)
  })

  it("la zona ALTA es escalonada por pares: N1=N2, N3=N4, … (así trabaja el coach)", () => {
    for (const [a, b] of [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]] as const) {
      expect(levelFactor(a, "Z6")).toBe(levelFactor(b, "Z6"))
    }
  })

  it("la zona de CALIDAD NO es escalonada: cada nivel tiene su volumen", () => {
    // Salvo el empate medido N1=N2, todos los peldaños son distintos.
    for (const [a, b] of [[3, 4], [5, 6], [7, 8], [9, 10]] as const) {
      expect(levelFactor(a, "Z4")).not.toBe(levelFactor(b, "Z4"))
    }
  })

  it("fuera de rango (N0, N11) → 1.0 (fallback seguro)", () => {
    expect(levelFactor(0, "Z4")).toBe(1.0)
    expect(levelFactor(11, "Z4")).toBe(1.0)
  })

  it("Z1 N5 es ≈ 0.72", () => {
    expect(levelFactor(5, "Z1")).toBeCloseTo(0.72, 2)
  })

  it("polarized Z3 N1 < default Z3 N1", () => {
    const polar = levelFactor(1, "Z3", "polarized")
    const dflt = levelFactor(1, "Z3", null)
    expect(polar).toBeLessThan(dflt)
  })
})

/* -------------------------------------------------------------------------- */
/* 7. Compatibilidad con resolveWithRule                                       */
/* -------------------------------------------------------------------------- */

describe("defaultScalingRule — compatibilidad con resolveWithRule", () => {
  it("la regla es directamente usable por resolveWithRule sin crash", async () => {
    const { resolveWithRule } = await import("@/lib/library/block-resolver")
    const rule = defaultScalingRule("Z4", "polarized", "base")
    const structure = {
      version: 1 as const,
      steps: [
        {
          type: "repeat" as const,
          reps: 10,
          children: [
            { type: "interval" as const, duration_s: 300, target: { zone: "Z4" } },
          ],
        },
      ],
    }
    expect(() => resolveWithRule(structure as unknown as import("@/lib/database.types").Json, 5, 1, rule)).not.toThrow()
    const result = resolveWithRule(structure as unknown as import("@/lib/database.types").Json, 5, 1, rule)
    // N5 con factores Z4 debería producir un valor menor que N10
    const result10 = resolveWithRule(structure as unknown as import("@/lib/database.types").Json, 10, 1, rule)
    expect(result.computed_value).toBeLessThanOrEqual(result10.computed_value)
  })
})

/* -------------------------------------------------------------------------- */
/* 8. Anclaje (anchorLevel) — renormalización por nivel del autor              */
/* -------------------------------------------------------------------------- */

/**
 * Con `anchorLevel`, la estructura semilla representa ESE nivel: el factor del
 * ancla pasa a 1.0 y el resto escala relativo a él (por encima > ancla, por
 * debajo < ancla). Comprobamos números EXACTOS sobre la tabla aeróbica
 * LEVEL_FACTORS_AEROBIC = [0.50,0.56,0.62,0.67,0.72,0.77,0.83,0.89,0.94,1.00].
 */
describe("levelFactor — anclaje (anchorLevel)", () => {
  it("anchor=8: el factor del propio ancla (N8) es exactamente 1.0", () => {
    expect(levelFactor(8, "Z1", null, 8)).toBe(1.0)
  })

  it("anchor=8: N10 (por encima) = 1.00/0.89 ≈ 1.124", () => {
    // SABOTAJE-GUARD: si se multiplicara por el factor del ancla en vez de
    // dividir, este valor sería 1.00×0.89 = 0.89 y el test fallaría.
    expect(levelFactor(10, "Z1", null, 8)).toBeCloseTo(1.124, 3)
  })

  it("anchor=8: N5 (por debajo) = 0.72/0.89 ≈ 0.809", () => {
    expect(levelFactor(5, "Z1", null, 8)).toBeCloseTo(0.809, 3)
  })

  it("anchor=8: N1 (muy por debajo) = 0.50/0.89 ≈ 0.562", () => {
    expect(levelFactor(1, "Z1", null, 8)).toBeCloseTo(0.562, 3)
  })

  it("anchor=10 (default) es idéntico a omitir el parámetro", () => {
    for (const z of ["Z1", "Z4", "Z8"] as const) {
      for (let n = 1; n <= 10; n++) {
        expect(levelFactor(n, z, null, 10)).toBe(levelFactor(n, z))
      }
    }
  })

  it("el factor del ancla es 1.0 sea cual sea el ancla (1..10) y la zona", () => {
    for (const z of ["Z1", "Z3", "Z5", "Z8"] as const) {
      for (let anchor = 1; anchor <= 10; anchor++) {
        expect(levelFactor(anchor, z, null, anchor)).toBe(1.0)
      }
    }
  })
})

describe("defaultScalingRule — anclaje (anchorLevel)", () => {
  // CAMBIADOS: los `base` ya no son absolutos (3600 s / 10 reps × factor) sino
  // FACTORES. El ancla vale 1.00 en vez del REFERENCE_VALUE inventado; la
  // DIRECCIÓN de la escalera (por encima > ancla > por debajo) es la misma.
  it("anchor=8 renormaliza los `base` a factores (Z1, heurística aeróbica)", () => {
    // base[n] = factor[n] / factor[8]  con factor[8] = 0.89
    const rule = defaultScalingRule("Z1", null, null, 8)
    expect(rule.by_level["N8"].base).toBe(1) // el ancla es la referencia
    expect(rule.by_level["N10"].base).toBeCloseTo(1.1236, 4) // 1.00/0.89
    expect(rule.by_level["N5"].base).toBeCloseTo(0.809, 4) //  0.72/0.89
    expect(rule.by_level["N1"].base).toBeCloseTo(0.5618, 4) // 0.50/0.89
  })

  it("anchor=8 sobre zona de calidad (Z4, tabla MEDIDA)", () => {
    // LEVEL_FACTORS_QUALITY medido = [0.364,0.364,0.436,0.458,0.553,0.661,
    // 0.727,0.806,0.909,1.00], factor[8] = 0.806
    const rule = defaultScalingRule("Z4", null, null, 8)
    expect(rule.by_level["N1"].base).toBeCloseTo(0.4516, 4) //  0.364/0.806
    expect(rule.by_level["N5"].base).toBeCloseTo(0.6861, 4) //  0.553/0.806
    expect(rule.by_level["N8"].base).toBe(1) //                 el ancla
    expect(rule.by_level["N10"].base).toBeCloseTo(1.2407, 4) // 1.000/0.806
    // dirección: por encima del ancla > ancla > por debajo del ancla
    expect(rule.by_level["N10"].base).toBeGreaterThan(rule.by_level["N8"].base)
    expect(rule.by_level["N5"].base).toBeLessThan(rule.by_level["N8"].base)
  })

  it("anchor=10 (default) produce el mismo by_level que omitir el parámetro (retrocompat)", () => {
    expect(defaultScalingRule("Z1", null, null, 10)).toEqual(defaultScalingRule("Z1"))
    expect(defaultScalingRule("Z6", "polarized", "pico", 10)).toEqual(
      defaultScalingRule("Z6", "polarized", "pico"),
    )
  })

  it("los `base` son monótonos no decrecientes (N1 ≤ … ≤ N10) para cualquier ancla", () => {
    for (const z of ["Z1", "Z4", "Z7"] as const) {
      for (let anchor = 1; anchor <= 10; anchor++) {
        const rule = defaultScalingRule(z, null, null, anchor)
        let prev = 0
        for (let n = 1; n <= 10; n++) {
          const base = rule.by_level[`N${n}`].base
          expect(base).toBeGreaterThanOrEqual(prev)
          prev = base
        }
      }
    }
  })
})
