// @vitest-environment jsdom

/**
 * Tests del texto de validación del editor de pasos.
 *
 * `lib/workouts/structure.ts` valida contra el esquema y habla en columnas y
 * tipos ("repeat requiere reps >= 1"). Esos mensajes NO cambian: los consumen
 * otros módulos. El editor es el único sitio donde los lee una persona, así que
 * los traduce ahí — y lo que no reconoce cae en una sola línea genérica en vez
 * de enseñar el nombre de una columna.
 *
 * Cubre:
 *  1. La tabla de traducción, mensaje a mensaje, contra los literales REALES
 *     de structure.ts (no copias a mano: se generan validando estructuras
 *     inválidas de verdad, para que el test caiga si allí se renombra algo).
 *  2. El fallback genérico para cualquier mensaje no mapeado.
 *  3. Que en pantalla se lee la frase del entrenador y no la del validador.
 *  4. Que ya no existe el sello verde "Estructura válida".
 */

import * as React from "react"
import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { workoutStructureSchema, type WorkoutStructure } from "@/lib/workouts/structure"
import { StepEditor, coachValidationText } from "@/components/workouts/step-editor"

/** Primer mensaje que escupe el validador real para esta estructura. */
function primerMensajeDelValidador(value: unknown): string {
  const res = workoutStructureSchema.safeParse(value)
  if (res.success) throw new Error("se esperaba una estructura INVÁLIDA")
  return res.error.issues[0]?.message ?? ""
}

// Sin `reps` del todo: con `reps: 0` salta antes el `min(1)` del propio zod
// ("Too small: expected number to be >=1"), que es otro camino — el de abajo.
const SERIE_SIN_REPS: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }],
    },
  ],
}

/** `reps: 0` no llega al mensaje propio: lo tumba antes el `min(1)` de zod. */
const SERIE_CON_CERO_REPS = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 0,
      children: [{ type: "interval", distance_m: 100, target: { zone: "Z4" } }],
    },
  ],
}

const SERIE_VACIA: WorkoutStructure = {
  version: 1,
  steps: [{ type: "repeat", reps: 4, children: [] }],
}

const INTERVALO_SIN_MEDIDA: WorkoutStructure = {
  version: 1,
  steps: [{ type: "interval", target: { zone: "Z4" } }],
}

const RECUPERACION_CON_LAS_DOS: WorkoutStructure = {
  version: 1,
  steps: [{ type: "rest", distance_m: 100, duration_s: 30 }],
}

const RAMPA_SIN_ZONAS: WorkoutStructure = {
  version: 1,
  steps: [{ type: "ramp", duration_s: 600 }],
}

const PROGRESION_FUERA_DE_SERIE: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "interval",
      distance_m: 100,
      progression: { kind: "autorregulada", over_reps: 4 },
    },
  ],
}

describe("coachValidationText", () => {
  it("traduce «repeat requiere reps >= 1» a la pregunta que entiende el entrenador", () => {
    const crudo = primerMensajeDelValidador(SERIE_SIN_REPS)
    expect(crudo).toContain("reps")
    expect(coachValidationText(crudo)).toBe("Pon cuántas repeticiones.")
  })

  it("traduce la serie sin hijos", () => {
    const crudo = primerMensajeDelValidador(SERIE_VACIA)
    expect(coachValidationText(crudo)).toBe(
      "La serie está vacía: añade algún paso dentro.",
    )
  })

  it("traduce el XOR de distance_m/duration_s", () => {
    const crudo = primerMensajeDelValidador(INTERVALO_SIN_MEDIDA)
    expect(crudo).toContain("distance_m")
    expect(coachValidationText(crudo)).toBe("Pon metros o tiempo, uno de los dos.")
  })

  it("traduce la recuperación con las dos medidas", () => {
    const crudo = primerMensajeDelValidador(RECUPERACION_CON_LAS_DOS)
    expect(coachValidationText(crudo)).toBe(
      "En la recuperación, pon metros o tiempo, no los dos.",
    )
  })

  it("traduce las dos zonas que le faltan a la rampa a la MISMA frase", () => {
    const crudo = primerMensajeDelValidador(RAMPA_SIN_ZONAS)
    expect(coachValidationText(crudo)).toBe(
      "A la rampa le falta la zona de inicio o la de final.",
    )
    // ramp_from y ramp_to son dos mensajes distintos allí, una sola frase aquí.
    expect(coachValidationText("ramp requiere ramp_to")).toBe(
      coachValidationText("ramp requiere ramp_from"),
    )
  })

  it("traduce la progresión fuera de una serie", () => {
    const crudo = primerMensajeDelValidador(PROGRESION_FUERA_DE_SERIE)
    expect(coachValidationText(crudo)).toBe(
      "La progresión solo vale dentro de una serie.",
    )
  })

  it("un mensaje que no conoce cae en la línea genérica", () => {
    expect(coachValidationText("expected number, received string")).toBe(
      "Falta algún dato en este paso.",
    )
    expect(coachValidationText(undefined)).toBe("Falta algún dato en este paso.")
  })

  it("los mensajes en inglés del propio zod también caen en la genérica", () => {
    // `reps: 0` no llega al mensaje de structure.ts: lo tumba antes el `min(1)`
    // de zod, que habla en inglés. Antes eso se le enseñaba tal cual al coach.
    const crudo = primerMensajeDelValidador(SERIE_CON_CERO_REPS)
    expect(crudo).toMatch(/[a-z]/i)
    expect(crudo).not.toContain("repeticiones")
    expect(coachValidationText(crudo)).toBe("Falta algún dato en este paso.")
  })

  it("nunca devuelve el nombre de una columna ni un tipo en inglés", () => {
    const crudos = [
      SERIE_SIN_REPS,
      SERIE_VACIA,
      INTERVALO_SIN_MEDIDA,
      RECUPERACION_CON_LAS_DOS,
      RAMPA_SIN_ZONAS,
      PROGRESION_FUERA_DE_SERIE,
    ].map(primerMensajeDelValidador)

    for (const crudo of crudos) {
      const texto = coachValidationText(crudo)
      expect(texto).not.toBe(crudo)
      for (const jerga of [
        "distance_m",
        "duration_s",
        "reps",
        "children",
        "ramp_from",
        "ramp_to",
        "repeat",
        "interval",
        "progression",
      ]) {
        expect(texto).not.toContain(jerga)
      }
    }
  })
})

describe("StepEditor — lo que se lee en pantalla", () => {
  function pintar(value: WorkoutStructure) {
    return render(
      <StepEditor value={value} onChange={vi.fn()} disciplineCode="natacion" />,
    )
  }

  it("muestra la frase del entrenador, no la del validador", () => {
    pintar(SERIE_SIN_REPS)
    expect(screen.getByText("Pon cuántas repeticiones.")).toBeTruthy()
    expect(screen.queryByText(/reps >= 1/)).toBeNull()
  })

  it("ya no felicita al entrenador con «Estructura válida»", () => {
    pintar({
      version: 1,
      steps: [{ type: "interval", distance_m: 400, target: { zone: "Z4" } }],
    })
    expect(screen.queryByText(/Estructura válida/i)).toBeNull()
  })

  it("el botón de serie ya no lleva el nombre del tipo entre paréntesis", () => {
    pintar({ version: 1, steps: [] })
    expect(screen.getByRole("button", { name: "Serie" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /repeat/i })).toBeNull()
  })
})
