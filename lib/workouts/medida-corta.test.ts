import { describe, expect, it } from "vitest"

import { medidaCorta } from "./medida-corta"

describe("medidaCorta", () => {
  it("un nado en metros; lo demás en tiempo; sin tiempo, en km", () => {
    expect(medidaCorta({ disciplina: "natacion", distanciaM: 2400, duracionS: 2700 })).toBe("2400 m")
    expect(medidaCorta({ disciplina: "carrera", duracionS: 5400, distanciaM: 15000 })).toBe("1h30′")
    expect(medidaCorta({ disciplina: "ciclismo", distanciaM: 12500 })).toBe("12,5 km")
  })

  it("sin medida dada, el total de su texto (sin la cabecera del Libre); si no se lee, nada", () => {
    expect(medidaCorta({ disciplina: "carrera", texto: "Carrera\n45'Z1" })).toBe("45′")
    expect(medidaCorta({ disciplina: "gimnasio", texto: "Fuerza A" })).toBeNull()
    expect(medidaCorta({ disciplina: "carrera" })).toBeNull()
  })
})
