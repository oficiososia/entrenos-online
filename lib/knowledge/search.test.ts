import { describe, it, expect, vi, beforeEach } from "vitest"

const embedTextMock = vi.fn()
vi.mock("./embedder", () => ({
  embedText: (...args: unknown[]) => embedTextMock(...args),
}))

const rpcMock = vi.fn()
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: rpcMock })),
}))

import { searchKnowledge } from "./search"

describe("searchKnowledge — resolución de metodología en la frontera del RAG", () => {
  beforeEach(() => {
    embedTextMock.mockReset()
    embedTextMock.mockResolvedValue([0.1, 0.2, 0.3])
    rpcMock.mockReset()
    rpcMock.mockResolvedValue({ data: [], error: null })
  })

  it("sin methodology -> filtra por null, sin warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await searchKnowledge("consulta")
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_methodology: null }),
    )
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it("código canónico ya válido se pasa TAL CUAL al RPC", async () => {
    await searchKnowledge("consulta", { methodology: "polarized_80_20" })
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_methodology: "polarized_80_20" }),
    )
  })

  it("nombre en español ('polarizada') se resuelve al código canónico ANTES de filtrar", async () => {
    await searchKnowledge("consulta", { methodology: "polarizada" })
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_methodology: "polarized_80_20" }),
    )
  })

  it("alias con tilde y mayúsculas ('Clásica') también resuelve (linear_matveyev)", async () => {
    await searchKnowledge("consulta", { methodology: "Clásica" })
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_methodology: "linear_matveyev" }),
    )
  })

  it("methodology no vacía que NO resuelve -> filtra por null (agnóstico) y deja un warning (no es silencio total)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await searchKnowledge("consulta", { methodology: "una-metodologia-que-no-existe" })
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_methodology: null }),
    )
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("una-metodologia-que-no-existe")
    warn.mockRestore()
  })

  it("methodology vacía ('') no dispara warning (equivale a 'sin metodología')", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    await searchKnowledge("consulta", { methodology: "" })
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_methodology: null }),
    )
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it("category y sport siguen pasando sin cambios (no se toca su comportamiento)", async () => {
    await searchKnowledge("consulta", { category: "zonas", sport: "swimming" })
    expect(rpcMock).toHaveBeenCalledWith(
      "match_knowledge_chunks",
      expect.objectContaining({ filter_category: "zonas", filter_sport: "swimming" }),
    )
  })

  it("regresión: RPC con error devuelve [] (comportamiento previo intacto)", async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: "boom" } })
    const result = await searchKnowledge("consulta")
    expect(result).toEqual([])
  })

  it("regresión: mapea las filas del RPC a KnowledgeChunk", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          id: "c1",
          document_id: "d1",
          document_title: "Doc",
          content: "Contenido",
          heading: "Sección",
          category: "periodizacion",
          methodology_code: "cejuela",
          sport_code: "swimming",
          similarity: 0.42,
        },
      ],
      error: null,
    })
    const result = await searchKnowledge("consulta", { methodology: "cejuela" })
    expect(result).toEqual([
      {
        id: "c1",
        documentId: "d1",
        documentTitle: "Doc",
        content: "Contenido",
        heading: "Sección",
        category: "periodizacion",
        methodologyCode: "cejuela",
        sportCode: "swimming",
        similarity: 0.42,
        // La fila del RPC no traía document_edition/document_effective_on
        // (documento sin vigencia declarada, el caso de los 16 existentes):
        // el mapeo debe degradar a null, no a undefined ni reventar.
        documentEdition: null,
        documentEffectiveOn: null,
      },
    ])
  })

  it("mapea edición y fecha de vigencia del documento cuando el RPC las trae", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          id: "c1",
          document_id: "d1",
          document_title: "Reglamento de Competiciones FETRI",
          content: "Contenido",
          heading: "2. CONDUCTA DE LOS DEPORTISTAS › 2.1. DEPORTISTAS",
          category: "general",
          methodology_code: null,
          sport_code: "triathlon",
          similarity: 0.55,
          document_edition: "Edición 2026",
          document_effective_on: "2026-06-18",
        },
      ],
      error: null,
    })
    const [chunk] = await searchKnowledge("bloqueo en carrera")
    expect(chunk.documentEdition).toBe("Edición 2026")
    expect(chunk.documentEffectiveOn).toBe("2026-06-18")
  })
})
