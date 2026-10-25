/**
 * `N x (a/b/c/…)` — repetición de TRAMOS CRONOMETRADOS con zona, en orden —
 * y la frontera de bloque delante de un grupo `Nx(`.
 *
 * Origen: carrera del 21-oct-2026, texto del entrenador
 *   16'Z1 4x40" 3x(1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1) 10'Z1   (él: 50')
 * salía `partial` con SOLO los dos Z1: la serie principal quedaba en notas
 * porque `BLOCK_START_RE` no veía `3x(` como principio de bloque (la cadena
 * `4x40" 3x(…)` se leía como un único segmento) y, aunque se separase, la vía
 * de `/` = «descanso del esfuerzo anterior» se rendía con 6 tramos.
 */
import { describe, expect, it } from "vitest"
import { parseWorkoutDescription } from "./parser"
import type { Step } from "./structure"

function segundos(steps: readonly Step[]): number {
  let t = 0
  for (const s of steps) {
    if (s.type === "repeat") t += (s.reps ?? 1) * segundos(s.children ?? [])
    else t += s.duration_s ?? 0
  }
  return t
}

const T = (d: string) => parseWorkoutDescription(d, "carrera")

describe("N x (a/b/c/…) de tramos cronometrados", () => {
  it("21-oct: serie principal de 6 tramos en orden, aceleraciones 4x40\" y calentamiento/vuelta", () => {
    const r = T(`16'Z1 4x40" 3x(1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1) 10'Z1`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toEqual([
      { type: "interval", duration_s: 960, target: { zone: "Z1" } },
      { type: "repeat", reps: 4, children: [{ type: "interval", duration_s: 40 }] },
      {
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
      },
      { type: "interval", duration_s: 600, target: { zone: "Z1" } },
    ])
    // 16' + 4x40" + 3x5'30" + 10' = 45'10". Los 50' de él incluyen la
    // recuperación de las 4 aceleraciones (~1'10" cada una), que el texto no
    // escribe y el lector no inventa.
    expect(segundos(r.structure!.steps)).toBe(2710)
  })

  it("4x(1'Z5/1'Z1/1'Z6/1'Z1) suelto y con calentamiento/vuelta", () => {
    for (const d of [`4x(1'Z5/1'Z1/1'Z6/1'Z1)`, `20'Z1 4x(1'Z5/1'Z1/1'Z6/1'Z1) 10'Z1`]) {
      const r = T(d)
      expect(r.status).toBe("parsed")
      const rep = r.structure!.steps.find((s) => s.type === "repeat")!
      expect(rep.reps).toBe(4)
      expect(rep.children!.map((c) => [c.type, c.target?.zone])).toEqual([
        ["interval", "Z5"],
        ["rest", "Z1"],
        ["interval", "Z6"],
        ["rest", "Z1"],
      ])
    }
  })

  it("4x40\" suelto sigue siendo 4 aceleraciones de 40\" sin zona", () => {
    const r = T(`4x40"`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toEqual([
      { type: "repeat", reps: 4, children: [{ type: "interval", duration_s: 40 }] },
    ])
  })

  it("dos grupos pegados por espacio se leen los dos", () => {
    const r = T(`10'Z1 3x(4'Z4/2') 5x(1'Z5/1'Z1) 10'Z1`)
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps.filter((s) => s.type === "repeat").map((s) => s.reps)).toEqual([3, 5])
  })
})

describe("los textos del mismo mes siguen leyéndose igual", () => {
  it("3x4'Z4/2' y 4x4'Z4/2' con calentamiento y vuelta", () => {
    for (const [d, n] of [
      [`20'Z1 3x4'Z4/2' 10'Z1`, 3],
      [`20'Z1 4x4'Z4/2' 10'Z1`, 4],
    ] as const) {
      const r = T(d)
      expect(r.status).toBe("parsed")
      expect(r.structure!.steps[1]).toEqual({
        type: "repeat",
        reps: n,
        children: [
          { type: "interval", duration_s: 240, target: { zone: "Z4" } },
          { type: "rest", duration_s: 120 },
        ],
      })
    }
  })

  it("4x40\" 10x1'Z5/1'Z1 (sin paréntesis)", () => {
    const r = T(`16'Z1 4x40" 10x1'Z5/1'Z1 10'Z1`)
    expect(r.status).toBe("parsed")
    expect(segundos(r.structure!.steps)).toBe(960 + 160 + 10 * 120 + 600)
  })

  it("grupos de 2 tramos conservan la vía de siempre (esfuerzo + recuperación)", () => {
    const r = T(`3x(4'Z4/2')`)
    expect(r.structure!.steps[0]).toEqual({
      type: "repeat",
      reps: 3,
      children: [
        { type: "interval", duration_s: 240, target: { zone: "Z4" } },
        { type: "rest", duration_s: 120 },
      ],
    })
  })

  it("un grupo ilegible no se lleva por delante los bloques bien leídos de al lado", () => {
    // `2x(5'Z2-2'suave)` ya se lee (tramos por guion, 25-oct:
    // parser-tp-duracion-25oct.test.ts); sin zona ni palabra en el 2.º tramo
    // sigue siendo ilegible.
    const r = T(`10'Z1 2x(5'Z2-2') 5'Z1`)
    expect(r.status).toBe("partial")
    expect(segundos(r.structure!.steps)).toBeGreaterThanOrEqual(600)
  })
})
