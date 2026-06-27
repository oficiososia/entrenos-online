import { describe, it, expect } from "vitest"

import {
  assembleSwimStructure,
  assembleSwimVariation,
  dominantZone,
  mainSignature,
  defaultVolumeForLevel,
  isHighIntensityZone,
  cooldownRequirementForZone,
  objectiveMainGuidance,
  buildSwimPrompt,
  buildSwimVariationPrompt,
  type SwimSegmentMeta,
} from "@/lib/ai/swim-generator"
import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure"
import { summarizeWorkload } from "@/lib/workouts/progression"

/* Helper: recoge todos los pasos interval (recursivo). */
function intervals(steps: Step[]): Step[] {
  const out: Step[] = []
  const visit = (s: Step[]) => {
    for (const step of s) {
      if (step.type === "repeat" && step.children) visit(step.children)
      else if (step.type === "interval") out.push(step)
    }
  }
  visit(steps)
  return out
}

describe("defaultVolumeForLevel", () => {
  it("escala monótono N1 < N10 y satura fuera de rango", () => {
    expect(defaultVolumeForLevel(1)).toBeLessThan(defaultVolumeForLevel(10))
    expect(defaultVolumeForLevel(0)).toBe(defaultVolumeForLevel(1))
    expect(defaultVolumeForLevel(99)).toBe(defaultVolumeForLevel(10))
  })
})

describe("assembleSwimStructure", () => {
  it("parsea segmentos, inyecta stroke/mode/equipment y concatena", () => {
    const out = {
      pool_length_m: 25,
      rationale: "test",
      segments: [
        { role: "warmup" as const, text: "400Z1", stroke: "crol" as const },
        {
          role: "main" as const,
          text: `8x100Z4 r=15"`,
          stroke: "crol" as const,
          mode: "nado" as const,
          equipment: ["palas" as const],
        },
        {
          role: "kick" as const,
          text: "8x50Z2 r=20\"",
          mode: "patada" as const,
          equipment: ["tabla" as const],
        },
        { role: "cooldown" as const, text: "200Z1", stroke: "espalda" as const },
      ],
    }

    const { structure, warnings } = assembleSwimStructure(out)

    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    expect(structure.pool_length_m).toBe(25)

    // Volumen total = 400 + 8*100 + 8*50 + 200 = 1800
    const summary = summarizeWorkload(structure)
    expect(summary.total_distance_m).toBe(1800)

    // El main lleva palas y stroke crol en sus intervals.
    const all = intervals(structure.steps)
    const withPalas = all.filter((s) => s.equipment?.includes("palas"))
    expect(withPalas.length).toBeGreaterThan(0)
    expect(withPalas.every((s) => s.stroke === "crol")).toBe(true)

    // El kick lleva tabla y mode patada.
    const withTabla = all.filter((s) => s.equipment?.includes("tabla"))
    expect(withTabla.length).toBeGreaterThan(0)
    expect(withTabla.every((s) => s.mode === "patada")).toBe(true)
  })

  it("avisa de segmentos no parseables sin romper el resto", () => {
    const out = {
      pool_length_m: 50,
      rationale: "test",
      segments: [
        { role: "warmup" as const, text: "esto no es notación válida @@@" },
        { role: "main" as const, text: "10x100Z4 r=15\"", stroke: "crol" as const },
      ],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings.length).toBeGreaterThan(0)
    expect(isValidStructure(structure)).toBe(true)
    // El main válido sí entra: 10*100 = 1000
    expect(summarizeWorkload(structure).total_distance_m).toBe(1000)
  })

  it("normaliza notación con comilla escapada/unicode (no la descarta)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      // El LLM a veces emite la comilla de segundos escapada (r=20\") o unicode.
      segments: [
        { role: "main" as const, text: `8x50Z4 r=20\\"`, stroke: "crol" as const },
        { role: "kick" as const, text: `6x50Z2 c/1’10`, mode: "patada" as const },
      ],
    }
    const { structure, warnings } = assembleSwimStructure(out)
    expect(warnings).toHaveLength(0)
    // 8x50 + 6x50 = 700 (los descansos por tiempo no suman distancia)
    expect(summarizeWorkload(structure).total_distance_m).toBe(700)
  })

  it("adjunta la note del segmento al primer paso", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [
        {
          role: "drill" as const,
          text: "4x50Z2 r=20\"",
          mode: "tecnica" as const,
          note: "puntos muertos",
        },
      ],
    }
    const { structure } = assembleSwimStructure(out)
    expect(JSON.stringify(structure)).toContain("puntos muertos")
  })
})

