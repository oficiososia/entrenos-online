import { describe, it, expect } from "vitest"

import {
  ZONE_REST_MULTIPLIER,
  ZONE_REST_FLOOR_S,
  REST_ANCHOR_POINTS_S,
  REST_CEILING_S,
  restAnchorSecondsForDistance,
  restSecondsForRep,
  zoneRestFloorSeconds,
  isRestBelowZoneFloor,
  zonePaceSecondsPer100,
  checkSendOffRestFloor,
  WARMUP_VOLUME_FLOOR_M,
  WARMUP_VOLUME_SHARE_CEILING,
  isWarmupVolumeInsufficient,
  isWarmupShareExcessive,
  COOLDOWN_RATIONALE_HONEST,
  COOLDOWN_OVERSELL_PHRASES,
  containsCooldownOversell,
  TRIATHLETE_TECHNICAL_EMPHASIS,
  defaultVolumeForLevel,
  sessionVolumeRangeForLevel,
  mentionsAlternativeVariant,
  stripAlternativeVariantMentions,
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

  it("el orden Z5 < Z6 < Z7 < Z8 se mantiene: más intensidad, más descanso", () => {
    // ANTES este test exigía además que el salto Z6->Z7 fuese MAYOR que el
    // salto Z5->Z6 ("cambio de sistema energético"). Se retira esa parte: esa
    // afirmación venía de traducir una ratio de sprint de CICLISMO (1:4-1:10)
    // a la piscina, y el histórico del entrenador NO la respalda EN NADO —
    // ahí mide Z6=2.00 y Z8=1.25 (n=12 y n=7), o sea que el salto ni siquiera
    // existe. En BICI sí lo hace (`20"Z7 r=1'40` = 1:5, `20" al 100% R'=3'` =
    // 1:9), pero este módulo solo se usa en natación. Lo que sí sostienen
    // ambas fuentes es el ORDEN, y eso es lo que se fija aquí.
    expect(ZONE_REST_MULTIPLIER.Z5).toBeLessThan(ZONE_REST_MULTIPLIER.Z6)
    expect(ZONE_REST_MULTIPLIER.Z6).toBeLessThan(ZONE_REST_MULTIPLIER.Z7)
    expect(ZONE_REST_MULTIPLIER.Z7).toBeLessThan(ZONE_REST_MULTIPLIER.Z8)
  })

  it("todos los multiplicadores Z5-Z8 superan claramente al de Z4 (nunca heurística plana)", () => {
    for (const zone of ["Z5", "Z6", "Z7", "Z8"]) {
      expect(ZONE_REST_MULTIPLIER[zone]).toBeGreaterThan(ZONE_REST_MULTIPLIER.Z4 * 1.5)
    }
  })

  it("las bandas aeróbicas Z1-Z3 NO descansan más que el umbral Z4 (la tabla estaba invertida)", () => {
    // Medido en el histórico del entrenador (n=206 repeticiones de nado): el
    // multiplicador implícito es Z1=1.00, Z2=0.80, Z3=0.67 — nunca por encima
    // de Z4. La tabla previa decía 1.3/1.2/1.1, es decir, MÁS descanso para
    // nadar suave que para nadar a umbral. Un set aeróbico de técnica busca
    // continuidad, no recuperación.
    expect(ZONE_REST_MULTIPLIER.Z1).toBeLessThanOrEqual(ZONE_REST_MULTIPLIER.Z4)
    expect(ZONE_REST_MULTIPLIER.Z2).toBeLessThanOrEqual(ZONE_REST_MULTIPLIER.Z4)
    expect(ZONE_REST_MULTIPLIER.Z3).toBeLessThanOrEqual(ZONE_REST_MULTIPLIER.Z4)
    expect(ZONE_REST_MULTIPLIER.Z4).toBe(1.0)
  })
})

/* -------------------------------------------------------------------------- */
/* CALIBRACIÓN contra el histórico real del entrenador                        */
/* -------------------------------------------------------------------------- */

