import { describe, it, expect } from "vitest"

import {
  splitDictatedWorkout,
  separateNotationAndProse,
  collectStepNotes,
  type GenerateSplitFn,
} from "@/lib/ai/voice-workout-split"
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure"

/* Helper: recoge todos los pasos `interval` (recursivo). */
function intervals(structure: WorkoutStructure | null): Step[] {
  if (!structure) return []
  const out: Step[] = []
  const visit = (steps: Step[]) => {
    for (const step of steps) {
      if (step.type === "repeat" && step.children) visit(step.children)
      else if (step.type === "interval") out.push(step)
    }
  }
  visit(structure.steps)
  return out
}

/* -------------------------------------------------------------------------- */
/* separateNotationAndProse (pre-pass determinista)                            */
/* -------------------------------------------------------------------------- */

describe("separateNotationAndProse", () => {
  it("separa notación numérica de la prosa en un dictado mixto", () => {
    const { notation, prose } = separateNotationAndProse(
      "8x100 crol Z3 c/1'45, después 4x50 patada con tabla suave",
    )
    // La notación re-ensamblada solo tiene tokens numéricos del coach.
    expect(notation).toContain("8x100")
    expect(notation).toContain("Z3")
    expect(notation).toContain("4x50")
    expect(notation).not.toMatch(/crol|patada|tabla|suave/i)
    // La prosa captura las palabras de estilo/material/cue.
    expect(prose).toMatch(/crol/i)
    expect(prose).toMatch(/patada/i)
    expect(prose).toMatch(/tabla/i)
  })

  it("manda a prosa un dictado sin notación", () => {
    const { notation, prose } = separateNotationAndProse(
      "céntrate en el agarre y en mantener el codo alto",
    )
    expect(notation).toBe("")
    expect(prose).toMatch(/agarre/i)
    expect(prose).toMatch(/codo alto/i)
  })

  it("devuelve vacío para entrada vacía", () => {
    expect(separateNotationAndProse("")).toEqual({ notation: "", prose: "" })
  })
})

/* -------------------------------------------------------------------------- */
/* collectStepNotes (extracción de notas colgando del árbol)                   */
/* -------------------------------------------------------------------------- */

describe("collectStepNotes", () => {
  it("recoge las notas de los pasos hoja y anidados", () => {
    const structure: WorkoutStructure = {
      version: 1,
      steps: [
        { type: "interval", distance_m: 100, note: "técnica de agarre" },
        {
          type: "repeat",
          reps: 4,
          children: [{ type: "interval", distance_m: 50, note: "patada fuerte" }],
        },
      ],
    }
    expect(collectStepNotes(structure)).toEqual(["técnica de agarre", "patada fuerte"])
  })

  it("devuelve [] para null o estructura sin notas", () => {
    expect(collectStepNotes(null)).toEqual([])
    expect(
      collectStepNotes({ version: 1, steps: [{ type: "interval", distance_m: 100 }] }),
    ).toEqual([])
  })
})

/* -------------------------------------------------------------------------- */
/* splitDictatedWorkout — camino PARSE-ONLY (sin LLM)                           */
/* -------------------------------------------------------------------------- */

