import { describe, expect, it } from "vitest"

import type { WorkoutStructure } from "@/lib/workouts/structure"
import {
  structureToTrainingPeaksLaps,
  workoutToTrainingPeaks,
} from "@/lib/workouts/trainingpeaks-format"

describe("structureToTrainingPeaksLaps — natación", () => {
  it("formatea 8x100 crol palas Z3 + descanso con estilo y material inline", () => {
    const structure: WorkoutStructure = {
      version: 1,
      pool_length_m: 25,
      steps: [
        {
          type: "repeat",
          reps: 8,
          children: [
            {
              type: "interval",
              distance_m: 100,
              stroke: "crol",
              equipment: ["palas"],
              target: { zone: "Z3" },
              send_off_s: 100,
            },
            { type: "rest", duration_s: 20 },
          ],
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "natacion")

    // El material y el estilo deben verse inline (TP no los modela).
    expect(out).toContain("8x")
    expect(out).toContain("100m")
    expect(out).toContain("crol")
    expect(out).toContain("palas")
    expect(out).toContain("@ Z3")
    expect(out).toContain("c/1'40\"")
    expect(out).toContain("descanso 20\"")
    // Prefijo de piscina como contexto.
    expect(out).toContain("Piscina 25m")
  })

  it("muestra modo y combinación de material (pull-buoy + palas)", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "interval",
          distance_m: 400,
          stroke: "crol",
          mode: "brazada",
          equipment: ["pull_buoy", "palas"],
          target: { zone: "Z2" },
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "natacion")
    expect(out).toContain("400m")
    expect(out).toContain("crol")
    expect(out).toContain("brazada")
    expect(out).toContain("pull-buoy+palas")
    expect(out).toContain("@ Z2")
  })
})

describe("structureToTrainingPeaksLaps — carrera / ciclismo por zona", () => {
  it("formatea un set de carrera por tiempo y zona", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "repeat",
          reps: 4,
          children: [
            {
              type: "interval",
              duration_s: 300,
              target: { zone: "Z4" },
            },
            { type: "rest", duration_s: 90, target: { zone: "Z1" } },
          ],
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "carrera")
    expect(out).toContain("4x")
    expect(out).toContain("5'")
    expect(out).toContain("@ Z4")
    expect(out).toContain("descanso 1'30\"")
    // No debe inyectar descriptores de natación en carrera.
    expect(out).not.toContain("crol")
    expect(out).not.toContain("nado")
  })

  it("formatea una rampa de ciclismo", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        {
          type: "ramp",
          ramp_from: { zone: "Z2" },
          ramp_to: { zone: "Z5" },
        },
      ],
    }

    const out = structureToTrainingPeaksLaps(structure, "ciclismo")
    expect(out).toContain("progresivo Z2 → Z5")
  })
})

describe("structureToTrainingPeaksLaps — estructura nula / inválida", () => {
  it("devuelve cadena vacía con structure null", () => {
    expect(structureToTrainingPeaksLaps(null, "natacion")).toBe("")
  })

  it("devuelve cadena vacía con structure sin pasos", () => {
    const empty: WorkoutStructure = { version: 1, steps: [] }
    expect(structureToTrainingPeaksLaps(empty, "carrera")).toBe("")
  })

  it("devuelve cadena vacía con un jsonb de forma desconocida", () => {
    expect(structureToTrainingPeaksLaps({ blocks: [] }, "ciclismo")).toBe("")
  })
})

describe("workoutToTrainingPeaks — dual", () => {
  it("devuelve laps + descripción saneada", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z2" } },
      ],
    }

    const { laps, description } = workoutToTrainingPeaks(
      structure,
      "  Técnica de crol: brazada larga, rolido.  ",
      "natacion",
    )
    expect(laps).toContain("200m")
    expect(laps).toContain("@ Z2")
    expect(description).toBe("Técnica de crol: brazada larga, rolido.")
  })

  it("cae a cadenas vacías con structure y description nulos", () => {
    const { laps, description } = workoutToTrainingPeaks(null, null, "carrera")
    expect(laps).toBe("")
    expect(description).toBe("")
  })
})
