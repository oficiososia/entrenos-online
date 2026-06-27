import { headingToAnchor } from "@/lib/knowledge/slug"
import type { KnowledgeChunk } from "@/lib/knowledge/search"

/**
 * Cita verificable construida a partir de un chunk del RAG. Lleva lo justo
 * para pintar una cita clicable en el chat: la frase verbatim (recortada),
 * el título de la fuente y el deep link al documento (con ancla al heading
 * cuando lo hay).
 */
export interface Citation {
  documentId: string
  documentTitle: string
  heading: string | null
  quote: string
  anchor: string
  similarity: number
}

/** Longitud objetivo de la frase citada antes de recortar con elipsis. */
const QUOTE_MAX_LEN = 280

/**
 * Recorta el texto a ~QUOTE_MAX_LEN caracteres respetando un límite de frase
 * o, en su defecto, de palabra. Añade elipsis solo si de verdad se cortó algo.
 */
function truncateQuote(text: string): string {
  const trimmed = text.trim()
  if (trimmed.length <= QUOTE_MAX_LEN) return trimmed

  const slice = trimmed.slice(0, QUOTE_MAX_LEN)

  // Preferimos cortar en el último final de frase (. ! ?) dentro del slice,
  // siempre que no quede demasiado corto (evita citas de dos palabras).
  const sentenceEnd = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
  )
  if (sentenceEnd >= QUOTE_MAX_LEN * 0.6) {
    return slice.slice(0, sentenceEnd + 1).trim() + "…"
  }

  // Si no hay un buen final de frase, cortamos en la última palabra completa.
  const wordEnd = slice.lastIndexOf(" ")
  const base = wordEnd > 0 ? slice.slice(0, wordEnd) : slice
  return base.trim() + "…"
}

/** Construye una cita a partir de un único chunk del RAG. */
export function buildCitation(chunk: KnowledgeChunk): Citation {
  return {
    documentId: chunk.documentId,
    documentTitle: chunk.documentTitle,
    heading: chunk.heading,
    quote: truncateQuote(chunk.content),
    anchor: chunk.heading ? headingToAnchor(chunk.heading) : "",
    similarity: chunk.similarity,
  }
}

/** Deep link a la página de lectura del documento, con ancla al heading si la hay. */
export function citationHref(c: Citation): string {
  return `/knowledge/${c.documentId}${c.anchor ? "#" + c.anchor : ""}`
}

/**
 * Construye citas a partir de varios chunks, deduplicando por
 * documentId+anchor (es decir, por destino del enlace) y quedándose con la de
 * mayor similitud. Preserva el orden de primera aparición.
 */
export function buildCitations(chunks: KnowledgeChunk[]): Citation[] {
  const byKey = new Map<string, Citation>()
  const order: string[] = []

  for (const chunk of chunks) {
    const citation = buildCitation(chunk)
    const key = `${citation.documentId}#${citation.anchor}`
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, citation)
      order.push(key)
    } else if (citation.similarity > existing.similarity) {
      // Mismo destino: nos quedamos con la cita más relevante, sin reordenar.
      byKey.set(key, citation)
    }
  }

  return order.map((key) => byKey.get(key)!)
}
