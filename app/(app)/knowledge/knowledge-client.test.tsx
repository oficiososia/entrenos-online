// @vitest-environment jsdom

/**
 * La lista de la base de conocimiento deja LEER cada documento. Existía la
 * página de lectura (`/knowledge/[id]`, la que abren las citas del copiloto)
 * pero desde la lista solo se llegaba al editor: para leer un documento había
 * que abrirlo para editarlo. Y los dos botones de icono solo tenían `title`,
 * que en un iPad no se ve nunca (barrido funcional del 13-oct).
 */

import * as React from "react"
import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("./knowledge-actions", () => ({ deleteDocumentAction: vi.fn(), getDocumentsAction: vi.fn() }))
vi.mock("./import-book-dialog", () => ({ ImportBookDialog: () => null }))

import { KnowledgeClient } from "./knowledge-client"

const DOC = {
  id: "doc-1",
  title: "Metodología Cejuela",
  category: "periodizacion",
  source: "Cejuela 2019",
  methodology_code: null,
  sport_code: null,
  chunk_count: 3,
  updated_at: "2026-08-21T10:00:00Z",
  created_at: "2026-08-21T10:00:00Z",
  edition: null,
  effective_date: null,
} as unknown as React.ComponentProps<typeof KnowledgeClient>["initialDocuments"][number]

describe("KnowledgeClient", () => {
  it("el título de cada documento enlaza a su página de lectura", () => {
    render(<KnowledgeClient initialDocuments={[DOC]} />)
    const enlace = screen.getByRole("link", { name: /Metodología Cejuela/ })
    expect(enlace.getAttribute("href")).toBe("/knowledge/doc-1")
  })

  it("los botones de icono tienen nombre accesible (no solo title)", () => {
    render(<KnowledgeClient initialDocuments={[DOC]} />)
    expect(screen.getByRole("button", { name: /Editar «Metodología Cejuela»/ })).toBeTruthy()
    expect(screen.getByRole("button", { name: /Eliminar «Metodología Cejuela»/ })).toBeTruthy()
  })
})
