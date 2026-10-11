/**
 * Convierte los fragmentos del RAG (`KnowledgeChunk`) en citas verificables: frase recortada, título,
 * ancla al heading y deep link al documento (`buildCitation`, `buildCitations`, `citationHref`).
 * Lo llaman app/api/chat/route.ts, lib/ai/catalog-generators.ts y app/(app)/knowledge/knowledge-client.tsx.
 * Es puro (sin server-only) para poder usarlo también desde componentes de cliente.
 */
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
  /** Edición/versión del documento fuente ("Edición 2026"). NULL = sin dato — la respuesta no puede precisar de qué edición habla. */
  documentEdition: string | null
  /** Fecha desde la que el CONTENIDO del documento fuente está vigente (YYYY-MM-DD). NULL = sin dato. */
  documentEffectiveOn: string | null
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
    documentEdition: chunk.documentEdition,
    documentEffectiveOn: chunk.documentEffectiveOn,
  }
}

/**
 * Etiqueta legible de vigencia ("Edición 2026 · vigente desde 18/06/2026")
 * para que una cita pueda decir de qué edición habla en vez de solo nombrar
 * el documento. `null` cuando NINGUNO de los dos datos está declarado (no
 * cuando falta solo uno: con edición sin fecha, o fecha sin edición,
 * igualmente informa).
 *
 * Tipada con `Pick` (no `Citation` completo) a propósito: la usa también la
 * ficha de lectura del documento (`app/(app)/knowledge/[id]/page.tsx`) y la
 * tarjeta del listado (`knowledge-client.tsx`), que tienen la fila cruda de
 * `knowledge_documents` y no un `Citation` armado — un objeto con solo estos
 * dos campos ya es válido, sin construir una cita completa para formatear dos
 * cadenas.
 */
export function citationVigenciaLabel(
  c: Pick<Citation, "documentEdition" | "documentEffectiveOn">,
): string | null {
  const parts: string[] = []
  if (c.documentEdition) parts.push(c.documentEdition)
  if (c.documentEffectiveOn) {
    // Fecha ISO (YYYY-MM-DD) tal como la devuelve la columna `date` de
    // Postgres -> formato es-ES para lectura humana. new Date("YYYY-MM-DD")
    // se interpreta en UTC medianoche; toLocaleDateString con timeZone: "UTC"
    // evita que el desfase horario local la muestre como el día anterior.
    const legible = new Date(c.documentEffectiveOn).toLocaleDateString("es-ES", {
      timeZone: "UTC",
    })
    parts.push(`vigente desde ${legible}`)
  }
  return parts.length > 0 ? parts.join(" · ") : null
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
