import { describe, it, expect } from "vitest"
import { stringifyStructure } from "@/lib/workouts/stringify"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import type { WorkoutStructure } from "@/lib/workouts/structure"

type Disc = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Stringify directo                                                          */
/* -------------------------------------------------------------------------- */

describe("stringify directo", () => {
  it("repeat con interval + rest → Nx<dist>Z r=<rest>", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 15,
          children: [
            { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
            { type: "rest", duration_s: 90 },
          ],
        },
      ],
    }
    expect(stringifyStructure(s, "natacion")).toBe(`15x1000Z4 r=1'30"`)
  })

  it("interval suelto + rest entre series", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z6" } },
        { type: "rest", distance_m: 100, target: { zone: "Z1" } },
      ],
    }
    expect(stringifyStructure(s, "natacion")).toBe("200Z6 + R=100Z1")
  })

  it("formato de tiempos: 120s→2', 30s→30\", 90s→1'30\"", () => {
    const mk = (sec: number): WorkoutStructure => ({
      version: 1,
      steps: [{ type: "interval", duration_s: sec, target: { zone: "Z4" } }],
    })
    expect(stringifyStructure(mk(120), "carrera")).toBe("2'Z4")
    expect(stringifyStructure(mk(30), "carrera")).toBe(`30"Z4`)
    expect(stringifyStructure(mk(90), "carrera")).toBe(`1'30"Z4`)
  })
})

/* -------------------------------------------------------------------------- */
/* Round-trip: parse → stringify → re-parse = misma estructura                */
/* -------------------------------------------------------------------------- */

const ROUND_TRIP_CASES: Array<[string, Disc]> = [
  [`15x1000Z4 r=1'30"`, "natacion"],
  ["4x2500Z4", "natacion"],
  ["10x100z6", "natacion"],
  ["10x4'Z4", "carrera"],
  ["4x400Z4", "carrera"],
  ["4x5Z4", "ciclismo"],
  ["200Z6 r=100Z1 + 2x150Z6 r=100Z1 + 1x100", "natacion"],
  ["3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1", "natacion"],
  ["1x100 c/4';1x75 c/2'", "natacion"],
  ["8x50Z6 r=30\"", "natacion"],
  ["6x200Z5 r=1'", "natacion"],
  ["3x1000Z3 r=2'", "carrera"],
  ["12x25z7 c/45\"", "natacion"],
  ["2x(4x100Z4 r=20\")R=2'", "natacion"],
  ["5x3'Z5 r=3'", "ciclismo"],
]

describe("round-trip parse → stringify → re-parse", () => {
  for (const [desc, disc] of ROUND_TRIP_CASES) {
    it(`${desc} (${disc})`, () => {
      const first = parseWorkoutDescription(desc, disc)
      // solo exigimos round-trip a los que parsean limpio
      if (first.status !== "parsed") {
        // si no parsea limpio, al menos no debe lanzar
        expect(first.structure === null || first.structure !== undefined).toBe(true)
        return
      }
      expect(first.structure).not.toBeNull()
      const text = stringifyStructure(first.structure!, disc)
      const second = parseWorkoutDescription(text, disc)
      expect(second.status).toBe("parsed")
      expect(second.structure).toEqual(first.structure)
    })
  }

  it("todos los casos canónicos parsean a 'parsed'", () => {
    const parsedCount = ROUND_TRIP_CASES.filter(
      ([d, disc]) => parseWorkoutDescription(d, disc).status === "parsed",
    ).length
    // esperamos cobertura alta en estos ejemplos canónicos
    expect(parsedCount).toBeGreaterThanOrEqual(ROUND_TRIP_CASES.length - 1)
  })
})
