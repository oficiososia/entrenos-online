/**
 * El plan del grupo del 29-oct-2026 (6 asignaciones, 3100 m), escrito por el
 * entrenador, que la maqueta del atleta pintaba mal: «2x» suelta como texto y
 * `6x50/10" 1Z1-1PROGZ3` sin leer.
 *
 * La causa estaba en el contraste pegado (`SWIM_CONTRASTE_CONTENIDO_RE`): la
 * mitad `PROGZ3` es sigla con su zona PEGADA, y `PROG` no estaba entre las
 * siglas del contraste. Con esa línea sin leer, la sección entera caía a
 * `partial` y la maqueta la releía línea a línea, deshaciendo el grupo que el
 * lector sí anidaba (`2x` + salto de línea = `2x ` con espacio).
 */
import { describe, expect, it } from "vitest"

import { parseWorkoutDescription } from "@/lib/workouts/parser"
import { summarizeWorkload } from "@/lib/workouts/progression"

const nado = (t: string) => parseWorkoutDescription(t, "natacion")
const metros = (t: string) => summarizeWorkload(nado(t).structure!).total_distance_m

describe("`1Z1-1PROGZ3`: una de Z1 y una progresiva a Z3, alternando", () => {
  it("6×50 /10″ = 3 × (50 Z1 · 50 prog Z3), 300 m", () => {
    const r = nado(`6x50/10" 1Z1-1PROGZ3`)
    expect(r.status).toBe("parsed")
    expect(metros(`6x50/10" 1Z1-1PROGZ3`)).toBe(300)
    const [rep] = r.structure!.steps
    expect(rep).toMatchObject({ type: "repeat", reps: 3 })
    const trabajo = rep!.children!.filter((s) => s.type !== "rest")
    expect(trabajo.map((s) => [s.distance_m, s.target?.zone, s.target?.modifier ?? null])).toEqual([
      [50, "Z1", null],
      [50, "Z3", "PROG"],
    ])
  })

  it("se lee igual que la forma con guion que ya se leía (`1- Z1 1- PROG Z3`)", () => {
    const a = nado(`6x50/10" 1Z1-1PROGZ3`).structure
    expect(a).toEqual(nado(`6x50/10" 1- Z1 1- PROG Z3`).structure)
  })

  it("`1Z1-1PROG` sin zona de llegada: la segunda, «prog» sin zona", () => {
    const r = nado(`6x50/10" 1Z1-1PROG`)
    expect(r.status).toBe("parsed")
    const trabajo = r.structure!.steps[0]!.children!.filter((s) => s.type !== "rest")
    expect(trabajo.map((s) => [s.target?.zone ?? null, s.target?.modifier ?? null])).toEqual([
      ["Z1", null],
      [null, "PROG"],
    ])
  })

  it("lo que ya se leía no cambia: `1Z1-1Z3` y `3Z1-1EST`", () => {
    expect(nado(`6x50/10" 1Z1-1Z3`).status).toBe("parsed")
    expect(metros(`6x100/10" 3Z1-1EST`)).toBe(600)
  })
})

describe("`2x` en su propia línea repite hasta la raya", () => {
  it("2 × (4x25 + 2x100 + 200 + 6x50) dentro del primer bloque", () => {
    const t = `2x200/20" pa tubo\n2x\n4x25/20" AL OND SUB\n2x100/10" VML\n200/20" resp c3/c5\n6x50/10" 1Z1-1PROGZ3`
    const r = nado(t)
    expect(r.status).toBe("parsed")
    expect(metros(t)).toBe(2000)
    const grupo = r.structure!.steps[1]!
    expect(grupo).toMatchObject({ type: "repeat", reps: 2 })
  })
})

describe("la forma con espacios sigue como estaba (su histórico de TrainingPeaks)", () => {
  it("`12x50/10\". 1 Z1 - 1 PROG Z2 600 AL VLM`: no se traga el 600 de detrás", () => {
    const r = nado(`12x50/10". 1 Z1 - 1 PROG Z2 600 AL VLM`)
    expect(r.executionNotes ?? "").toContain("1 Z1 - 1 PROG Z2")
    expect(metros(`12x50/10". 1 Z1 - 1 PROG Z2 600 AL VLM`)).toBe(1200)
  })
})
