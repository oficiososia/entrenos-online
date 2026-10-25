import { describe, expect, it } from "vitest"

import { bloquesDeEstructura, entrenoPorBloques, type FilaSerie } from "@/lib/workouts/entreno-por-bloques"
import { materialDeSesion } from "@/lib/workouts/material-de-sesion"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import type { WorkoutStructure } from "@/lib/workouts/structure"

/** Los textos son REALES: huecos de natación del grupo Adarraga (25-oct), sin la cabecera «Natación». */
const NADO_1 = `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`
const NADO_3 = `4x150/10" pa AL Z1 2x 8x75/10" 25Z1-25PN ESP-25Z1 8x25/10" PROG 1-4 -------- 2x 8x25/30" SUB OND 200z1 respc3/c5`

const linea = (texto: string) =>
  entrenoPorBloques(texto, "natacion")!.material.map((x) => [x.etiqueta, x.metros])

describe("materialDeSesion — la unión del material de todo el entreno, con sus metros", () => {
  it("«… 8x100/10\" AL N1BZO … 8x100/10\" br pa tubo …»: aletas 800 m; pull, palas y tubo 800 m", () => {
    expect(linea(NADO_1)).toEqual([
      ["Pull", 800],
      ["Palas", 800],
      ["Tubo", 800],
      ["Aletas", 800],
    ])
  })

  it("«4x150/10\" pa AL Z1 …»: palas y aletas 600 m; lo demás no lleva material", () => {
    expect(linea(NADO_3)).toEqual([
      ["Palas", 600],
      ["Aletas", 600],
    ])
  })

  it("«2x200/20\" pa tubo»: palas y tubo 400 m", () => {
    expect(linea(`2x200/20" pa tubo Z2 200Z1`)).toEqual([
      ["Palas", 400],
      ["Tubo", 400],
    ])
  })

  it("el mismo material en varias series SUMA, y cuenta las repeticiones anidadas", () => {
    expect(linea(`400/20" TUBO pa 2x 4x100/10" pa Z2 200Z1`)).toEqual([
      ["Palas", 1200],
      ["Tubo", 400],
    ])
  })

  it("sin material, vacía; fuera del agua el lector no saca material", () => {
    expect(linea(`8x100/10" Z2 200Z1`)).toEqual([])
    expect(entrenoPorBloques("10' Z1 3x(5' Z4 2' Z1) 10' Z1", "ciclismo")!.material).toEqual([])
  })

  it("sin leer entero, nombra el material pero NO cuenta metros a medias", () => {
    const e = entrenoPorBloques(`400 suave 8x50 con lo que salga y luego lo que te pida el cuerpo 4x100/10" pa Z2`, "natacion")!
    expect(e.entero).toBe(false)
    expect(e.material.every((x) => x.metros == null)).toBe(true)
    expect(e.material.map((x) => x.etiqueta)).toContain("Palas")
  })

  it("una estructura guardada antes del 25-oct (`BR` solo como modo) también dice su pull", () => {
    // Así quedó guardado «7x300/15" Z2 BR PA» en el catálogo: brazada + palas, sin pull_buoy.
    const vieja: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat" as const,
          reps: 7,
          children: [
            { type: "interval" as const, distance_m: 300, target: { zone: "Z2" as const }, mode: "brazada" as const, equipment: ["palas" as const] },
            { type: "rest" as const, duration_s: 15 },
          ],
        },
      ],
    }
    const e = bloquesDeEstructura(vieja, "natacion")!
    expect(e.material.map((x) => [x.etiqueta, x.metros])).toEqual([
      ["Pull", 2100],
      ["Palas", 2100],
    ])
    expect((e.secciones[0]!.filas[0] as FilaSerie).etiquetas).toEqual(["pull", "palas"])
  })

  it("los descansos no suman", () => {
    const r = parseWorkoutDescription(`4x100/20" pa Z2`, "natacion")
    expect(materialDeSesion(r.structure!.steps)).toEqual([{ material: "palas", etiqueta: "Palas", metros: 400, segundos: null }])
  })
})
