/**
 * Las tres formas suyas del nado del grupo Adarraga (26-oct-2026) que el
 * lector no leía entero: la respiración sin «RESP» (`100C3C5`), la barra
 * entre los trozos de una repetición (`50PROG 1-3 / 50Z1`) y la marca con
 * número que se perdía dentro de un reparto (`100 RESP C3-C5`).
 */
import { describe, expect, it } from "vitest"

import { normalizarRespiracionSuelta, parseWorkoutDescription } from "@/lib/workouts/parser"

describe("la respiración sin «RESP»", () => {
  it("`C3C5`, `C3-C5` y `C3/C5` sueltos son RESP C3-C5; con RESP o una C sola, nada cambia", () => {
    expect(normalizarRespiracionSuelta("100X-100C3C5")).toBe("100X-100 RESP C3-C5")
    expect(normalizarRespiracionSuelta("100 C3/C5")).toBe("100 RESP C3-C5")
    expect(normalizarRespiracionSuelta("200 RESP C3/C5")).toBe("200 RESP C3/C5")
    expect(normalizarRespiracionSuelta("600 PA res c3-c5")).toBe("600 PA res c3-c5")
    expect(normalizarRespiracionSuelta("4x50 C6 PAT")).toBe("4x50 C6 PAT")
  })
  it("`3x200/20\". 100X-100C3C5` = cada 200, 100 a estilos y 100 respirando cada 3 y cada 5", () => {
    const r = parseWorkoutDescription(`3x200/20". 100X-100C3C5`, "natacion")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0]!.children).toEqual([
      { type: "interval", distance_m: 100, stroke: "estilos" },
      { type: "interval", distance_m: 100, note: "RESP C3-C5" },
      { type: "rest", duration_s: 20 },
    ])
  })
  it("la marca con número de un trozo queda en SU nota (antes se perdía)", () => {
    const r = parseWorkoutDescription(`3x200/20" 100X-100 RESP C3-C5`, "natacion")
    expect(r.structure!.steps[0]!.children![1]).toEqual({ type: "interval", distance_m: 100, note: "RESP C3-C5" })
  })
})

describe("la barra entre los trozos de una repetición", () => {
  it("`6x100/15\" 50PROG 1-3 / 50Z1` = cada 100, 50 progresivo 1-3 y 50 Z1", () => {
    const r = parseWorkoutDescription(`6x100/15" 50PROG 1-3 / 50Z1`, "natacion")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps).toEqual([
      {
        type: "repeat",
        reps: 6,
        children: [
          { type: "interval", distance_m: 50, target: { modifier: "PROG 1-3" } },
          { type: "interval", distance_m: 50, target: { zone: "Z1" } },
          { type: "rest", duration_s: 15 },
        ],
      },
    ])
  })
  it("lo que ya se leía bien no cambia: la segunda lectura solo corre si la primera no sale entera", () => {
    const r = parseWorkoutDescription(`6x100/15" 50 Z1 / 50Z1`, "natacion")
    expect(r.status).toBe("parsed")
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 6 })
  })
})
