/**
 * brick-split.test.ts — Reparto de un BRICK por disciplina (decisión-independiente).
 *
 * Demuestra:
 *  (a) detección de brick por ≥2 disciplinas EFECTIVAS distintas,
 *  (b) reparto de dosis por disciplina, con herencia de la sesión,
 *  (c) regresión: una sesión mono-disciplina da UNA entrada con toda la dosis,
 *  (d) los HOOKS de doctrina con su default neutro (coste 0, dureza = máximo,
 *      líder = más volumen).
 */

import { describe, it, expect } from "vitest"
import {
  isBrickSession,
  disciplinesPresent,
  effectiveSegmentDiscipline,
  sessionDisciplineSplit,
  leadDisciplineOf,
  aggregateBrickHardness,
  TRANSITION_COST,
  type BrickSegmentInput,
} from "./brick-split"

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** Brick bici→carrera: main bici 60' + transición (hereda) + main carrera 15'. */
function brickBikeRun(): BrickSegmentInput[] {
  return [
    { disciplineCode: "ciclismo", durationSeconds: 3600, volumeMeters: null },
    // Transición: no declara disciplina → hereda la de la sesión (ciclismo).
    { disciplineCode: null, durationSeconds: 120, volumeMeters: null },
    { disciplineCode: "carrera", durationSeconds: 900, volumeMeters: null },
  ]
}

/** Sesión mono-disciplina de natación: 3 segmentos, todos heredan (null). */
function monoSwim(): BrickSegmentInput[] {
  return [
    { disciplineCode: null, durationSeconds: null, volumeMeters: 400 },
    { disciplineCode: null, durationSeconds: null, volumeMeters: 1500 },
    { disciplineCode: null, durationSeconds: null, volumeMeters: 200 },
  ]
}

/* -------------------------------------------------------------------------- */
/* effectiveSegmentDiscipline                                                  */
/* -------------------------------------------------------------------------- */

describe("effectiveSegmentDiscipline — herencia de la sesión", () => {
  it("segmento con disciplina propia gana", () => {
    expect(effectiveSegmentDiscipline("carrera", "ciclismo")).toBe("carrera")
  })
  it("segmento sin disciplina hereda la de la sesión", () => {
    expect(effectiveSegmentDiscipline(null, "ciclismo")).toBe("ciclismo")
    expect(effectiveSegmentDiscipline(undefined, "ciclismo")).toBe("ciclismo")
  })
  it("ni segmento ni sesión → null", () => {
    expect(effectiveSegmentDiscipline(null, null)).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */
/* Detección de brick                                                          */
/* -------------------------------------------------------------------------- */

describe("isBrickSession / disciplinesPresent", () => {
  it("bici→carrera es un brick (2 disciplinas efectivas)", () => {
    const segs = brickBikeRun()
    expect(disciplinesPresent(segs, "ciclismo")).toEqual(["ciclismo", "carrera"])
    expect(isBrickSession(segs, "ciclismo")).toBe(true)
  })

  it("sesión mono-disciplina NO es brick (todos heredan la misma)", () => {
    const segs = monoSwim()
    expect(disciplinesPresent(segs, "natacion")).toEqual(["natacion"])
    expect(isBrickSession(segs, "natacion")).toBe(false)
  })

  it("segmentos que declaran todos la MISMA disciplina no es brick", () => {
    const segs: BrickSegmentInput[] = [
      { disciplineCode: "ciclismo", durationSeconds: 1800, volumeMeters: null },
      { disciplineCode: "ciclismo", durationSeconds: 1800, volumeMeters: null },
    ]
    expect(isBrickSession(segs, "ciclismo")).toBe(false)
  })

  it("brick nado→carrera (existen en el histórico del coach)", () => {
    const segs: BrickSegmentInput[] = [
      { disciplineCode: "natacion", durationSeconds: null, volumeMeters: 1400 },
      { disciplineCode: "carrera", durationSeconds: 1800, volumeMeters: null },
    ]
    expect(isBrickSession(segs, "natacion")).toBe(true)
  })
})

/* -------------------------------------------------------------------------- */
/* Reparto de dosis                                                            */
/* -------------------------------------------------------------------------- */

describe("sessionDisciplineSplit", () => {
  it("brick bici→carrera reparte la dosis a AMBAS disciplinas (no todo a bici)", () => {
    const split = sessionDisciplineSplit(brickBikeRun(), "ciclismo")
    const byCode = Object.fromEntries(split.map((d) => [d.disciplineCode, d]))

    // Ciclismo = main bici (3600) + transición heredada (120) = 3720 s.
    expect(byCode["ciclismo"].durationSeconds).toBe(3720)
    // Carrera = 900 s (VISIBLE, antes contaba como ciclismo).
    expect(byCode["carrera"].durationSeconds).toBe(900)
    // La carrera existe como disciplina propia.
    expect(byCode["carrera"]).toBeDefined()
  })

  it("regresión: sesión mono-disciplina → UNA entrada con toda la dosis", () => {
    const split = sessionDisciplineSplit(monoSwim(), "natacion")
    expect(split).toHaveLength(1)
    expect(split[0].disciplineCode).toBe("natacion")
    expect(split[0].volumeMeters).toBe(400 + 1500 + 200)
    expect(split[0].durationSeconds).toBe(0)
  })

  it("segmentos sin disciplina resoluble se ignoran", () => {
    const split = sessionDisciplineSplit(
      [{ disciplineCode: null, durationSeconds: 600, volumeMeters: null }],
      null,
    )
    expect(split).toHaveLength(0)
  })
})

/* -------------------------------------------------------------------------- */
/* Hooks de doctrina — defaults neutros                                        */
/* -------------------------------------------------------------------------- */

describe("hooks de doctrina (placeholders con default neutro)", () => {
  it("(a) TRANSITION_COST default = 0 (la transición no suma dosis propia hoy)", () => {
    expect(TRANSITION_COST).toBe(0)
  })

  it("(b) aggregateBrickHardness = máximo de las mitades + bump (decisión coach)", () => {
    expect(aggregateBrickHardness([3, 7])).toBeCloseTo(7 * 1.1)
    expect(aggregateBrickHardness([9, 2, 5])).toBeCloseTo(9 * 1.1)
    expect(aggregateBrickHardness([])).toBe(0)
  })

  it("(c) leadDisciplineOf default = la de más volumen (más dosis)", () => {
    const split = sessionDisciplineSplit(brickBikeRun(), "ciclismo")
    // Ciclismo (3720 s) > carrera (900 s) → líder = ciclismo (la de arranque, que
    // aquí coincide con la de más volumen; el default es "más volumen").
    expect(leadDisciplineOf(split)).toBe("ciclismo")
  })

  it("(c) líder cambia si la segunda disciplina tiene más volumen", () => {
    const runHeavy: BrickSegmentInput[] = [
      { disciplineCode: "ciclismo", durationSeconds: 600, volumeMeters: null },
      { disciplineCode: "carrera", durationSeconds: 3600, volumeMeters: null },
    ]
    const split = sessionDisciplineSplit(runHeavy, "ciclismo")
    expect(leadDisciplineOf(split)).toBe("carrera")
  })

  it("(c) leadDisciplineOf de un split vacío → null", () => {
    expect(leadDisciplineOf([])).toBeNull()
  })
})
