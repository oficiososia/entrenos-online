import { describe, it, expect } from "vitest"

import {
  routeLibraryAgent,
  wantsSwimBlock,
  wantsSeededFromWorkout,
  AGENT_META,
} from "@/lib/ai/agent-router"

/**
 * Solo probamos las ramas DETERMINISTAS (sin LLM). El único caso que llama a
 * gpt-5-nano es "menciona natación sin verbo de crear", que omitimos aquí.
 */
describe("routeLibraryAgent — heurísticas deterministas", () => {
  it("natación + intención de crear → natacion", async () => {
    expect(await routeLibraryAgent({ userText: "genérame una serie de natación Z4" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "crea un entreno de crol con palas" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "dame 8x100 c/1'45 en piscina" })).toBe("natacion")
  })

  it("disciplina activa natación + crear (sin otra disciplina) → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "hazme otra distinta", discipline: "natacion" }),
    ).toBe("natacion")
  })

  it("variar/trabajar un entreno por foco de natación → natacion", async () => {
    expect(await routeLibraryAgent({ userText: "trabaja la patada de este entreno" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "haz una variación con más técnica de brazada" })).toBe("natacion")
    expect(
      await routeLibraryAgent({ userText: "adapta el #123 para corregir la respiración" }),
    ).toBe("natacion")
  })

  it("crear pero de otra disciplina → biblioteca", async () => {
    expect(await routeLibraryAgent({ userText: "genera una familia de ciclismo Z3" })).toBe("biblioteca")
    expect(
      await routeLibraryAgent({ userText: "crea un entreno de carrera", discipline: "natacion" }),
    ).toBe("biblioteca")
  })

  it("sin natación y sin intención de crear → biblioteca", async () => {
    expect(await routeLibraryAgent({ userText: "¿qué es una escalera de peldaños?" })).toBe("biblioteca")
    expect(await routeLibraryAgent({ userText: "busca calentamientos de ciclismo" })).toBe("biblioteca")
    expect(await routeLibraryAgent({ userText: "" })).toBe("biblioteca")
  })

  it("pedir una PIEZA suelta de natación (calentamiento, técnica...) → natacion", async () => {
    expect(await routeLibraryAgent({ userText: "genérame un calentamiento" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "crea una serie de técnica de respiración" })).toBe("natacion")
    expect(await routeLibraryAgent({ userText: "hazme un cooldown" })).toBe("natacion")
  })

  it("una pieza de OTRA disciplina no se enruta a natacion", async () => {
    expect(await routeLibraryAgent({ userText: "genera un calentamiento de ciclismo" })).toBe("biblioteca")
  })

  it("el registro tiene nombres legibles", () => {
    expect(AGENT_META.natacion.name).toBe("Agente Natación")
    expect(AGENT_META.biblioteca.name).toBe("Agente Biblioteca")
  })
})

describe("wantsSwimBlock — bloque (pieza) vs sesión completa", () => {
  it("detecta piezas sueltas como bloque", () => {
    expect(wantsSwimBlock("genérame un calentamiento")).toBe(true)
    expect(wantsSwimBlock("una serie de técnica con snorkel")).toBe(true)
    expect(wantsSwimBlock("un bloque de patada")).toBe(true)
    expect(wantsSwimBlock("un cooldown enfocado a respiración")).toBe(true)
  })

  it("una sesión/entreno completo NO es bloque", () => {
    expect(wantsSwimBlock("genérame una sesión completa de natación")).toBe(false)
    expect(wantsSwimBlock("crea un entreno de natación")).toBe(false)
    // Aunque mencione 'serie principal', si pide la sesión entera no es bloque.
    expect(wantsSwimBlock("una sesión con una serie principal de Z4")).toBe(false)
  })

  it("texto vacío o sin pieza → false", () => {
    expect(wantsSwimBlock("")).toBe(false)
    expect(wantsSwimBlock("8x100 Z4")).toBe(false)
  })
})

describe("wantsSeededFromWorkout — PARTIR DE (plantilla) vs MODIFICAR (vary)", () => {
  it("partir de / basado en / como este → true (generación sembrada)", () => {
    expect(wantsSeededFromWorkout("haz uno parecido a este pero en Z4")).toBe(true)
    expect(wantsSeededFromWorkout("genera uno basado en este entreno")).toBe(true)
    expect(wantsSeededFromWorkout("crea otro como este para nivel 8")).toBe(true)
    expect(wantsSeededFromWorkout("usa este de plantilla para una serie nueva")).toBe(true)
    expect(wantsSeededFromWorkout("hazme uno en la línea de este")).toBe(true)
    expect(wantsSeededFromWorkout("uno similar a este pero más corto")).toBe(true)
  })

  it("modifica/mejora/varía este → false (es vary, preserva el original)", () => {
    expect(wantsSeededFromWorkout("modifica este entreno con palas")).toBe(false)
    expect(wantsSeededFromWorkout("mejora este cooldown")).toBe(false)
    expect(wantsSeededFromWorkout("varía este enfocado a respiración")).toBe(false)
    expect(wantsSeededFromWorkout("ajústalo para nivel 3")).toBe(false)
    expect(wantsSeededFromWorkout("adapta este a 50m")).toBe(false)
  })

  it("pedir explícitamente uno NUEVO gana a 'modifica' → siembra", () => {
    expect(
      wantsSeededFromWorkout("modifica este pero quiero uno nuevo independiente"),
    ).toBe(true)
    expect(wantsSeededFromWorkout("a partir de este hazme otro distinto")).toBe(true)
  })

  it("texto vacío o neutro → false", () => {
    expect(wantsSeededFromWorkout("")).toBe(false)
    expect(wantsSeededFromWorkout("genérame una serie de Z4")).toBe(false)
  })
})

describe("routeLibraryAgent — PARTIR DE un entreno de natación enruta a natacion", () => {
  it("'haz uno parecido a este de crol' → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "haz uno parecido a este de crol", discipline: "natacion" }),
    ).toBe("natacion")
  })

  it("'basado en este, otra serie de natación en Z5' → natacion", async () => {
    expect(
      await routeLibraryAgent({ userText: "basado en este, otra serie de natación en Z5" }),
    ).toBe("natacion")
  })
})
