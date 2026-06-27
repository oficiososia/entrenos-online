import { describe, it, expect } from "vitest"

import { routeLibraryAgent, AGENT_META } from "@/lib/ai/agent-router"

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

  it("el registro tiene nombres legibles", () => {
    expect(AGENT_META.natacion.name).toBe("Agente Natación")
    expect(AGENT_META.biblioteca.name).toBe("Agente Biblioteca")
  })
})
