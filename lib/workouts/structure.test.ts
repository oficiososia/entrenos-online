import { describe, it, expect } from "vitest"
import {
  workoutStructureSchema,
  isValidStructure,
  emptyStructure,
  STRUCTURE_STATUSES,
  STEP_TYPES,
  type WorkoutStructure,
} from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Ejemplos del plan (construidos a mano como objetos)                        */
/* -------------------------------------------------------------------------- */

// Ejemplo simple: "4×1000 r=1' Z4"
// -> repeat x4 de { interval 1000m Z4 ; rest 60s entre repeticiones }
const SIMPLE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 4,
      children: [
        { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
        { type: "rest", duration_s: 60 },
      ],
    },
  ],
}

// Ejemplo anidado: "3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1"
// -> repeat x3 de:
//      repeat x2 { interval 100m Z6, send_off 105s }
//      repeat x4 { interval 50m Z6, send_off 60s }
//      rest 200m Z1 (R= entre series)
const NESTED: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 3,
      children: [
        {
          type: "repeat",
          reps: 2,
          children: [
            {
              type: "interval",
              distance_m: 100,
              target: { zone: "Z6" },
              send_off_s: 105,
            },
          ],
        },
        {
          type: "repeat",
          reps: 4,
          children: [
            {
              type: "interval",
              distance_m: 50,
              target: { zone: "Z6" },
              send_off_s: 60,
            },
          ],
        },
        { type: "rest", distance_m: 200, target: { zone: "Z1" } },
      ],
    },
  ],
}

describe("workoutStructureSchema — ejemplos válidos del plan", () => {
  it("acepta el ejemplo simple 4×1000 r=1' Z4", () => {
    expect(workoutStructureSchema.safeParse(SIMPLE).success).toBe(true)
    expect(isValidStructure(SIMPLE)).toBe(true)
  })

  it("acepta el ejemplo anidado 3x(2x100Z6 C/1'45 + 4x50z6 C/1')R=200Z1", () => {
    expect(workoutStructureSchema.safeParse(NESTED).success).toBe(true)
    expect(isValidStructure(NESTED)).toBe(true)
  })

  it("acepta una rampa con ramp_from/ramp_to", () => {
    const ramp: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          duration_s: 600,
          ramp_from: { zone: "Z1" },
          ramp_to: { zone: "Z4" },
        },
      ],
    }
    expect(isValidStructure(ramp)).toBe(true)
  })

  it("acepta target con pct y modifier (ciclismo texto libre)", () => {
    const bike: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "interval",
          duration_s: 300,
          target: {
            zone: "Z5",
            pct_low: 0.95,
            pct_high: 1.05,
            modifier: "cuesta 5-7%",
          },
        },
      ],
    }
    expect(isValidStructure(bike)).toBe(true)
  })

  it("acepta la estructura vacía", () => {
    expect(isValidStructure(emptyStructure())).toBe(true)
  })
})

describe("workoutStructureSchema — estructuras inválidas", () => {
  it("rechaza repeat sin children", () => {
    const bad = {
      version: 1,
      steps: [{ type: "repeat", reps: 4 }],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza repeat con children vacío", () => {
    const bad = {
      version: 1,
      steps: [{ type: "repeat", reps: 4, children: [] }],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza repeat sin reps", () => {
    const bad = {
      version: 1,
      steps: [
        {
          type: "repeat",
          children: [{ type: "interval", distance_m: 100 }],
        },
      ],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza interval con distance_m Y duration_s a la vez", () => {
    const bad = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 1000, duration_s: 300 },
      ],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza interval sin distance_m ni duration_s", () => {
    const bad = {
      version: 1,
      steps: [{ type: "interval", target: { zone: "Z4" } }],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza ramp sin ramp_from/ramp_to", () => {
    const bad = {
      version: 1,
      steps: [{ type: "ramp", duration_s: 600 }],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza version distinta de 1", () => {
    const bad = { version: 2, steps: [] }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza type desconocido", () => {
    const bad = {
      version: 1,
      steps: [{ type: "tempo", duration_s: 300 }],
    }
    expect(isValidStructure(bad)).toBe(false)
  })

  it("rechaza valores no-objeto", () => {
    expect(isValidStructure(null)).toBe(false)
    expect(isValidStructure(undefined)).toBe(false)
    expect(isValidStructure("4x1000")).toBe(false)
    expect(isValidStructure(42)).toBe(false)
  })
})

describe("constantes exportadas", () => {
  it("STRUCTURE_STATUSES tiene los 4 estados aprobados", () => {
    expect(STRUCTURE_STATUSES).toEqual([
      "parsed",
      "partial",
      "manual",
      "unparsed",
    ])
  })

  it("STEP_TYPES tiene los 4 tipos de paso", () => {
    expect(STEP_TYPES).toEqual(["repeat", "interval", "rest", "ramp"])
  })

  it("emptyStructure devuelve { version: 1, steps: [] }", () => {
    expect(emptyStructure()).toEqual({ version: 1, steps: [] })
  })
})
