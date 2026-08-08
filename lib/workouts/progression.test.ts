import { describe, it, expect } from "vitest"
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure"
import {
  addReps,
  scaleDuration,
  scaleDistance,
  shiftZone,
  reduceRest,
  summarizeWorkload,
} from "@/lib/workouts/progression"

/* -------------------------------------------------------------------------- */
/* Estructuras de prueba (construidas a mano, sin parser E2)                   */
/* -------------------------------------------------------------------------- */

// "4×1000 r=1' Z4" -> repeat x4 { interval 1000m Z4 ; rest 60s }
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

// Bloque por tiempo: repeat x5 { interval 180s Z3 ; rest 90s }
const TIME_BASED: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 5,
      children: [
        { type: "interval", duration_s: 180, target: { zone: "Z3" } },
        { type: "rest", duration_s: 90 },
      ],
    },
  ],
}

// Anidado: 3×(2×100 Z5 ; r=20s) con rest exterior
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
            { type: "interval", distance_m: 100, target: { zone: "Z5" } },
            { type: "rest", duration_s: 20 },
          ],
        },
        { type: "rest", duration_s: 60 },
      ],
    },
  ],
}

/* -------------------------------------------------------------------------- */
/* addReps                                                                    */
/* -------------------------------------------------------------------------- */

describe("addReps", () => {
  it("4×1000 +1 → 5×1000 (verificado con summarizeWorkload)", () => {
    const before = summarizeWorkload(SIMPLE)
    expect(before.total_distance_m).toBe(4000)
    expect(before.total_reps).toBe(4)

    const next = addReps(SIMPLE, 1)
    expect(next.steps[0].reps).toBe(5)

    const after = summarizeWorkload(next)
    expect(after.total_distance_m).toBe(5000)
    expect(after.total_reps).toBe(5)
  })

  it("clamp: reps no baja de 1", () => {
    const next = addReps(SIMPLE, -10)
    expect(next.steps[0].reps).toBe(1)
  })

  it('"outermost" no toca los repeats anidados', () => {
    const next = addReps(NESTED, 1, "outermost")
    expect(next.steps[0].reps).toBe(4) // 3 -> 4
    // el repeat interno sigue en 2
    const inner = next.steps[0].children![0]
    expect(inner.reps).toBe(2)
  })

  it('"all" toca todos los repeats del árbol', () => {
    const next = addReps(NESTED, 1, "all")
    expect(next.steps[0].reps).toBe(4) // 3 -> 4
    const inner = next.steps[0].children![0]
    expect(inner.reps).toBe(3) // 2 -> 3
  })
})

/* -------------------------------------------------------------------------- */
/* shiftZone                                                                  */
/* -------------------------------------------------------------------------- */

describe("shiftZone", () => {
  it("Z4 +1 → Z5", () => {
    const next = shiftZone(SIMPLE, 1)
    const interval = next.steps[0].children![0]
    expect(interval.target?.zone).toBe("Z5")
  })

  it("clamp superior: Z8 +1 → Z8", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 200, target: { zone: "Z8" } }],
    }
    expect(shiftZone(s, 1).steps[0].target?.zone).toBe("Z8")
  })

  it("clamp inferior: Z1 -1 → Z1", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 200, target: { zone: "Z1" } }],
    }
    expect(shiftZone(s, -1).steps[0].target?.zone).toBe("Z1")
  })

  it("target sin zona reconocible se deja igual", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { modifier: "al 100%" } },
      ],
    }
    const next = shiftZone(s, 2)
    expect(next.steps[0].target?.zone).toBeUndefined()
    expect(next.steps[0].target?.modifier).toBe("al 100%")
  })

  it("afecta a ramp_from y ramp_to", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          ramp_from: { zone: "Z2" },
          ramp_to: { zone: "Z5" },
        },
      ],
    }
    const next = shiftZone(s, 1)
    expect(next.steps[0].ramp_from?.zone).toBe("Z3")
    expect(next.steps[0].ramp_to?.zone).toBe("Z6")
  })
})

/* -------------------------------------------------------------------------- */
/* scaleDistance                                                              */
/* -------------------------------------------------------------------------- */

describe("scaleDistance", () => {
  it("4×1000 ×1.1 redondeado a 100 → 4×1100", () => {
    const next = scaleDistance(SIMPLE, 1.1, 100)
    const interval = next.steps[0].children![0]
    expect(interval.distance_m).toBe(1100)
    expect(summarizeWorkload(next).total_distance_m).toBe(4400)
  })

  it("redondea a múltiplos de 25 (natación) por defecto", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 100, target: { zone: "Z2" } }],
    }
    // 100 * 1.18 = 118 -> redondeo a 25 -> 125
    expect(scaleDistance(s, 1.18).steps[0].distance_m).toBe(125)
  })

  it("clamp: nunca baja de roundTo", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 50, target: { zone: "Z2" } }],
    }
    // 50 * 0.1 = 5 -> redondeo a 25 -> 0 -> clamp a 25
    expect(scaleDistance(s, 0.1, 25).steps[0].distance_m).toBe(25)
  })

  it("roundTo inválido lanza error", () => {
    expect(() => scaleDistance(SIMPLE, 1.1, 0)).toThrow()
  })
})

