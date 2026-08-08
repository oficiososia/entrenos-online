import { describe, expect, it } from "vitest"

import { sessionZoneSplit } from "@/lib/workouts/session-zone-split"
import type { WorkoutStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Multi-zona por DISTANCIA (natación)                                        */
/* -------------------------------------------------------------------------- */

describe("sessionZoneSplit — multi-zona por distancia", () => {
  it("un 400 roto en tres zonas (100Z6-200Z4-100Z5) reparte por metros", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 100, target: { zone: "Z6" } },
        { type: "interval", distance_m: 200, target: { zone: "Z4" } },
        { type: "interval", distance_m: 100, target: { zone: "Z5" } },
      ],
    }
    const split = sessionZoneSplit(s)
    expect(split.unit).toBe("distance_m")
    expect(split.total).toBe(400)
    expect(split.byZone.get("Z6")).toBe(100)
    expect(split.byZone.get("Z4")).toBe(200)
    expect(split.byZone.get("Z5")).toBe(100)
    expect(split.unknown).toBe(0)
  })

  it("un 30x50 Z3-Z4 (alterna por rep dentro de un repeat)", () => {
    // 30 x (50 Z3 ; 50 Z4) — realmente 15 de cada, expandido por reps.
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 15,
          children: [
            { type: "interval", distance_m: 50, target: { zone: "Z3" } },
            { type: "interval", distance_m: 50, target: { zone: "Z4" } },
          ],
        },
      ],
    }
    const split = sessionZoneSplit(s)
    expect(split.byZone.get("Z3")).toBe(750) // 15 * 50
    expect(split.byZone.get("Z4")).toBe(750)
    expect(split.total).toBe(1500)
  })
})

/* -------------------------------------------------------------------------- */
/* Multi-zona por DURACIÓN (bici/carrera)                                     */
/* -------------------------------------------------------------------------- */

describe("sessionZoneSplit — multi-zona por duración", () => {
  it("un main Z3-Z5 (dos bloques secuenciales) reparte por segundos", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", duration_s: 600, target: { zone: "Z3" } },
        { type: "interval", duration_s: 400, target: { zone: "Z5" } },
      ],
    }
    const split = sessionZoneSplit(s)
    expect(split.unit).toBe("duration_s")
    expect(split.byZone.get("Z3")).toBe(600)
    expect(split.byZone.get("Z5")).toBe(400)
    expect(split.total).toBe(1000)
  })
})

/* -------------------------------------------------------------------------- */
/* RAMPAS — antes valían 0                                                     */
/* -------------------------------------------------------------------------- */

describe("sessionZoneSplit — rampas", () => {
  it("una rampa Z2→Z4 reparte la dosis mitad a cada extremo (antes 0)", () => {
    const s: WorkoutStructure = {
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
    const split = sessionZoneSplit(s)
    expect(split.total).toBe(600)
    expect(split.byZone.get("Z2")).toBe(300)
    expect(split.byZone.get("Z4")).toBe(300)
    expect(split.unknown).toBe(0)
  })

  it("la pirámide 8x50 prog Z3→Z7 (rampa por distancia en repeat)", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 8,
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
    const split = sessionZoneSplit(s)
    expect(split.total).toBe(400) // 8 * 50
    expect(split.byZone.get("Z3")).toBe(200)
    expect(split.byZone.get("Z7")).toBe(200)
  })

  it("rampa con los dos extremos en la misma zona: toda la dosis a esa zona", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          duration_s: 300,
          ramp_from: { zone: "Z3" },
          ramp_to: { zone: "Z3" },
        },
      ],
    }
    const split = sessionZoneSplit(s)
    expect(split.byZone.get("Z3")).toBe(300)
    expect(split.byZone.size).toBe(1)
  })
})

/* -------------------------------------------------------------------------- */
/* Casos borde                                                                 */
/* -------------------------------------------------------------------------- */

describe("sessionZoneSplit — bordes", () => {
  it("mono-zona: una sola zona con toda la dosis", () => {
    const s: WorkoutStructure = {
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
    const split = sessionZoneSplit(s)
    expect(split.unit).toBe("distance_m") // domina la distancia
    expect(split.byZone.size).toBe(1)
    expect(split.byZone.get("Z4")).toBe(4000)
    // El rest no lleva zona ni distancia (es por tiempo) → no cuenta en unidad distancia.
    expect(split.unknown).toBe(0)
  })

  it("pasos sin zona declarada caen en unknown", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200 }, // sin target
        { type: "interval", distance_m: 100, target: { zone: "Z4" } },
      ],
    }
    const split = sessionZoneSplit(s)
    expect(split.byZone.get("Z4")).toBe(100)
    expect(split.unknown).toBe(200)
    expect(split.total).toBe(300)
  })

  it("estructura vacía: total 0", () => {
    const split = sessionZoneSplit({ version: 1, steps: [] })
    expect(split.total).toBe(0)
    expect(split.byZone.size).toBe(0)
  })
})
