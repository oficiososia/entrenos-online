import { describe, it, expect } from "vitest"

import {
  ZONE_REST_MULTIPLIER,
  REST_ANCHOR_POINTS_S,
  restAnchorSecondsForDistance,
  restSecondsForRep,
  WARMUP_VOLUME_FLOOR_M,
  WARMUP_VOLUME_SHARE_CEILING,
  isWarmupVolumeInsufficient,
  isWarmupShareExcessive,
  COOLDOWN_RATIONALE_HONEST,
  COOLDOWN_OVERSELL_PHRASES,
  containsCooldownOversell,
  TRIATHLETE_TECHNICAL_EMPHASIS,
} from "@/lib/ai/swim/session-validity"

/* -------------------------------------------------------------------------- */
/* restAnchorSecondsForDistance (curva Z4, sin cambios respecto a F1a)         */
/* -------------------------------------------------------------------------- */

describe("restAnchorSecondsForDistance", () => {
  it("ancla la tabla citada de umbral-natacion-z4.md §4/§5: 100->15, 200->20, 400->30, 600->42", () => {
    expect(restAnchorSecondsForDistance(100)).toBe(15)
    expect(restAnchorSecondsForDistance(200)).toBe(20)
    expect(restAnchorSecondsForDistance(400)).toBe(30)
    expect(restAnchorSecondsForDistance(600)).toBe(42)
  })

  it("REST_ANCHOR_POINTS_S está ordenado por distancia ascendente", () => {
    for (let i = 1; i < REST_ANCHOR_POINTS_S.length; i++) {
      expect(REST_ANCHOR_POINTS_S[i][0]).toBeGreaterThan(REST_ANCHOR_POINTS_S[i - 1][0])
    }
  })
})

/* -------------------------------------------------------------------------- */
/* restSecondsForRep — tabla de descansos por zona (foco Z5-Z8, brief §3.1)    */
/* -------------------------------------------------------------------------- */

describe("restSecondsForRep — Z1-Z4 sin cambios (fuera del alcance del brief)", () => {
  it("Z4 (umbral) ancla la tabla citada: 100->15, 200->20, 400->30", () => {
    expect(restSecondsForRep(100, "Z4")).toBe(15)
    expect(restSecondsForRep(200, "Z4")).toBe(20)
    expect(restSecondsForRep(400, "Z4")).toBe(30)
  })

  it("siempre múltiplo de 5s (reloj de piscina) y mínimo 5s", () => {
    for (const zone of ["Z1", "Z2", "Z3", "Z4"]) {
      for (const d of [25, 50, 75, 100, 133, 200, 333, 400, 600, 800]) {
        const r = restSecondsForRep(d, zone)
        expect(r % 5).toBe(0)
        expect(r).toBeGreaterThanOrEqual(5)
      }
    }
  })
})

describe("restSecondsForRep — Z5-Z8 (NUEVO, estructura-sesion-validez.md §3.1-§3.3)", () => {
  it('el ejemplo canónico de F1a — "4x100Z5" — ahora sale con descanso CLARAMENTE mayor que "4x100Z4" (antes 20" vs 15", insuficiente para VO2max)', () => {
    const restZ4 = restSecondsForRep(100, "Z4")
    const restZ5 = restSecondsForRep(100, "Z5")
    expect(restZ4).toBe(15)
    // "Claramente mayor": no un empate técnico ni un +5" simbólico — al menos
    // el doble, reflejando el salto real de sistema energético umbral->VO2max.
    expect(restZ5).toBeGreaterThanOrEqual(restZ4 * 2)
    expect(restZ5).toBe(35)
  })

  it("siempre múltiplo de 5s (reloj de piscina) y mínimo 5s también en Z5-Z8", () => {
    for (const zone of ["Z5", "Z6", "Z7", "Z8"]) {
      for (const d of [25, 50, 75, 100, 133, 200, 333, 400]) {
        const r = restSecondsForRep(d, zone)
        expect(r % 5).toBe(0)
        expect(r).toBeGreaterThanOrEqual(5)
      }
    }
  })

  it("orden creciente Z4 < Z5 < Z6 a igual distancia (100m)", () => {
    const restZ4 = restSecondsForRep(100, "Z4")
    const restZ5 = restSecondsForRep(100, "Z5")
    const restZ6 = restSecondsForRep(100, "Z6")
    expect(restZ4).toBeLessThan(restZ5)
    expect(restZ5).toBeLessThan(restZ6)
  })

  it("orden creciente Z6 < Z7 < Z8 a igual distancia (25m, distancia típica de sprint)", () => {
    const restZ6 = restSecondsForRep(25, "Z6")
    const restZ7 = restSecondsForRep(25, "Z7")
    const restZ8 = restSecondsForRep(25, "Z8")
    expect(restZ6).toBeLessThan(restZ7)
    expect(restZ7).toBeLessThan(restZ8)
  })

  it("el salto Z6->Z7 (aeróbico VO2max -> anaeróbico aláctico) es MAYOR que el salto Z5->Z6 (dentro de VO2max) — refleja el cambio de sistema energético, no una progresión lineal", () => {
    const stepZ5Z6 = ZONE_REST_MULTIPLIER.Z6 - ZONE_REST_MULTIPLIER.Z5
    const stepZ6Z7 = ZONE_REST_MULTIPLIER.Z7 - ZONE_REST_MULTIPLIER.Z6
    expect(stepZ6Z7).toBeGreaterThan(stepZ5Z6)
  })

  it("todos los multiplicadores Z5-Z8 superan claramente al de Z4 (nunca heurística plana)", () => {
    for (const zone of ["Z5", "Z6", "Z7", "Z8"]) {
      expect(ZONE_REST_MULTIPLIER[zone]).toBeGreaterThan(ZONE_REST_MULTIPLIER.Z4 * 1.5)
    }
  })

  it("Z1-Z4 quedan intactos respecto a F1a (fuera del alcance de este brief)", () => {
    expect(ZONE_REST_MULTIPLIER.Z1).toBe(1.3)
    expect(ZONE_REST_MULTIPLIER.Z2).toBe(1.2)
    expect(ZONE_REST_MULTIPLIER.Z3).toBe(1.1)
    expect(ZONE_REST_MULTIPLIER.Z4).toBe(1.0)
  })
})