/* -------------------------------------------------------------------------- */
/* scaleDuration                                                              */
/* -------------------------------------------------------------------------- */

describe("scaleDuration", () => {
  it("escala duraciones y send_off por factor y redondea a segundos", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "interval",
          duration_s: 180,
          send_off_s: 200,
          target: { zone: "Z3" },
        },
        { type: "rest", duration_s: 45 },
      ],
    }
    const next = scaleDuration(s, 1.1)
    expect(next.steps[0].duration_s).toBe(198) // 180 * 1.1
    expect(next.steps[0].send_off_s).toBe(220) // 200 * 1.1
    expect(next.steps[1].duration_s).toBe(50) // 45 * 1.1 = 49.5 -> 50
  })

  it("clamp: duración resultante >= 1", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "rest", duration_s: 10 }],
    }
    expect(scaleDuration(s, 0.01).steps[0].duration_s).toBe(1)
  })
})

/* -------------------------------------------------------------------------- */
/* reduceRest                                                                 */
/* -------------------------------------------------------------------------- */

describe("reduceRest", () => {
  it("reduce por factor, respeta el mínimo", () => {
    const next = reduceRest(SIMPLE, { factor: 0.5, min_s: 20 })
    const rest = next.steps[0].children![1]
    expect(rest.duration_s).toBe(30) // 60 * 0.5
  })

  it("aplica mínimo cuando el factor lo dejaría por debajo", () => {
    const next = reduceRest(SIMPLE, { factor: 0.1, min_s: 15 })
    const rest = next.steps[0].children![1]
    expect(rest.duration_s).toBe(15) // 60 * 0.1 = 6 -> min 15
  })

  it("resta segundos fijos tras el factor", () => {
    const next = reduceRest(TIME_BASED, { minus_s: 30, min_s: 10 })
    const rest = next.steps[0].children![1]
    expect(rest.duration_s).toBe(60) // 90 - 30
    // el interval NO se toca
    expect(next.steps[0].children![0].duration_s).toBe(180)
  })

  it("no toca rests basados en distancia", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [{ type: "rest", distance_m: 100 }],
    }
    const next = reduceRest(s, { factor: 0.5 })
    expect(next.steps[0].distance_m).toBe(100)
  })
})

/* -------------------------------------------------------------------------- */
/* summarizeWorkload                                                          */
/* -------------------------------------------------------------------------- */

describe("summarizeWorkload", () => {
  it("expande repeats anidados (3×(2×100) = 600m)", () => {
    const sum = summarizeWorkload(NESTED)
    expect(sum.total_distance_m).toBe(600) // 3 * 2 * 100
    expect(sum.total_reps).toBe(6) // 3 * 2 intervals
    // duración: rest interno (3*2*20=120) + rest externo (3*60=180) = 300
    expect(sum.total_duration_s).toBe(300)
  })

  it("cuenta distancia y tiempo mezclados", () => {
    const sum = summarizeWorkload(SIMPLE)
    expect(sum.total_distance_m).toBe(4000) // 4 * 1000
    expect(sum.total_duration_s).toBe(240) // 4 * 60 rest
    expect(sum.total_reps).toBe(4)
  })

  it("una RAMPA aporta su dosis al volumen (antes valía 0)", () => {
    // "10' rampa Z2→Z4" — una rampa por duración con su magnitud propia.
    const rampByTime: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          duration_s: 600,
          ramp_from: { zone: "Z2" },
          ramp_to: { zone: "Z4" },
        },
      ],
    }
    const sum = summarizeWorkload(rampByTime)
    expect(sum.total_duration_s).toBe(600) // antes: 0
    expect(sum.total_distance_m).toBe(0)
    expect(sum.total_reps).toBe(0) // la rampa no es una "rep" de trabajo
  })

  it("una RAMPA por distancia dentro de un repeat expande por reps", () => {
    // "4x(50m rampa Z3→Z7)" — la pirámide clásica del coach.
    const rampByDist: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            {
              type: "ramp",
              distance_m: 50,
              ramp_from: { zone: "Z3" },
              ramp_to: { zone: "Z7" },
            },
          ],
        },
      ],
    }
    const sum = summarizeWorkload(rampByDist)
    expect(sum.total_distance_m).toBe(200) // 4 * 50 — antes: 0
    expect(sum.total_reps).toBe(0)
  })
})

/* -------------------------------------------------------------------------- */
/* Inmutabilidad: el input original NUNCA cambia                              */
/* -------------------------------------------------------------------------- */

describe("inmutabilidad", () => {
  it("ninguna operación muta el input", () => {
    const snapshot = JSON.stringify(NESTED)

    addReps(NESTED, 5, "all")
    scaleDuration(NESTED, 2)
    scaleDistance(NESTED, 1.5, 50)
    shiftZone(NESTED, 3)
    reduceRest(NESTED, { factor: 0.5, minus_s: 5, min_s: 1 })
    summarizeWorkload(NESTED)

    expect(JSON.stringify(NESTED)).toBe(snapshot)
  })

  it("la salida sigue siendo una estructura válida", () => {
    expect(isValidStructure(addReps(SIMPLE, 2))).toBe(true)
    expect(isValidStructure(scaleDistance(SIMPLE, 1.2, 100))).toBe(true)
    expect(isValidStructure(shiftZone(NESTED, 1))).toBe(true)
  })
})
