import { describe, expect, it } from "vitest"

import { piezaQueCambiaDeZona } from "./pieza-de-la-zona"

describe("piezaQueCambiaDeZona", () => {
  it("la pieza cuya zona cambia, con su dosis", () => {
    const t = "Carrera\n16'Z1 4x40\" PROG 4x1'Z5/1'Z1/30\"Z7/1'Z1 10'Z1"
    expect(piezaQueCambiaDeZona(t, t.replace("30\"Z7", "30\"Z5"))).toBe("30\"Z7")
    expect(piezaQueCambiaDeZona("8x400 Z4", "8x400 Z5")).toBe("8x400 Z4")
  })

  it("todas a la vez: «todo»; ninguna: null; la zona suelta no salta de línea", () => {
    expect(piezaQueCambiaDeZona("45'Z1 10'Z1", "45'Z2 10'Z2")).toBe("todo")
    expect(piezaQueCambiaDeZona("45'Z1", "45'Z1")).toBeNull()
    expect(piezaQueCambiaDeZona("Carrera\nZ4 suave", "Carrera\nZ5 suave")).toBe("Z4")
  })
})
