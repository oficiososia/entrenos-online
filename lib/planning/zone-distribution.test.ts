import { describe, it, expect } from "vitest"
import type { WorkoutStructure } from "@/lib/workouts/structure"
import {
  zoneDistributionFromStructure,
  zoneTimePercents,
  mergeZoneDistributions,
  ecoLoad,
} from "@/lib/planning/zone-distribution"

const continuousZ2: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z2" }, duration_s: 3600 }],
}

const vo2: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 4,
      children: [
        { type: "interval", target: { zone: "Z6" }, duration_s: 240 },
        { type: "rest", target: { zone: "Z1" }, duration_s: 240 },
      ],
    },
  ],
}

const swimZ2: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z2" }, distance_m: 2000 }],
}

describe("zoneDistributionFromStructure", () => {
  it("continuo asigna todo el tiempo a su zona", () => {
    const d = zoneDistributionFromStructure(continuousZ2)
    expect(d.bySeconds.Z2).toBe(3600)
    expect(d.totalSeconds).toBe(3600)
    expect(zoneTimePercents(d).Z2).toBe(100)
  })

  it("expande repeats y reparte por zona (intervalos + descansos)", () => {
    const d = zoneDistributionFromStructure(vo2)
    expect(d.bySeconds.Z6).toBe(960) // 4 x 240
    expect(d.bySeconds.Z1).toBe(960)
    expect(d.totalSeconds).toBe(1920)
    const pct = zoneTimePercents(d)
    expect(pct.Z6).toBeCloseTo(50)
    expect(pct.Z1).toBeCloseTo(50)
  })

  it("natación: reparte por metros y normaliza por metros", () => {
    const d = zoneDistributionFromStructure(swimZ2)
    expect(d.byMeters.Z2).toBe(2000)
    expect(d.totalMeters).toBe(2000)
    expect(zoneTimePercents(d).Z2).toBe(100)
  })

  it("pasos sin zona caen al fallbackZone", () => {
    const noZone: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", duration_s: 600 }],
    }
    const d = zoneDistributionFromStructure(noZone, "Z2")
    expect(d.bySeconds.Z2).toBe(600)
  })

  it("estructura vacía/nula → distribución vacía", () => {
    expect(zoneDistributionFromStructure(null).totalSeconds).toBe(0)
  })
})

describe("mergeZoneDistributions", () => {
  it("agrega varias sesiones (semana): el rodaje largo domina el tiempo", () => {
    // Demuestra count-vs-time: 1 sesión Z6 corta + 1 rodaje Z2 largo.
    // Por conteo serían 50/50; por TIEMPO el Z2 domina.
    const week = mergeZoneDistributions([
      zoneDistributionFromStructure(vo2), // 1920s, mitad Z6 mitad Z1
      zoneDistributionFromStructure(continuousZ2), // 3600s Z2
    ])
    const pct = zoneTimePercents(week)
    expect(pct.Z2).toBeGreaterThan(60) // el largo Z2 manda por tiempo
    expect(pct.Z6).toBeLessThan(20)
  })
})

describe("ecoLoad", () => {
  it("aplica valor por zona y factor de disciplina", () => {
    // 60 min Z2 en carrera (factor 1.0): 60 × 2 × 1.0 = 120
    const run = ecoLoad(zoneDistributionFromStructure(continuousZ2), "carrera")
    expect(run).toBe(120)
    // mismo entreno en ciclismo (factor 0.5): la mitad
    const bike = ecoLoad(zoneDistributionFromStructure(continuousZ2), "ciclismo")
    expect(bike).toBe(60)
  })

  it("zonas altas pesan exponencialmente más", () => {
    const ecoVo2 = ecoLoad(zoneDistributionFromStructure(vo2), "carrera")
    // 16 min Z6 × 9 + 16 min Z1 × 1 = 144 + 16 = 160 (Tabla 2 de Cejuela 2011;
    // con la escala inventada de antes, Z6 = 20, salía 336)
    expect(ecoVo2).toBe(160)
  })
})