describe("assembleSwimVariation", () => {
  // Entreno base = bloque principal: 8x100 Z4 (=800m en Z4).
  const baseMain: WorkoutStructure = {
    version: 1,
    steps: [
      {
        type: "repeat",
        reps: 8,
        children: [
          { type: "interval", distance_m: 100, target: { zone: "Z4" } },
          { type: "rest", duration_s: 15 },
        ],
      },
    ],
  }

  it("preserva el main (zona + volumen) e inserta correctivo alrededor", () => {
    const out = {
      pool_length_m: 25,
      rationale: "más patada para corregir arrastre de piernas",
      segments: [
        { role: "warmup" as const, text: "300Z1", stroke: "crol" as const },
        {
          role: "kick" as const,
          text: "8x50Z2 r=20\"",
          mode: "patada" as const,
          equipment: ["tabla" as const],
        },
        { role: "cooldown" as const, text: "200Z1" },
      ],
    }

    const { structure, warnings, preserved_main } = assembleSwimVariation(out, baseMain)

    expect(warnings).toHaveLength(0)
    expect(isValidStructure(structure)).toBe(true)
    expect(preserved_main.zone).toBe("Z4")
    expect(preserved_main.volume_m).toBe(800)

    // El Z4 del main sigue intacto (800m) en la estructura final.
    const summary = summarizeWorkload(structure)
    // total = 300 (wu) + 800 (main) + 8*50 (kick) + 200 (cd) = 1700
    expect(summary.total_distance_m).toBe(1700)

    // El main base sigue siendo un repeat 8x100 dentro de la estructura.
    const hasMainRepeat = structure.steps.some(
      (s) => s.type === "repeat" && s.reps === 8,
    )
    expect(hasMainRepeat).toBe(true)
  })

  it("ignora cualquier segmento 'main' generado (el main lo aporta el base)", () => {
    const out = {
      pool_length_m: 25,
      rationale: "t",
      segments: [
        { role: "warmup" as const, text: "200Z1" },
        { role: "main" as const, text: "20x100Z6" }, // debe ignorarse
      ],
    }
    const { structure } = assembleSwimVariation(out, baseMain)
    // 200 (wu) + 800 (base main) = 1000; el 20x100 generado NO entra.
    expect(summarizeWorkload(structure).total_distance_m).toBe(1000)
  })
})

/* -------------------------------------------------------------------------- */
/* Nits P2 del entrenador-juez: cooldown escalado, progresión, variedad         */
/* -------------------------------------------------------------------------- */

describe("isHighIntensityZone", () => {
  it("marca Z4+ como alta intensidad y Z1-Z3 como no", () => {
    expect(isHighIntensityZone("Z4")).toBe(true)
    expect(isHighIntensityZone("z6")).toBe(true)
    expect(isHighIntensityZone("Z4-Z5")).toBe(true)
    expect(isHighIntensityZone("Z2")).toBe(false)
    expect(isHighIntensityZone("Z3")).toBe(false)
    expect(isHighIntensityZone(null)).toBe(false)
    expect(isHighIntensityZone(undefined)).toBe(false)
  })
})