/**
 * Pares (distancia de repe → descanso) MEDIDOS en las descripciones de
 * natación del histórico del entrenador: 2 temporadas de TrainingPeaks, 370
 * pares extraídos. `mode` es el descanso más frecuente para esa distancia y
 * `n` el número de repeticiones observadas.
 *
 * Ver `docs/specs/importacion-historico-coach/metodologia-destilada.md` §P6.
 */
const COACH_REST_BY_DISTANCE: ReadonlyArray<{ distanceM: number; modeS: number; n: number }> = [
  { distanceM: 25, modeS: 10, n: 33 },
  { distanceM: 50, modeS: 10, n: 88 },
  { distanceM: 75, modeS: 10, n: 31 },
  { distanceM: 100, modeS: 10, n: 85 },
  { distanceM: 150, modeS: 10, n: 16 },
  { distanceM: 200, modeS: 20, n: 72 },
  { distanceM: 300, modeS: 20, n: 13 },
  { distanceM: 400, modeS: 20, n: 21 },
  { distanceM: 600, modeS: 30, n: 5 },
]

describe("restSecondsForRep — calibrado contra los pares reales del entrenador", () => {
  it("NINGUNA combinación distancia×zona supera el techo medido (p99 del histórico)", () => {
    // El fallo que motiva el techo: sin él la fórmula es un producto sin
    // acotar y emitía 325 s para un 800 Z8 y 225 s para un 800 Z7. El
    // entrenador no escribe eso ni una vez en 370 repeticiones.
    for (const zone of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      for (const d of [25, 50, 75, 100, 150, 200, 300, 400, 600, 800]) {
        expect(restSecondsForRep(d, zone)).toBeLessThanOrEqual(REST_CEILING_S)
      }
    }
  })

  it("los casos que antes se disparaban (larga distancia × zona alta) quedan acotados", () => {
    expect(restSecondsForRep(800, "Z8")).toBe(REST_CEILING_S) // antes 325 s
    expect(restSecondsForRep(800, "Z7")).toBe(REST_CEILING_S) // antes 225 s
    expect(restSecondsForRep(600, "Z8")).toBe(REST_CEILING_S) // antes 275 s
  })

  it("en la banda aeróbica reproduce el descanso del entrenador dentro de ±10 s", () => {
    // La banda aeróbica es donde el histórico tiene masa (n=364 de 370) y
    // donde la curva ancla ya estaba bien: 100→15 vs 10-15 medido, 200→20 vs
    // 20 medido, 400→30 vs 20 medido.
    for (const { distanceM, modeS } of COACH_REST_BY_DISTANCE) {
      const ours = restSecondsForRep(distanceM, "Z4")
      expect(Math.abs(ours - modeS)).toBeLessThanOrEqual(10)
    }
  })

  it("un sprint de 25 m en Z8 cae dentro de lo que el entrenador escribe en piscina (10-30 s)", () => {
    // Medido: `4x25/10" Z8` (×3), `6x25/30"` (×2), y las salidas `4x25 TOPE
    // c/40"` / `4x25 aletas c/35"` (≈17-25 s de descanso real). El valor
    // previo — 50 s — venía de la ratio de sprint de CICLISMO (1:6.5) y se
    // salía por arriba de todo el corpus de piscina.
    const r = restSecondsForRep(25, "Z8")
    expect(r).toBeGreaterThanOrEqual(10)
    expect(r).toBeLessThanOrEqual(30)
  })

  it("nadar suave (Z1) nunca descansa más que nadar a umbral (Z4), a igual distancia", () => {
    for (const d of [25, 50, 100, 200, 400]) {
      expect(restSecondsForRep(d, "Z1")).toBeLessThanOrEqual(restSecondsForRep(d, "Z4"))
    }
  })

  it("el descanso sigue DERIVÁNDOSE del intervalo: a igual zona, más distancia nunca descansa menos", () => {
    for (const zone of ["Z1", "Z4", "Z5", "Z6"]) {
      const rests = [25, 50, 100, 200, 400, 600, 800].map((d) => restSecondsForRep(d, zone))
      for (let i = 1; i < rests.length; i++) {
        expect(rests[i]).toBeGreaterThanOrEqual(rests[i - 1])
      }
    }
  })
})