/* -------------------------------------------------------------------------- */
/* Techo (y piso) de calentamiento                                            */
/* -------------------------------------------------------------------------- */

describe("techo de calentamiento (NUEVO — antes solo había piso)", () => {
  it("WARMUP_VOLUME_SHARE_CEILING es el 25% (tope del rango ya codificado 15-25%)", () => {
    expect(WARMUP_VOLUME_SHARE_CEILING).toBe(0.25)
  })

  it("isWarmupShareExcessive: por debajo o igual al techo -> false", () => {
    expect(isWarmupShareExcessive(500, 2000)).toBe(false) // 25% exacto
    expect(isWarmupShareExcessive(300, 2000)).toBe(false) // 15%
  })

  it("isWarmupShareExcessive: por encima del techo -> true", () => {
    expect(isWarmupShareExcessive(700, 2000)).toBe(true) // 35%
    expect(isWarmupShareExcessive(1800, 2500)).toBe(true) // Neiva 2015: calentamiento desproporcionado
  })

  it("isWarmupShareExcessive: sin división por cero con volumen total 0", () => {
    expect(isWarmupShareExcessive(100, 0)).toBe(false)
  })

  it("isWarmupVolumeInsufficient: respeta el piso ya vigente (>=400m, doctrina §5)", () => {
    expect(isWarmupVolumeInsufficient(300)).toBe(true)
    expect(isWarmupVolumeInsufficient(400)).toBe(false)
    expect(isWarmupVolumeInsufficient(700)).toBe(false)
  })

  it("WARMUP_VOLUME_FLOOR_M coincide con la doctrina §5 (>=400-700m)", () => {
    expect(WARMUP_VOLUME_FLOOR_M).toBe(400)
  })
})

/* -------------------------------------------------------------------------- */
/* Vuelta a la calma honesta                                                  */
/* -------------------------------------------------------------------------- */

describe("vuelta a la calma honesta (Van Hooren & Peake 2018)", () => {
  it("COOLDOWN_RATIONALE_HONEST menciona el aclarado de lactato, NO lesión/agujetas/recuperación milagrosa", () => {
    expect(COOLDOWN_RATIONALE_HONEST).toMatch(/lactato/i)
    expect(containsCooldownOversell(COOLDOWN_RATIONALE_HONEST)).toBe(false)
  })

  it("containsCooldownOversell detecta frases de sobreventa (case-insensitive)", () => {
    expect(containsCooldownOversell("Esta vuelta a la calma PREVIENE LESIONES")).toBe(true)
    expect(containsCooldownOversell("nadar suave al final ayuda a evitar agujetas")).toBe(true)
    expect(containsCooldownOversell(COOLDOWN_OVERSELL_PHRASES[0].toUpperCase())).toBe(true)
  })

  it("containsCooldownOversell NO marca un texto honesto (aclarado de lactato, higiene estándar)", () => {
    expect(containsCooldownOversell("200 Z1 muy suave para acelerar el aclarado de lactato")).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* Foco técnico del triatleta                                                 */
/* -------------------------------------------------------------------------- */

describe("foco técnico del triatleta (Assíria-Costa et al. 2025)", () => {
  it("TRIATHLETE_TECHNICAL_EMPHASIS empuja hacia MÁS técnica, nunca a omitirla", () => {
    expect(TRIATHLETE_TECHNICAL_EMPHASIS).toMatch(/t[eé]cnica/i)
    expect(TRIATHLETE_TECHNICAL_EMPHASIS).toMatch(/triatleta/i)
    // El empujón es "sube énfasis técnico" / "nunca se omite" — no un mandato
    // de simplificar (la sesión simplificada es precisamente lo que el brief
    // Assíria-Costa 2025 desaconseja hacer "por decreto").
    expect(TRIATHLETE_TECHNICAL_EMPHASIS).toMatch(/nunca se omite|sube[^.]*t[eé]cnic/i)
  })
})
