import { describe, expect, it } from "vitest"

import {
  avisoDeContexto,
  contextoEsSospechoso,
  senalesDeContexto,
} from "@/lib/workouts/contexto-sospechoso"

/**
 * Los casos son SUYOS, sacados del histórico crudo de TrainingPeaks
 * (`historico-tp/{y2425,y2526}`), no inventados. Cada uno trae al lado el
 * contexto que `contextoDeEjecucion` saca hoy de él — que es lo que este
 * módulo tiene que juzgar.
 */
describe("senalesDeContexto — las dos señales, cada una por su lado", () => {
  it("sin contexto no hay nada que mirar: null, no un objeto de falsos", () => {
    expect(senalesDeContexto(null)).toBeNull()
    expect(senalesDeContexto("   ")).toBeNull()
    expect(senalesDeContexto(undefined)).toBeNull()
  })

  it("su bloque 21 sale LIMPIO: es el caso que la separación hace bien", () => {
    expect(senalesDeContexto("subiendo puerto")).toEqual({
      tragaMedida: false,
      quedaColgado: false,
    })
    expect(contextoEsSospechoso("subiendo puerto")).toBe(false)
    expect(avisoDeContexto("subiendo puerto")).toBeNull()
  })

  it("TRAGA MEDIDA cuando el contexto trae una zona: eso era serie, no prosa", () => {
    // Suyo: de `2X 4x100 tubo pa Z1 400 AL. 25 ESP-75 Z1 8x25/10" PN…` el
    // parser se lleva media sesión al bolsón del contexto.
    expect(senalesDeContexto('2X 4x100 tubo pa Z1 400 AL. 25 ESP-75 Z1')?.tragaMedida).toBe(true)
  })

  it("TRAGA MEDIDA también con cifras sueltas, sin zona", () => {
    expect(senalesDeContexto("bloque · 1º bloque · bloque · 4x2' Z5 2º bloque")?.tragaMedida).toBe(true)
  })

  it("QUEDA COLGADO cuando acaba en preposición suelta", () => {
    // `10x300 variando material en Z1` → «variando material en». La zona se
    // quedó en la serie y la frase se partió por la mitad.
    expect(senalesDeContexto("variando material en")?.quedaColgado).toBe(true)
  })

  it("QUEDA COLGADO también cuando EMPIEZA en palabra suelta", () => {
    expect(senalesDeContexto("de movilidad de cadera al terminar el rodaje")?.quedaColgado).toBe(true)
  })

  it("la puntuación y el separador `·` del parser no cuentan como palabra", () => {
    // Sin limpiar el paréntesis final, «(saltando el estimulo)» nunca podría
    // verse colgado ni limpio: la última "palabra" sería `estimulo)`.
    const s = senalesDeContexto("75Z2-150Z1. (saltando el estimulo)")
    expect(s?.quedaColgado).toBe(false)
    expect(s?.tragaMedida).toBe(true)
  })

  it("una palabra suya que es prosa de verdad no dispara nada", () => {
    // `14x200/20" variados` → «variados». Limpio.
    expect(senalesDeContexto("variados")).toEqual({ tragaMedida: false, quedaColgado: false })
  })

  it("la prosa corta sobre una serie corta NO es sospechosa — la señal que se cayó", () => {
    // Los 20 casos que solo cazaba «traga casi todo», y los 20 eran buenos.
    // Si alguien la reintroduce, estos tres se ponen rojos.
    for (const bueno of ["entreumbrales", "acompañando pedales", "controlado"])
      expect(contextoEsSospechoso(bueno)).toBe(false)
  })
})

describe("avisoDeContexto — dice QUÉ pasa y DÓNDE acaba, tuteándole", () => {
  it("nombra las señales que hay, no una frase genérica", () => {
    const aviso = avisoDeContexto("variando material en")
    expect(aviso).toContain("se corta a mitad de frase")
    // Nunca nombra la que NO se ha disparado.
    expect(aviso).not.toContain("trae medida")
  })

  it("cuando saltan las dos, las dice las dos", () => {
    const aviso = avisoDeContexto("6x100/15\". 1 prog Z2 1 · 50 Z6-50Z1 · 25Z7-25Z1 · de")
    expect(aviso).toContain("trae medida")
    expect(aviso).toContain("se corta a mitad de frase")
  })

  it("siempre dice dónde acaba: el aviso sin consecuencia se ignora", () => {
    expect(avisoDeContexto("variando material en")).toContain("le llega a tu atleta")
  })

  it("le habla de TÚ, como el resto de la pantalla", () => {
    expect(avisoDeContexto("de movilidad de cadera al terminar el rodaje")).toMatch(/\btu\b/)
  })
})