describe("cooldownRequirementForZone", () => {
  it("escala la vuelta a la calma al pico de intensidad del main", () => {
    expect(cooldownRequirementForZone("Z6")).toContain("300-400")
    expect(cooldownRequirementForZone("Z4")).toContain("300-400")
    expect(cooldownRequirementForZone("Z2")).toContain("150-200")
    expect(cooldownRequirementForZone(null)).toContain("150-200")
  })
})

describe("objectiveMainGuidance", () => {
  it("exige progresión real en desarrollo_progresion", () => {
    const g = objectiveMainGuidance("desarrollo_progresion")
    expect(g).toBeTruthy()
    expect(g).toMatch(/PROGRESI[OÓ]N/i)
  })

  it("exige variedad en mantenimiento", () => {
    const g = objectiveMainGuidance("mantenimiento")
    expect(g).toBeTruthy()
    expect(g).toMatch(/VARIEDAD/i)
  })

  it("no aporta matiz para objetivos genéricos", () => {
    expect(objectiveMainGuidance("desarrollo_generico")).toBeNull()
    expect(objectiveMainGuidance("desarrollo_activar")).toBeNull()
  })
})

describe("buildSwimPrompt (cableado de los nits)", () => {
  const base = {
    objective_code: "desarrollo_generico",
    zone_code: "Z2",
    level_n: 5,
  }

  it("inyecta la guía de progresión cuando el objetivo es desarrollo_progresion", () => {
    const prompt = buildSwimPrompt(
      { ...base, objective_code: "desarrollo_progresion" },
      2500,
      25,
      [],
      [],
    )
    expect(prompt).toMatch(/PROGRESI[OÓ]N REAL/i)
  })

  it("escala la vuelta a la calma al main Z4+ en la tarea", () => {
    const prompt = buildSwimPrompt({ ...base, zone_code: "Z6" }, 2500, 25, [], [])
    expect(prompt).toContain("300-400")
  })

  it("no inyecta guía de objetivo para uno genérico", () => {
    const prompt = buildSwimPrompt(base, 2500, 25, [], [])
    expect(prompt).not.toMatch(/Enfoque de la serie principal/)
  })
})

describe("buildSwimVariationPrompt (cooldown escalado al pico)", () => {
  const params = { baseStructure: { version: 1 as const, steps: [] }, focus: "patada" }

  it("pide cooldown largo si el main base es Z4+", () => {
    const prompt = buildSwimVariationPrompt(params, "8x100Z4", "Z4", 800, 25, [], [])
    expect(prompt).toContain("300-400")
  })

  it("pide cooldown corto si el main base es suave", () => {
    const prompt = buildSwimVariationPrompt(params, "8x100Z2", "Z2", 800, 25, [], [])
    expect(prompt).toContain("150-200")
    expect(prompt).not.toContain("300-400")
  })
})

describe("dominantZone", () => {
  it("devuelve la zona con más distancia", () => {
    const s: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 200, target: { zone: "Z1" } },
        { type: "interval", distance_m: 1000, target: { zone: "Z4" } },
      ],
    }
    expect(dominantZone(s)).toBe("Z4")
  })
})

describe("mainSignature", () => {
  it("solo usa segmentos main y normaliza espacios/mayúsculas", () => {
    const segs: SwimSegmentMeta[] = [
      { role: "warmup", text: "400 Z1" },
      { role: "main", text: "8x100 Z4  r=15\"", stroke: "crol" },
    ]
    const sig = mainSignature(segs)
    expect(sig).toContain("8x100z4")
    expect(sig).toContain("crol")
    expect(sig).not.toContain("400")
  })

  it("dos sesiones con distinto main producen firmas distintas", () => {
    const a = mainSignature([{ role: "main", text: "8x100Z4", stroke: "crol" }])
    const b = mainSignature([{ role: "main", text: "4x200Z4", stroke: "espalda" }])
    expect(a).not.toBe(b)
  })
})
