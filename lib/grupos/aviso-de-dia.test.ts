import { describe, expect, it } from "vitest"

import { avisoDeDiaCorto } from "./aviso-de-dia"

describe("avisoDeDiaCorto", () => {
  it("el día al que va, por qué, y lo que rompería otro día; lo que no choca se calla", () => {
    expect(avisoDeDiaCorto("El grupo lo tiene el miércoles y no entrena ese día. Va al jueves: el martes pasaría de 2 sesiones.")).toBe(
      "mié → jue · no entrena el mié · el mar pasaría de 2 sesiones",
    )
    expect(avisoDeDiaCorto("El grupo lo tiene el lunes y no entrena ese día. Va al martes: no choca con lo que ya tiene ese día.")).toBe(
      "lun → mar · no entrena el lun",
    )
  })

  it("el que menos choca: «revísalo»; un día que no se puede; y su nota detrás", () => {
    expect(
      avisoDeDiaCorto("El grupo lo tiene el viernes y no entrena ese día. Va al jueves, el que menos choca de sus días (el jueves ya tiene carrera): revísalo."),
    ).toBe("vie → jue · no entrena el vie · revísalo: el jue ya tiene carrera")
    expect(avisoDeDiaCorto("El grupo lo tiene el sábado y ese día no se puede (ya pasó o es su carrera). Va al domingo: es su día disponible más libre sin chocar con nada. Lleva gel.")).toBe(
      "sáb → dom · el sáb no se puede · Lleva gel.",
    )
  })

  it("lo que no tiene esa forma, tal cual", () => {
    expect(avisoDeDiaCorto("Otra cosa.")).toBe("Otra cosa.")
  })
})
