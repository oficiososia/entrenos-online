import { describe, expect, it } from "vitest"

import {
  MAXIMO_SERIES,
  METROS_POR_SERIE,
  MINIMO_SERIES,
  instruccionDeSeries,
  seriesDeCalentamiento,
} from "@/lib/ai/swim/warmup-series"

/**
 * Los números que se comprueban aquí NO son inventados: son los que mide su
 * histórico (74 calentamientos de dos temporadas, ver la cabecera de
 * `warmup-series.ts`). Si alguien recalibra `METROS_POR_SERIE` estos tests
 * fallan a propósito — la cifra es doctrina y se cambia mirándola.
 */
describe("seriesDeCalentamiento — cuántas series encadenadas", () => {
  it("nunca devuelve UNA sola serie: eso es justo la queja que cierra", () => {
    // El 2 va ESCRITO, no leído de la constante: si se comparase con
    // `MINIMO_SERIES` el test seguiría verde al bajar la doctrina a 1, que es
    // precisamente el fallo que tiene que cazar (comprobado por mutación).
    for (const metros of [0, 100, 300, 400, 675, 900]) {
      expect(seriesDeCalentamiento(metros).objetivo).toBeGreaterThanOrEqual(2)
    }
    expect(MINIMO_SERIES).toBe(2)
  })

  it("sobre SU banda medida (1.300-2.100 m) pide entre 2 y 4 series", () => {
    // Su reparto real en esa banda: 13 de 2 series, 11 de 3, 6 de 4.
    for (const metros of [1300, 1600, 2100]) {
      const { objetivo, maximo } = seriesDeCalentamiento(metros)
      expect(objetivo).toBeGreaterThanOrEqual(2)
      expect(maximo).toBeLessThanOrEqual(4)
    }
    // Y en el centro de su banda (1.600 m, su objetivo) salen 2-3, que es su
    // mediana medida. Punto fijo: si esto cambia, cambió la doctrina.
    expect(seriesDeCalentamiento(1600)).toMatchObject({ objetivo: 2, maximo: 3 })
  })

  it("SU LEY: un calentamiento más grande se hace AÑADIENDO series", () => {
    // Monotonía no estricta sobre todo el rango nadable (r=+0,57 en su corpus).
    let previo = 0
    for (let m = 200; m <= 4000; m += 100) {
      const n = seriesDeCalentamiento(m).objetivo
      expect(n).toBeGreaterThanOrEqual(previo)
      previo = n
    }
    // Y crece DE VERDAD, no es una constante disfrazada de función.
    expect(seriesDeCalentamiento(3000).objetivo).toBeGreaterThan(
      seriesDeCalentamiento(1000).objetivo,
    )
  })

  it("no alarga las series indefinidamente: tope en el máximo OBSERVADO", () => {
    expect(seriesDeCalentamiento(10_000).objetivo).toBe(MAXIMO_SERIES)
    expect(seriesDeCalentamiento(10_000).maximo).toBe(MAXIMO_SERIES)
  })

  it("reparte los metros entre las series que pide (cuadra con el total)", () => {
    const { objetivo, metrosPorSerie } = seriesDeCalentamiento(1800)
    // El reparto tiene que reconstruir el total dentro del redondeo.
    expect(Math.abs(metrosPorSerie * objetivo - 1800)).toBeLessThanOrEqual(objetivo)
    // Y cada serie ha de ser nadable, no un resto simbólico.
    expect(metrosPorSerie).toBeGreaterThanOrEqual(200)
  })

  it("el divisor de doctrina es el medido, y el rango es [objetivo, objetivo+1]", () => {
    expect(METROS_POR_SERIE).toBe(675)
    const { objetivo, maximo } = seriesDeCalentamiento(2000)
    expect(maximo).toBe(Math.min(MAXIMO_SERIES, objetivo + 1))
  })

  it("aguanta basura sin romperse (NaN, negativos)", () => {
    expect(seriesDeCalentamiento(Number.NaN).objetivo).toBe(MINIMO_SERIES)
    expect(seriesDeCalentamiento(-500).objetivo).toBe(MINIMO_SERIES)
  })
})

describe("instruccionDeSeries — lo que se le pide al modelo", () => {
  it("pide series ENCADENADAS y como segmentos SEPARADOS", () => {
    const texto = instruccionDeSeries(1800)
    expect(texto).toMatch(/SERIES ENCADENADAS/)
    expect(texto).toMatch(/segmentos SEPARADOS/i)
    // El número que pide es el medido, no uno cualquiera.
    const { objetivo, maximo } = seriesDeCalentamiento(1800)
    expect(texto).toContain(`${objetivo} o ${maximo}`)
    expect(texto).toContain("1800 m")
  })

  it("SIGUE prohibiendo apilar alternativas: encadenar no es apilar", () => {
    // Esto es lo que no puede romperse al abrir la puerta a varias series: R1
    // (`enforceSingleSeriesPerBlock`) se mantiene, y el prompt lo dice.
    const texto = instruccionDeSeries(1600)
    expect(texto).toMatch(/PROHIBIDO/)
    expect(texto).toMatch(/dosis doble/i)
    expect(texto).toMatch(/con material \/ sin material/i)
  })

  it("desaconseja explícitamente la pieza plana que él rechazó", () => {
    expect(instruccionDeSeries(1200)).toMatch(/"1200 Z1" plano NO vale/)
  })
})
