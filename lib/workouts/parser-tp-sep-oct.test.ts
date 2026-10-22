/**
 * Lo planificado de TrainingPeaks del 1-sep al 31-oct-2026 (los tres atletas
 * reales, `corpus_sesiones`): los textos que el lector dejaba `partial` y que
 * tienen UNA lectura clara. Los literales son los suyos.
 *
 *  1. Palabras de ejecución en forma corta, fuera del agua: `PROG` (carrera y
 *     bici), `faciles.`, `en progresion` (bici) → modificador, sin inventar zona,
 *     igual que ya hacían `progresivos` y `suaves`.
 *  2. `Nx a/b/c…` de tramos cronometrados SIN paréntesis: la misma repetición en
 *     orden que `Nx(a/b/c…)`. Con cuatro tramos la vía de `/` leía el `1'Z6`
 *     como recuperación; con seis se rendía.
 *  3. Natación: el desglose exacto de una repetición también se pega a su
 *     cabecera cuando la cabecera trae dos cadenas de reps (`2x 4x75/10"`).
 *
 * La garantía de que nada de lo que ya se leía `parsed` cambia no está aquí:
 * se midió sobre los 3.287 textos distintos de `corpus_sesiones` y `workouts`
 * (huella de estructura, notas y aplanados idéntica en los 2.314 `parsed`).
 */
import { describe, expect, it } from "vitest"
import { parseWorkoutDescription } from "./parser"

const carrera = (d: string) => parseWorkoutDescription(d, "carrera")
const bici = (d: string) => parseWorkoutDescription(d, "ciclismo")
const nado = (d: string) => parseWorkoutDescription(d, "natacion")

describe("PROG / fáciles / en progresión fuera del agua", () => {
  it(`carrera: 16'Z1 4x40" PROG 10x1'Z5/1'Z1 10'Z1`, () => {
    const r = carrera(`16'Z1 4x40" PROG 10x1'Z5/1'Z1 10'Z1`)
    expect(r.status).toBe("parsed")
    expect(r.executionNotes).toBeUndefined()
    expect(r.structure!.steps[1]).toEqual({
      type: "repeat",
      reps: 4,
      children: [{ type: "interval", duration_s: 40, target: { modifier: "PROG" } }],
    })
  })

  it(`carrera: 4x30"PROG pegado`, () => {
    const r = carrera(`4x30"PROG 5x3'Z5+1'Z1`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0]).toEqual({
      type: "repeat",
      reps: 4,
      children: [{ type: "interval", duration_s: 30, target: { modifier: "PROG" } }],
    })
  })

  it(`bici: 4x15' faciles. (con el punto final)`, () => {
    const r = bici(`4x15' faciles.`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 4,
        children: [{ type: "interval", duration_s: 900, target: { modifier: "faciles" } }],
      },
    ])
  })

  it(`bici: 4x4' en progresion`, () => {
    const r = bici(`4x4' en progresion`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 4,
        children: [{ type: "interval", duration_s: 240, target: { modifier: "en progresion" } }],
      },
    ])
  })

  it(`bici: «en circuito» es el LUGAR (dictado 22-oct-2026): solo nota, y el entreno ya sale parsed`, () => {
    const r = bici(`3x5' en progresion en circuito`)
    expect(r.status).toBe("parsed")
    expect(r.executionNotes).toBeUndefined()
  })

  it("no se inventa zona: el progresivo no lleva `zone`", () => {
    const r = carrera(`4x40" PROG`)
    const hoja = r.structure!.steps[0]!.children![0]!
    expect(hoja.target?.zone).toBeUndefined()
  })

  it("en natación PROG sigue siendo SU vocabulario (no pasa por aquí)", () => {
    // Si el modificador de fuera del agua se comiera el `prog`, el `1-4` se
    // quedaría suelto y la progresión repartida sobre las reps desaparecería.
    const r = nado(`8x50/10" prog 1-4`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0]!.progression).toEqual({ kind: "autorregulada", over_reps: 4 })
  })
})

describe("Nx tramo/tramo/tramo… sin paréntesis", () => {
  it(`carrera: 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 se lee como 3x(…)`, () => {
    const sin = carrera(`16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`)
    const con = carrera(`16'Z1 4x40" PROG 3x(1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1) 10'Z1`)
    expect(sin.status).toBe("parsed")
    expect(sin.structure).toEqual(con.structure)
    expect(sin.structure!.steps[2]).toEqual({
      type: "repeat",
      reps: 3,
      children: [
        { type: "interval", duration_s: 60, target: { zone: "Z5" } },
        { type: "rest", duration_s: 60, target: { zone: "Z1" } },
        { type: "interval", duration_s: 60, target: { zone: "Z6" } },
        { type: "rest", duration_s: 60, target: { zone: "Z1" } },
        { type: "interval", duration_s: 30, target: { zone: "Z7" } },
        { type: "rest", duration_s: 60, target: { zone: "Z1" } },
      ],
    })
  })

  it(`carrera: con cuatro tramos el 1'Z6 es esfuerzo, no recuperación`, () => {
    const r = carrera(`16'Z1 4x40" PROG 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1`)
    expect(r.status).toBe("parsed")
    const serie = r.structure!.steps[2]!
    expect(serie.reps).toBe(4)
    expect(serie.children![2]).toEqual({ type: "interval", duration_s: 60, target: { zone: "Z6" } })
  })

  it(`dos tramos (10x1'Z5/1'Z1) siguen por la vía de siempre`, () => {
    const r = carrera(`10x1'Z5/1'Z1`)
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 10,
        children: [
          { type: "interval", duration_s: 60, target: { zone: "Z5" } },
          { type: "rest", duration_s: 60, target: { zone: "Z1" } },
        ],
      },
    ])
  })
})

describe("natación: desglose bajo una cabecera con dos cadenas de reps", () => {
  it(`2x 4x75/10" 25Z1-25PN ESP-25Z1`, () => {
    const r = nado(`2x 4x75/10" 25Z1-25PN ESP-25Z1`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 2,
        children: [
          {
            type: "repeat",
            reps: 4,
            children: [
              { type: "interval", distance_m: 25, target: { zone: "Z1" } },
              { type: "interval", distance_m: 25, stroke: "espalda", mode: "patada" },
              { type: "interval", distance_m: 25, target: { zone: "Z1" } },
              { type: "rest", duration_s: 10 },
            ],
          },
        ],
      },
    ])
  })

  it("si el desglose no cuadra con la distancia, no se pega", () => {
    const r = nado(`2x 4x75/10" 25Z1-25PN`)
    expect(r.status).not.toBe("parsed")
  })
})
