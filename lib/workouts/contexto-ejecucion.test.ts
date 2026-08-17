import { describe, expect, it } from "vitest"

import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion"

describe("contextoDeEjecucion — de dónde sale el contexto", () => {
  it("lo DERIVA de la descripción cuando la columna está vacía (el caso de hoy)", () => {
    // Su bloque 21, literal. `execution_notes` existe en remoto pero está sin
    // poblar en las 0 filas del catálogo (sonda 2026-08-17): si solo se leyera
    // la columna, este arreglo no arreglaría nada.
    expect(
      contextoDeEjecucion({
        description: "6x8’ PZ4, subiendo puerto",
        disciplineCode: "ciclismo",
      }),
    ).toBe("subiendo puerto")
  })

  it("el PERSISTIDO manda sobre lo derivado: es lo que alguien curó a mano", () => {
    expect(
      contextoDeEjecucion({
        description: "6x8’ PZ4, subiendo puerto",
        executionNotes: "en el puerto de la Morcuera, sentado",
        disciplineCode: "ciclismo",
      }),
    ).toBe("en el puerto de la Morcuera, sentado")
  })

  it("un entreno sin contexto devuelve null, no una cadena vacía", () => {
    expect(
      contextoDeEjecucion({
        description: "10x1’ cuesta 5-7% PZ6 r’=1’ PZ2",
        disciplineCode: "ciclismo",
      }),
    ).toBeNull()
  })

  it("sin estructura medida NO deriva nada, aunque el parser devuelva notas", () => {
    // Visto copiando de verdad desde el calendario: este texto es `unparsed` y
    // el parser saca por `executionNotes` el texto ENTERO. Sin el candado, la
    // línea de contexto duplicaba la descripción completa dentro de los laps.
    expect(
      contextoDeEjecucion({
        description: "[PRUEBA rutas] 50' continuos en Z2",
        disciplineCode: "carrera",
      }),
    ).toBeNull()
  })

  it("NUNCA devuelve la descripción entera: solo los trozos apartados", () => {
    const contexto = contextoDeEjecucion({
      description: "4x2' PZ5 activacion torso",
      disciplineCode: "ciclismo",
    })
    expect(contexto).not.toContain("4x2")
    expect(contexto).toContain("activacion torso")
  })

  it("sin descripción ni notas, null", () => {
    expect(contextoDeEjecucion({ disciplineCode: "ciclismo" })).toBeNull()
    expect(
      contextoDeEjecucion({ description: "   ", executionNotes: "  ", disciplineCode: "carrera" }),
    ).toBeNull()
  })
})