describe("splitDictatedWorkout (parse-only)", () => {
  it("parte un set de natación dictado en laps + notes", async () => {
    const result = await splitDictatedWorkout(
      "8x100 crol Z3 c/1'45, después 4x50 patada con tabla suave",
      { disciplineCode: "natacion" },
    )

    // Camino determinista, sin tocar modelo.
    expect(result.source).toBe("parse")
    expect(result.lapsStatus === "parsed" || result.lapsStatus === "partial").toBe(true)

    // laps: esqueleto numérico válido con las distancias dictadas.
    expect(result.laps).not.toBeNull()
    expect(isValidStructure(result.laps!)).toBe(true)
    const dist = intervals(result.laps).map((s) => s.distance_m)
    expect(dist).toContain(100)
    expect(dist).toContain(50)

    // El esqueleto NO contiene palabras de prosa.
    const serialized = JSON.stringify(result.laps)
    expect(serialized).not.toMatch(/tabla|suave/i)

    // notes: captura la prosa que la notación no representa.
    expect(result.notes).toMatch(/crol/i)
    expect(result.notes).toMatch(/patada/i)
    expect(result.notes).toMatch(/tabla/i)
  })

  it("conserva la zona y el send-off del set principal en laps", async () => {
    const result = await splitDictatedWorkout("8x100 crol Z3 c/1'45", {
      disciplineCode: "natacion",
    })
    const main = intervals(result.laps)[0]
    expect(main.target?.zone).toBe("Z3")
    expect(main.send_off_s).toBe(105) // 1'45" = 105s
  })

  it("vuelca un dictado de pura prosa a notes con laps null", async () => {
    const result = await splitDictatedWorkout(
      "hoy trabajamos la sensación de agua, sin prisa, técnica fina",
      { disciplineCode: "natacion" },
    )
    expect(result.laps).toBeNull()
    expect(result.lapsStatus).toBe("unparsed")
    expect(result.notes).toMatch(/agua|técnica/i)
  })

  it("devuelve estado vacío para transcripción vacía", async () => {
    const result = await splitDictatedWorkout("   ", { disciplineCode: "natacion" })
    expect(result.laps).toBeNull()
    expect(result.lapsStatus).toBe("unparsed")
    expect(result.notes).toBe("")
  })

  it("NO llama al LLM cuando el parse determinista basta", async () => {
    let called = false
    const generate: GenerateSplitFn = async () => {
      called = true
      return { segments: [], notes: "" }
    }
    await splitDictatedWorkout("10x50 Z2 r=15", {
      disciplineCode: "natacion",
      llm: { model: {} },
      generate,
    })
    expect(called).toBe(false)
  })
})

/* -------------------------------------------------------------------------- */
/* splitDictatedWorkout — camino LLM (con stub inyectado)                       */
/* -------------------------------------------------------------------------- */

describe("splitDictatedWorkout (LLM stub)", () => {
  it("usa el LLM cuando el determinista no produce esqueleto", async () => {
    let called = false
    // Dictado deliberadamente sin notación reconocible para forzar el fallback.
    const generate: GenerateSplitFn = async () => {
      called = true
      return {
        segments: [
          {
            text: "8x100Z3 c/1'45",
            stroke: "crol",
            mode: null,
            equipment: null,
            note: "agarre largo",
          },
        ],
        notes: "Céntrate en el deslizamiento.",
      }
    }

    const result = await splitDictatedWorkout(
      "ocho repeticiones de cien metros a crol en zona tres saliendo cada minuto cuarenta y cinco",
      { disciplineCode: "natacion", llm: { model: {} }, generate },
    )

    expect(called).toBe(true)
    expect(result.source).toBe("llm")
    expect(result.laps).not.toBeNull()
    expect(isValidStructure(result.laps!)).toBe(true)
    const main = intervals(result.laps)[0]
    expect(main.distance_m).toBe(100)
    expect(main.target?.zone).toBe("Z3")
    expect(main.stroke).toBe("crol") // metadata de natación inyectada en la hoja
    expect(result.notes).toMatch(/deslizamiento/i)
    expect(result.segments?.[0].text).toBe("8x100Z3 c/1'45")
  })

  it("degrada con gracia si el LLM falla", async () => {
    const generate: GenerateSplitFn = async () => {
      throw new Error("boom")
    }
    const result = await splitDictatedWorkout("texto raro sin estructura clara", {
      disciplineCode: "natacion",
      llm: { model: {} },
      generate,
    })
    expect(result.laps).toBeNull()
    expect(result.warnings.some((w) => /modelo no pudo/i.test(w))).toBe(true)
  })
})
