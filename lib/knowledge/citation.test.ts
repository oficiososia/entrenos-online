import { describe, it, expect } from "vitest"

import {
  buildCitation,
  buildCitations,
  citationHref,
  type Citation,
} from "@/lib/knowledge/citation"
import type { KnowledgeChunk } from "@/lib/knowledge/search"

function chunk(overrides: Partial<KnowledgeChunk> = {}): KnowledgeChunk {
  return {
    id: "c1",
    documentId: "doc-1",
    documentTitle: "Periodización de natación",
    content: "Contenido corto.",
    heading: "Fase de base",
    category: "metodologia",
    methodologyCode: null,
    sportCode: null,
    similarity: 0.5,
    ...overrides,
  }
}

describe("buildCitation — recorte de la frase", () => {
  it("no recorta ni añade elipsis si la frase cabe", () => {
    const c = buildCitation(chunk({ content: "  Frase corta y completa.  " }))
    expect(c.quote).toBe("Frase corta y completa.")
    expect(c.quote.endsWith("…")).toBe(false)
  })

  it("recorta a ~280 caracteres y añade elipsis", () => {
    const long = "palabra ".repeat(60).trim() // ~480 chars
    const c = buildCitation(chunk({ content: long }))
    expect(c.quote.length).toBeLessThanOrEqual(281)
    expect(c.quote.endsWith("…")).toBe(true)
    // No debe cortar a media palabra: la última palabra ha de estar completa.
    expect(c.quote.slice(0, -1).trim().endsWith("palabra")).toBe(true)
  })

  it("prefiere cortar en final de frase cuando hay uno razonable", () => {
    const text =
      "Primera frase deliberadamente larga para superar de sobra el umbral mínimo del sesenta por ciento del tope total y así caer justo en un final de frase limpio antes del corte. " +
      "Segunda frase que ya no entra porque excede los doscientos ochenta caracteres del tope total establecido aquí mismo para esta prueba concreta y así."
    const c = buildCitation(chunk({ content: text }))
    expect(c.quote.endsWith(".…")).toBe(true)
  })
})

describe("buildCitation — ancla desde el heading", () => {
  it("deriva el ancla del heading", () => {
    const c = buildCitation(chunk({ heading: "Fase de Base" }))
    expect(c.anchor).toBe("fase-de-base")
  })

  it("ancla vacía cuando no hay heading", () => {
    const c = buildCitation(chunk({ heading: null }))
    expect(c.anchor).toBe("")
  })
})

describe("citationHref", () => {
  it("incluye el ancla cuando la hay", () => {
    const c: Citation = {
      documentId: "doc-42",
      documentTitle: "T",
      heading: "Fase de base",
      quote: "q",
      anchor: "fase-de-base",
      similarity: 0.5,
    }
    expect(citationHref(c)).toBe("/knowledge/doc-42#fase-de-base")
  })

  it("sin ancla, sin hash", () => {
    const c: Citation = {
      documentId: "doc-42",
      documentTitle: "T",
      heading: null,
      quote: "q",
      anchor: "",
      similarity: 0.5,
    }
    expect(citationHref(c)).toBe("/knowledge/doc-42")
  })
})

describe("buildCitations — dedupe", () => {
  it("deduplica por documentId+anchor quedándose con la mayor similitud", () => {
    const cites = buildCitations([
      chunk({ id: "a", documentId: "doc-1", heading: "Base", similarity: 0.4 }),
      chunk({ id: "b", documentId: "doc-1", heading: "Base", similarity: 0.9 }),
      chunk({ id: "c", documentId: "doc-2", heading: "Pico", similarity: 0.6 }),
    ])
    expect(cites).toHaveLength(2)
    expect(cites[0].documentId).toBe("doc-1")
    expect(cites[0].similarity).toBe(0.9)
    expect(cites[1].documentId).toBe("doc-2")
  })

  it("distingue mismo documento con distinto heading (distinto destino)", () => {
    const cites = buildCitations([
      chunk({ id: "a", documentId: "doc-1", heading: "Base" }),
      chunk({ id: "b", documentId: "doc-1", heading: "Pico" }),
    ])
    expect(cites).toHaveLength(2)
  })

  it("preserva el orden de primera aparición", () => {
    const cites = buildCitations([
      chunk({ id: "a", documentId: "doc-2", heading: "Pico", similarity: 0.5 }),
      chunk({ id: "b", documentId: "doc-1", heading: "Base", similarity: 0.5 }),
      chunk({ id: "c", documentId: "doc-2", heading: "Pico", similarity: 0.99 }),
    ])
    expect(cites.map((c) => c.documentId)).toEqual(["doc-2", "doc-1"])
  })
})
