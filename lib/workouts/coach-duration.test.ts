import { describe, it, expect } from "vitest"

import {
  COACH_DURATION_MIN_MINUTES,
  COACH_DURATION_ROUNDING_BANDS,
  floorCoachSessionMinutes,
  roundCoachSessionMinutes,
  roundCoachSessionSeconds,
} from "@/lib/workouts/coach-duration"

/* -------------------------------------------------------------------------- */
/* roundCoachSessionMinutes — la política del coach (2026-08-03)              */
/* -------------------------------------------------------------------------- */

describe("roundCoachSessionMinutes — valores de entrenador, no minutos crudos", () => {
  it("LOS EJEMPLOS DEL COACH: 151' → 150' · 172' → 165' (el más cercano) · 47' → 45'", () => {
    expect(roundCoachSessionMinutes(151)).toBe(150)
    // 172 está a 7 de 165 y a 8 de 180: gana 165 ("según cercanía").
    expect(roundCoachSessionMinutes(172)).toBe(165)
    expect(roundCoachSessionMinutes(47)).toBe(45)
  })

  it("banda ≤60': múltiplos de 5'", () => {
    expect(roundCoachSessionMinutes(22)).toBe(20)
    expect(roundCoachSessionMinutes(23)).toBe(25)
    expect(roundCoachSessionMinutes(38)).toBe(40)
    expect(roundCoachSessionMinutes(55)).toBe(55)
    expect(roundCoachSessionMinutes(58)).toBe(60)
  })

  it("banda 60'-120': múltiplos de 10'", () => {
    expect(roundCoachSessionMinutes(61)).toBe(60)
    expect(roundCoachSessionMinutes(69)).toBe(70)
    expect(roundCoachSessionMinutes(101.2)).toBe(100)
    expect(roundCoachSessionMinutes(117)).toBe(120)
  })

  it("banda >120': múltiplos de 15'", () => {
    expect(roundCoachSessionMinutes(121)).toBe(120)
    expect(roundCoachSessionMinutes(128)).toBe(135)
    expect(roundCoachSessionMinutes(237.6)).toBe(240)
    expect(roundCoachSessionMinutes(303.6)).toBe(300)
  })

  it("BORDES de banda: 60, 90 y 120 exactos ya son valores de entrenador y no se mueven", () => {
    expect(roundCoachSessionMinutes(60)).toBe(60) // techo de la banda de 5'
    expect(roundCoachSessionMinutes(90)).toBe(90) // pleno de la banda de 10'
    expect(roundCoachSessionMinutes(120)).toBe(120) // techo de la banda de 10'
  })

  it("un valor ya redondo en su banda es PUNTO FIJO (idempotente)", () => {
    for (const v of [5, 20, 45, 60, 70, 110, 120, 135, 150, 165, 300]) {
      expect(roundCoachSessionMinutes(v), `${v}'`).toBe(v)
      expect(roundCoachSessionMinutes(roundCoachSessionMinutes(v)), `${v}' dos pasadas`).toBe(
        roundCoachSessionMinutes(v),
      )
    }
  })

  it("NEGATIVOS, cero y no-finitos → 0 (nunca inventa una sesión ni devuelve negativos)", () => {
    expect(roundCoachSessionMinutes(-30)).toBe(0)
    expect(roundCoachSessionMinutes(0)).toBe(0)
    expect(roundCoachSessionMinutes(Number.NaN)).toBe(0)
    expect(roundCoachSessionMinutes(Number.POSITIVE_INFINITY)).toBe(0)
  })

  it("MÍNIMOS: una entrada positiva minúscula sube al suelo (5'), no a 0", () => {
    expect(roundCoachSessionMinutes(1)).toBe(COACH_DURATION_MIN_MINUTES)
    expect(roundCoachSessionMinutes(2)).toBe(COACH_DURATION_MIN_MINUTES)
    expect(roundCoachSessionMinutes(4)).toBe(COACH_DURATION_MIN_MINUTES)
  })

  it("es monótona no decreciente, también al cruzar de banda (60→61, 120→121)", () => {
    let prev = 0
    for (let m = 1; m <= 360; m++) {
      const v = roundCoachSessionMinutes(m)
      expect(v, `${m}'`).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })

  it("el resultado siempre cae en el múltiplo de SU banda (invariante de las constantes)", () => {
    for (let m = 20; m <= 360; m += 7) {
      const v = roundCoachSessionMinutes(m)
      const band = COACH_DURATION_ROUNDING_BANDS.find((b) => v <= b.hastaMinutos)!
      expect(v % band.multiploMinutos, `${m}' → ${v}'`).toBe(0)
    }
  })
})

/* -------------------------------------------------------------------------- */
/* roundCoachSessionSeconds — la unidad de planned_duration_s                  */
/* -------------------------------------------------------------------------- */

describe("roundCoachSessionSeconds", () => {
  it("9060 s (151') → 9000 s (150') — el caso de la cola 'Por validar'", () => {
    expect(roundCoachSessionSeconds(9060)).toBe(9000)
  })

  it("equivale a la variante en minutos × 60", () => {
    for (const s of [1350, 2700, 2820, 4140, 7020, 10320]) {
      expect(roundCoachSessionSeconds(s)).toBe(roundCoachSessionMinutes(s / 60) * 60)
    }
  })

  it("no finitos y ≤ 0 → 0", () => {
    expect(roundCoachSessionSeconds(0)).toBe(0)
    expect(roundCoachSessionSeconds(-60)).toBe(0)
    expect(roundCoachSessionSeconds(Number.NaN)).toBe(0)
  })
})

/* -------------------------------------------------------------------------- */
/* floorCoachSessionMinutes — respetar techos duros (cap de presupuesto)       */
/* -------------------------------------------------------------------------- */

describe("floorCoachSessionMinutes", () => {
  it("mayor múltiplo de entrenador ≤ la entrada, por banda", () => {
    expect(floorCoachSessionMinutes(216)).toBe(210) // >120 → 15'
    expect(floorCoachSessionMinutes(119)).toBe(110) // 60-120 → 10'
    expect(floorCoachSessionMinutes(59)).toBe(55) // ≤60 → 5'
    expect(floorCoachSessionMinutes(150)).toBe(150) // ya redondo → intacto
  })

  it("techos degenerados (< primer múltiplo) → 0, nunca negativo", () => {
    expect(floorCoachSessionMinutes(3)).toBe(0)
    expect(floorCoachSessionMinutes(0)).toBe(0)
    expect(floorCoachSessionMinutes(-10)).toBe(0)
    expect(floorCoachSessionMinutes(Number.NaN)).toBe(0)
  })

  it("nunca supera la entrada (a diferencia del redondeo al más cercano)", () => {
    for (let m = 1; m <= 360; m += 3) {
      expect(floorCoachSessionMinutes(m), `${m}'`).toBeLessThanOrEqual(m)
    }
  })
})
