import { describe, expect, it } from "vitest"

import { cambioDeLaCopia } from "./cambio-de-la-copia"

describe("cambioDeLaCopia", () => {
  it("el mismo texto y la misma medida: «igual»", () => {
    expect(cambioDeLaCopia({ texto: "Carrera\n50'Z2" }, { texto: "Carrera\n50'Z2 " }, "carrera")).toEqual({ tipo: "igual" })
  })

  it("la duración planificada: «40′→45′»", () => {
    expect(cambioDeLaCopia({ texto: "Carrera\n40'Z1", duracionS: 2400 }, { texto: "Carrera\n45'Z1", duracionS: 2700 }, "carrera")).toEqual({
      tipo: "cambia",
      marcas: ["40′→45′"],
    })
  })

  it("sin duración planificada, el total que se lee; y una serie más: «4×→5×»", () => {
    const c = cambioDeLaCopia({ texto: "Carrera\n4x1000 Z4/2'Z1" }, { texto: "Carrera\n5x1000 Z4/2'Z1" }, "carrera")
    expect(c.tipo).toBe("cambia")
    expect(c.tipo === "cambia" && c.marcas).toContain("4×→5×")
  })

  it("un nado en metros: sus metros y su trozo", () => {
    const c = cambioDeLaCopia(
      { texto: "Natación\n5x400/20\" Z2", distanciaM: 2000 },
      { texto: "Natación\n5x500/20\" Z2", distanciaM: 2500 },
      "natacion",
    )
    expect(c).toEqual({ tipo: "cambia", marcas: ["2000→2500 m", "400→500 m"] })
  })

  it("otra zona: «Z2→Z3»; el peldaño: «peldaño 2→3»", () => {
    const zona = cambioDeLaCopia({ texto: "Ciclismo\n90'Z2" }, { texto: "Ciclismo\n90'Z3" }, "ciclismo")
    expect(zona.tipo === "cambia" && zona.marcas).toContain("Z2→Z3")
    expect(cambioDeLaCopia({ texto: "a", peldano: 2 }, { texto: "a", peldano: 3 }, "carrera")).toEqual({ tipo: "cambia", marcas: ["peldaño 2→3"] })
  })

  it("otro texto sin nada que medir: «cambia» sin marcas", () => {
    expect(cambioDeLaCopia({ texto: "Fuerza A" }, { texto: "Fuerza B" }, "gimnasio")).toEqual({ tipo: "cambia", marcas: [] })
  })
})
