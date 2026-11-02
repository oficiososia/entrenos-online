import { describe, expect, it } from "vitest"

import { leerFuerzaEscrita } from "./fuerza-escrita"

describe("leerFuerzaEscrita", () => {
  it("lo importado de TrainingPeaks (sin comas): dosis, intensidad, descanso y ejercicios", () => {
    expect(
      leerFuerzaEscrita("Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca Sentadillas Press de Hombro Dorsal remo"),
    ).toEqual({
      dosis: "3×8 (20)",
      intensidad: "~65% 1RM",
      descanso: "1′30″",
      formato: "acumulado",
      ejercicios: ["Cargada", "Press de banca", "Sentadillas", "Press de Hombro", "Dorsal remo"],
    })
  })

  it("lo que escribe el motor (con comas) y un descanso doble", () => {
    const f = leerFuerzaEscrita("4 x 5 (10) ~80% 1RM. R:25\"/3m00\nTrabajo en circuito: Cargada, Press de banca, Pasos profundos")!
    expect(f.descanso).toBe("25″/3′")
    expect(f.formato).toBe("en circuito")
    expect(f.ejercicios).toEqual(["Cargada", "Press de banca", "Pasos profundos"])
  })

  it("sin su dosis delante, no la lee", () => {
    expect(leerFuerzaEscrita("Core y movilidad")).toBeNull()
  })
})

describe("leerFuerzaEscrita · nunca pierde texto (validador, 2-nov-2026)", () => {
  it("lo que no es UNA dosis con su lista no se lee: se enseña tal cual", () => {
    expect(leerFuerzaEscrita("Fuerza · 4 x 6 sentadilla búlgara, 3 x 10 peso muerto")).toBeNull()
    expect(leerFuerzaEscrita("3 x 8 (20) ~65% 1RM. R:1m30 tempo lento")).toBeNull()
    expect(leerFuerzaEscrita("3x10 core\nPlancha 3x30\" y Rueda abdominal 2x12")).toBeNull()
    expect(leerFuerzaEscrita("4 x 5 ~80% 1RM. R:2m30\nAntes: Saltos. Trabajo acumulado: Sentadilla. Al final: Core.")).toBeNull()
  })

  it("lo que sí lee no deja ninguna palabra fuera", () => {
    const t = "Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado: Cargada Press de banca Sentadillas Press de Hombro Dorsal remo"
    const f = leerFuerzaEscrita(t)!
    expect(f.ejercicios.join(" ")).toBe("Cargada Press de banca Sentadillas Press de Hombro Dorsal remo")
  })
})