/* -------------------------------------------------------------------------- */
/* Piso duro de descanso por zona (guardarraíl — caso real natación Z3,       */
/* bloques 512/524-532, 2026-08)                                              */
/* -------------------------------------------------------------------------- */

describe("ZONE_REST_FLOOR_S / isRestBelowZoneFloor", () => {
  it("Z3 tiene piso investigado de 10s (Maglischo En-1, memoria research/descanso-por-zonas-y-salida-en-nado)", () => {
    expect(ZONE_REST_FLOOR_S.Z3).toBe(10)
  })

  it("zoneRestFloorSeconds cae al piso genérico del reloj de piscina (5s) para zonas sin brief propio todavía", () => {
    expect(zoneRestFloorSeconds("Z1")).toBe(5)
    expect(zoneRestFloorSeconds("Z6")).toBe(5)
    expect(zoneRestFloorSeconds("Z8")).toBe(5)
  })

  it("zoneRestFloorSeconds usa el piso investigado cuando existe (Z3 -> 10, no el genérico 5)", () => {
    expect(zoneRestFloorSeconds("Z3")).toBe(10)
  })

  it("isRestBelowZoneFloor: por debajo del piso -> true", () => {
    expect(isRestBelowZoneFloor(5, "Z3")).toBe(true)
    expect(isRestBelowZoneFloor(9.9, "Z3")).toBe(true)
  })

  it("isRestBelowZoneFloor: en el piso o por encima -> false", () => {
    expect(isRestBelowZoneFloor(10, "Z3")).toBe(false)
    expect(isRestBelowZoneFloor(15, "Z3")).toBe(false)
  })

  it("reproduce el bug real: la familia natación Z3·desarrollo_activar tenía descanso 0 o negativo en los 10 niveles — ambos casos deben caer por debajo del piso", () => {
    // La salida vieja = ritmo de umbral Z4 (level_thresholds.z4_pace_seconds)
    // copiado tal cual; a ritmo Z3 real eso deja descanso 0 (bloque 512,
    // ancla) o negativo (los 9 niveles derivados 524-532). Ver
    // scripts/fix-swim-z3-rest-based-send-offs.ts (archivo 2026-10-11-scripts-versionados) para la derivación completa.
    expect(isRestBelowZoneFloor(0, "Z3")).toBe(true)
    expect(isRestBelowZoneFloor(-12.62, "Z3")).toBe(true)
  })

  it("el descanso corregido (~13-17s, formula ritmo Z3 + descanso objetivo) queda por encima del piso", () => {
    for (const r of [12.98, 13.85, 14.44, 15.39, 15.99, 16.59, 17.19, 15.58, 16.78]) {
      expect(isRestBelowZoneFloor(r, "Z3")).toBe(false)
    }
  })

  it("LA TRAMPA: si se le pasa una SALIDA en vez de un descanso, aprueba SIEMPRE", () => {
    // Esto no es un fallo de esta función: es su contrato. Se deja escrito
    // porque es el fallo que tuvo el guardarraíl durante toda su primera vida —
    // `measureLevelVolume().avgRestSeconds` devuelve la salida ENTERA para un
    // send-off, y compararla con un piso de 10s no puede cazar nada.
    for (const salida of [150, 140, 135, 125, 120, 115, 105, 100, 95, 90]) {
      expect(isRestBelowZoneFloor(salida, "Z3")).toBe(false)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* El mismo piso, partiendo de una SALIDA (send-off)                          */
/* -------------------------------------------------------------------------- */

describe("zonePaceSecondsPer100 — el ritmo de la zona, por computePaceZone", () => {
  it("punto medio de la banda: Z3 (0.850-0.940) sobre un umbral de 100s/100m", () => {
    // computePaceZone: pace = umbral / pct. slow = 100/0.85 = 117.65,
    // fast = 100/0.94 = 106.38. Punto medio = 112.01.
    const p = zonePaceSecondsPer100({ thresholdPaceSeconds: 100, pctLow: 0.85, pctHigh: 0.94 })
    expect(p).toBeCloseTo(112.01, 1)
  })

  it("los bordes de la banda: `slow` es más lento (más segundos) que `fast`", () => {
    const slow = zonePaceSecondsPer100({ thresholdPaceSeconds: 100, pctLow: 0.85, pctHigh: 0.94, bandPoint: "slow" })
    const fast = zonePaceSecondsPer100({ thresholdPaceSeconds: 100, pctLow: 0.85, pctHigh: 0.94, bandPoint: "fast" })
    expect(slow).toBeCloseTo(117.65, 1)
    expect(fast).toBeCloseTo(106.38, 1)
    expect(slow!).toBeGreaterThan(fast!)
  })

  it("sin umbral o sin banda devuelve null — NO un número inventado", () => {
    expect(zonePaceSecondsPer100({ thresholdPaceSeconds: null, pctLow: 0.85, pctHigh: 0.94 })).toBeNull()
    expect(zonePaceSecondsPer100({ thresholdPaceSeconds: 100, pctLow: null, pctHigh: 0.94 })).toBeNull()
    expect(zonePaceSecondsPer100({ thresholdPaceSeconds: 100, pctLow: 0.85, pctHigh: undefined })).toBeNull()
    expect(zonePaceSecondsPer100({ thresholdPaceSeconds: 0, pctLow: 0.85, pctHigh: 0.94 })).toBeNull()
  })
})

describe("checkSendOffRestFloor — una salida NO es un descanso", () => {
  /** Ritmo Z3 real de cada nivel: level_thresholds.z4_pace_seconds + banda Z3. */
  const Z4_PACE_BY_N: Record<number, number> = {
    1: 120, 2: 110, 3: 105, 4: 100, 5: 95, 6: 90, 7: 80, 8: 75, 9: 70, 10: 65,
  }
  const z3Pace = (n: number, bandPoint: "mid" | "slow" | "fast" = "mid") =>
    zonePaceSecondsPer100({ thresholdPaceSeconds: Z4_PACE_BY_N[n], pctLow: 0.85, pctHigh: 0.94, bandPoint })

  it("EL BUG REAL: las salidas VIEJAS de natación·Z3·desarrollo_activar quedan MARCADAS en los 10 niveles", () => {
    // Salidas de antes de la migración 20260812 (snapshot del rollback): eran
    // EXACTAMENTE el ritmo de umbral Z4 del nivel, así que a ritmo Z3 (más
    // lento) el descanso sale NEGATIVO. `isRestBelowZoneFloor` mirando la
    // salida entera aprobaba las diez; esto las marca todas.
    const VIEJAS: Record<number, number> = {
      1: 120, 2: 110, 3: 105, 4: 100, 5: 95, 6: 90, 7: 80, 8: 75, 9: 70, 10: 65,
    }
    for (const n of Object.keys(VIEJAS).map(Number)) {
      const salida = VIEJAS[n]!
      // Lo que decía el guardarraíl viejo mirando la salida: "ok".
      expect(isRestBelowZoneFloor(salida, "Z3")).toBe(false)
      // Lo que dice el nuevo:
      const c = checkSendOffRestFloor({
        sendOffS: salida,
        repDistanceM: 100,
        zone: "Z3",
        zonePaceSecondsPer100: z3Pace(n),
      })
      expect(c.verdict).toBe("below_floor")
      expect(c.restS!).toBeLessThan(0)
    }
  })

  it("las salidas YA CORREGIDAS de esa familia pasan (descanso real 13-17s sobre un piso de 10s)", () => {
    const HOY: Record<number, number> = {
      1: 150, 2: 140, 3: 135, 4: 125, 5: 120, 6: 115, 7: 105, 8: 100, 9: 95, 10: 90,
    }
    for (const n of Object.keys(HOY).map(Number)) {
      const c = checkSendOffRestFloor({
        sendOffS: HOY[n]!,
        repDistanceM: 100,
        zone: "Z3",
        zonePaceSecondsPer100: z3Pace(n),
      })
      expect(c.verdict).toBe("ok")
      expect(c.restS!).toBeGreaterThanOrEqual(10)
      expect(c.restS!).toBeLessThanOrEqual(18)
    }
  })

  it("HONESTIDAD: sin ritmo dice `unknown`, NUNCA `ok`", () => {
    for (const pace of [null, undefined, 0, -1, NaN]) {
      const c = checkSendOffRestFloor({
        sendOffS: 90,
        repDistanceM: 100,
        zone: "Z3",
        zonePaceSecondsPer100: pace,
      })
      expect(c.verdict).toBe("unknown")
      expect(c.restS).toBeNull()
    }
  })

  it("HONESTIDAD: sin distancia de repe o sin salida, también `unknown`", () => {
    expect(
      checkSendOffRestFloor({ sendOffS: 90, repDistanceM: null, zone: "Z3", zonePaceSecondsPer100: 100 }).verdict,
    ).toBe("unknown")
    expect(
      checkSendOffRestFloor({ sendOffS: null, repDistanceM: 100, zone: "Z3", zonePaceSecondsPer100: 100 }).verdict,
    ).toBe("unknown")
  })

  it("la distancia escala el tiempo de nado: la misma salida vale para 100m y no para 200m", () => {
    const cien = checkSendOffRestFloor({ sendOffS: 130, repDistanceM: 100, zone: "Z3", zonePaceSecondsPer100: 112 })
    const dos = checkSendOffRestFloor({ sendOffS: 130, repDistanceM: 200, zone: "Z3", zonePaceSecondsPer100: 112 })
    expect(cien.verdict).toBe("ok")
    expect(cien.repSecondsEstimate).toBeCloseTo(112, 1)
    expect(dos.verdict).toBe("below_floor")
    expect(dos.repSecondsEstimate).toBeCloseTo(224, 1)
  })

  it("usa el piso de SU zona: 7s de descanso pasa en Z1 (piso genérico 5s) y no en Z3 (piso 10s)", () => {
    const z1 = checkSendOffRestFloor({ sendOffS: 107, repDistanceM: 100, zone: "Z1", zonePaceSecondsPer100: 100 })
    const z3 = checkSendOffRestFloor({ sendOffS: 107, repDistanceM: 100, zone: "Z3", zonePaceSecondsPer100: 100 })
    expect(z1.verdict).toBe("ok")
    expect(z3.verdict).toBe("below_floor")
  })

  it("el punto de la BANDA cambia el veredicto — y por eso es una decisión, no un hecho", () => {
    // N4 de la familia: salida 125s. Con el punto medio pasa; anclado al borde
    // LENTO de Z3 (la repe cuesta más), no.
    const mid = checkSendOffRestFloor({
      sendOffS: 125, repDistanceM: 100, zone: "Z3", zonePaceSecondsPer100: z3Pace(4, "mid"),
    })
    const slow = checkSendOffRestFloor({
      sendOffS: 125, repDistanceM: 100, zone: "Z3", zonePaceSecondsPer100: z3Pace(4, "slow"),
    })
    expect(mid.verdict).toBe("ok")
    expect(slow.verdict).toBe("below_floor")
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

/* -------------------------------------------------------------------------- */
/* Volumen de sesión por nivel — fuente ÚNICA para generador (swim-generator  */
/* .ts, re-exportada como sessionVolumeRangeForLevel) y juez (expert-checks   */
/* .ts, re-exportada como volumeRangeForLevel). Cobertura exhaustiva de estos */
/* dos re-exports vive en swim-generator.test.ts / expert-checks.test.ts;    */
/* aquí solo se cubre el origen para que la fórmula tenga test colocado.     */
/* -------------------------------------------------------------------------- */

describe("defaultVolumeForLevel (perfil triatleta, umbral-natacion-z4.md §4)", () => {
  it("escala monótono N1 < N10 y satura fuera de rango", () => {
    expect(defaultVolumeForLevel(1)).toBeLessThan(defaultVolumeForLevel(10))
    expect(defaultVolumeForLevel(0)).toBe(defaultVolumeForLevel(1))
    expect(defaultVolumeForLevel(99)).toBe(defaultVolumeForLevel(10))
  })

  it("N1≈1400, N10≈3704 (fórmula 1400+(n-1)*256)", () => {
    expect(defaultVolumeForLevel(1)).toBe(1400)
    expect(defaultVolumeForLevel(10)).toBe(3704)
  })
})

describe("sessionVolumeRangeForLevel (±20% de defaultVolumeForLevel)", () => {
  it("min/max son el 80%/120% del típico, redondeados", () => {
    const typical = defaultVolumeForLevel(5)
    const { min, max } = sessionVolumeRangeForLevel(5)
    expect(min).toBe(Math.round(typical * 0.8))
    expect(max).toBe(Math.round(typical * 1.2))
  })

  it("el rango crece monótono con el nivel (N1 < N10 en min y max)", () => {
    const low = sessionVolumeRangeForLevel(1)
    const high = sessionVolumeRangeForLevel(10)
    expect(low.min).toBeLessThan(high.min)
    expect(low.max).toBeLessThan(high.max)
  })
})

/* -------------------------------------------------------------------------- */
/* Alternativas apiladas ("elige UNA de las dos") — §6                         */
/* -------------------------------------------------------------------------- */

describe("mentionsAlternativeVariant", () => {
  it("detecta las notas REALES del bug del bloque #514 (dos series alternativas apiladas)", () => {
    expect(
      mentionsAlternativeVariant(
        "Variante con snorkel para fijar la posición; elige UNA de las dos variantes, no las hagas seguidas.",
      ),
    ).toBe(true)
    expect(
      mentionsAlternativeVariant("Alternativa sin material; elige UNA de las dos variantes."),
    ).toBe(true)
  })

  it("detecta otras fórmulas de elección habituales", () => {
    expect(mentionsAlternativeVariant("Opción B si no tienes palas")).toBe(true)
    expect(mentionsAlternativeVariant("En su lugar puedes hacer 8x50")).toBe(true)
    expect(mentionsAlternativeVariant("Escoge una de las dos según el material")).toBe(true)
  })

  it("NO se dispara con el uso legítimo de 'variante' para nombrar un drill", () => {
    expect(mentionsAlternativeVariant("variante de puntos muertos")).toBe(false)
    expect(mentionsAlternativeVariant("variante del catch-up con rolido")).toBe(false)
    expect(mentionsAlternativeVariant("Progresivo: aprieta el ritmo repe a repe")).toBe(false)
    expect(mentionsAlternativeVariant(null)).toBe(false)
    expect(mentionsAlternativeVariant("")).toBe(false)
  })
})

describe("stripAlternativeVariantMentions", () => {
  it("quita SOLO las frases de la disyuntiva y conserva el resto", () => {
    const note = "Codo alto en la fase de agarre. Elige una de las dos variantes."
    expect(stripAlternativeVariantMentions(note)).toBe("Codo alto en la fase de agarre.")
  })

  it("devuelve cadena vacía si toda la nota era la disyuntiva", () => {
    expect(
      stripAlternativeVariantMentions("Alternativa sin material; elige UNA de las dos variantes."),
    ).toBe("")
  })

  it("deja intacta una nota sin disyuntiva", () => {
    expect(stripAlternativeVariantMentions("variante de puntos muertos")).toBe(
      "variante de puntos muertos",
    )
    expect(stripAlternativeVariantMentions(null)).toBe("")
  })
})
