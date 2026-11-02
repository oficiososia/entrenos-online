import { describe, expect, it } from "vitest"

import { bloquesDelNado } from "./retoque-por-bloque"

const NADO = "Natación\n400 crol Z1\n8x150/20\" Z2\n4x50/10\" Z1 prog 1-3\n200 suave"

describe("bloquesDelNado", () => {
  it("cada serie y cada pieza suelta, en su orden, con su etiqueta", () => {
    const b = bloquesDelNado({ texto: NADO, disciplina: "natacion", distanciaM: 2000, duracionS: 2400 })
    expect(b.map((x) => [x.tipo, x.etiqueta, x.valor])).toEqual([
      ["pieza", "400 crol", 400],
      ["series", "8x150/20\"", 8],
      ["series", "4x50/10\"", 4],
      ["pieza", "200 suave", 200],
    ])
  })

  it("una repetición más reescribe SOLO esa cifra, conserva la cabecera y relee los metros", () => {
    const serie = bloquesDelNado({ texto: NADO, disciplina: "natacion", distanciaM: 2000, duracionS: 2400 })[1]!
    expect(serie.mas!.titulo).toBe("Natación\n400 crol Z1\n9x150/20\" Z2\n4x50/10\" Z1 prog 1-3\n200 suave")
    expect(serie.mas!.distanciaM).toBe(2150)
    expect(serie.menos!.titulo).toContain("7x150")
  })

  it("una pieza sube y baja en el grano de su trozo", () => {
    const pieza = bloquesDelNado({ texto: NADO, disciplina: "natacion" })[0]!
    expect(pieza.mas!.titulo).toContain("500 crol Z1")
    expect(pieza.menos!.titulo).toContain("350 crol Z1")
  })

  it("una cifra del reparto de una serie no es una pieza; fuera del agua, nada", () => {
    expect(bloquesDelNado({ texto: "4x300 (100 crol 100 espalda 100 braza)", disciplina: "natacion" }).map((x) => x.tipo)).toEqual(["series"])
    expect(bloquesDelNado({ texto: "4x1000 Z4", disciplina: "carrera" })).toEqual([])
  })
})

describe("bloquesDelNado · lo que encontró el validador (2-nov-2026)", () => {
  it("un ritmo «a 1'45/100» no es metros: la distancia sube lo que sube la pieza", () => {
    const [pieza] = bloquesDelNado({ texto: "1500 continuo Z2 a 1'45/100", disciplina: "natacion", distanciaM: 1500, duracionS: 1800 })
    expect(pieza!.etiqueta).toBe("1500 continuo")
    expect(pieza!.mas!.titulo).toBe("1600 continuo Z2 a 1'45/100")
    expect(pieza!.mas!.distanciaM).toBe(1600)
    expect(pieza!.mas!.duracionS).toBe(1920)
  })

  it("una serie de grupo «4x(100 Z2/50 Z4)»: una vuelta más suma sus 150 m", () => {
    const b = bloquesDelNado({ texto: "300 crol, 4x(100 Z2/50 Z4)", disciplina: "natacion", distanciaM: 900 })
    const serie = b.find((x) => x.tipo === "series")!
    expect(serie.mas!.titulo).toBe("300 crol, 5x(100 Z2/50 Z4)")
    expect(serie.mas!.distanciaM).toBe(1050)
  })

  it("la línea «Total» no se retoca y ninguna etiqueta salta de línea", () => {
    const b = bloquesDelNado({ texto: "Natación\n400 crol\n200\nTotal 2400", disciplina: "natacion", distanciaM: 2400 })
    expect(b.map((x) => x.etiqueta)).toEqual(["400 crol", "200"])
    expect(b[1]!.mas!.distanciaM).toBe(2450)
  })

  it("una pieza tras una serie en la misma línea («6x50 + 200 suave») tiene su control", () => {
    const b = bloquesDelNado({ texto: "6x50 + 200 suave", disciplina: "natacion", distanciaM: 500 })
    expect(b.map((x) => [x.tipo, x.etiqueta])).toEqual([
      ["series", "6x50"],
      ["pieza", "200 suave"],
    ])
    expect(b[0]!.mas!.distanciaM).toBe(550)
  })
})
