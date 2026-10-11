import { describe, it, expect } from "vitest"

import {
  buildCitation,
  buildCitations,
  citationHref,
  citationVigenciaLabel,
  type Citation,
} from "@/lib/knowledge/citation"
import { chunkNormativeText } from "@/lib/knowledge/chunker"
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
    documentEdition: null,
    documentEffectiveOn: null,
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
      documentEdition: null,
      documentEffectiveOn: null,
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
      documentEdition: null,
      documentEffectiveOn: null,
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

describe("buildCitation — vigencia (edición + fecha de entrada en vigor)", () => {
  it("traslada edición y fecha de vigencia del chunk a la cita", () => {
    const c = buildCitation(
      chunk({ documentEdition: "Edición 2026", documentEffectiveOn: "2026-06-18" }),
    )
    expect(c.documentEdition).toBe("Edición 2026")
    expect(c.documentEffectiveOn).toBe("2026-06-18")
  })

  it("null cuando el documento no declara vigencia (caso de los 16 documentos existentes)", () => {
    const c = buildCitation(chunk({ documentEdition: null, documentEffectiveOn: null }))
    expect(c.documentEdition).toBeNull()
    expect(c.documentEffectiveOn).toBeNull()
  })
})

describe("citationVigenciaLabel", () => {
  it("combina edición y fecha cuando hay ambas", () => {
    const c = buildCitation(
      chunk({ documentEdition: "Edición 2026", documentEffectiveOn: "2026-06-18" }),
    )
    expect(citationVigenciaLabel(c)).toBe("Edición 2026 · vigente desde 18/6/2026")
  })

  it("solo edición cuando falta la fecha", () => {
    const c = buildCitation(chunk({ documentEdition: "Edición 2026", documentEffectiveOn: null }))
    expect(citationVigenciaLabel(c)).toBe("Edición 2026")
  })

  it("null cuando no hay ni edición ni fecha", () => {
    const c = buildCitation(chunk({ documentEdition: null, documentEffectiveOn: null }))
    expect(citationVigenciaLabel(c)).toBeNull()
  })
})

describe("buildCitation — texto normativo: la cita llega al ARTÍCULO, no solo al capítulo", () => {
  it("el heading de un chunk de chunkNormativeText produce un ancla que identifica el artículo", () => {
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS",
      "",
      "2.1. DEPORTISTAS",
      "",
      "Son deportistas los inscritos oficialmente en la prueba.",
      "",
      "2.2. RESPONSABILIDAD GENERAL",
      "",
      "a) hacer gala en todo momento de deportividad y juego limpio.",
    ].join("\n")

    const [, articulo22] = chunkNormativeText(reglamento)

    const c = buildCitation(
      chunk({
        heading: articulo22.heading,
        content: articulo22.content,
        documentEdition: "Edición 2026",
        documentEffectiveOn: "2026-06-18",
      }),
    )

    // El heading lleva capítulo Y artículo...
    expect(c.heading).toBe("2. CONDUCTA DE LOS DEPORTISTAS › 2.2. RESPONSABILIDAD GENERAL")
    // ...y el ancla real (la que usa citationHref para el deep-link) reduce a
    // un slug que contiene "2-2": la cita SALTA al artículo 2.2, no se queda
    // en "2. CONDUCTA DE LOS DEPORTISTAS" (el capítulo).
    expect(c.anchor).toContain("2-2")
    expect(citationHref(c)).toBe(`/knowledge/doc-1#${c.anchor}`)
    expect(citationHref(c)).toMatch(/#.*2-2/)
    // Y la cita puede decir de qué EDICIÓN habla, no solo de qué documento.
    expect(citationVigenciaLabel(c)).toContain("Edición 2026")
  })

  it("un artículo corto (el que hoy se borraría) también produce una cita con ancla propia", () => {
    const reglamento = [
      "2. CONDUCTA DE LOS DEPORTISTAS",
      "",
      "2.1. DEPORTISTAS",
      "",
      "Son deportistas los inscritos.", // 31 chars — bajo el umbral de los otros dos modos
    ].join("\n")

    const [articulo21] = chunkNormativeText(reglamento)
    const c = buildCitation(chunk({ heading: articulo21.heading, content: articulo21.content }))

    expect(c.anchor).toContain("2-1")
    expect(c.quote).toContain("Son deportistas los inscritos")
  })
})
