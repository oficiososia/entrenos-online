import { describe, expect, it } from "vitest"

import { marcasDelPorque } from "./marcas-del-porque"

describe("marcasDelPorque", () => {
  it("zona · etapa · su regla", () => {
    expect(
      marcasDelPorque(
        "por lesión: rodilla derecha · vuelta progresiva · series de carrera (leída como series) → tu sesión en bici o tu carrera recortada · sin lo que pasa de Z2 (mantener la forma, sin plan de gestión, bloque base)",
      ),
    ).toEqual(["rodilla derecha", "vuelta progresiva", "≤Z2"])
    expect(marcasDelPorque("por lesión: tobillo · aguda · rodaje de carrera → 30′ como máximo (mantener la forma, bloque base)")).toEqual([
      "tobillo",
      "aguda",
      "≤30′",
    ])
  })

  it("sin su forma, lo que haya delante", () => {
    expect(marcasDelPorque("otra cosa")).toEqual(["otra cosa"])
  })
})
