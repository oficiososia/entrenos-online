/**
 * Splits a Markdown document into semantic chunks for RAG indexing.
 * Splits on H2 (##) and H3 (###) headings, preserving the heading as context.
 * Chunks are approximately 600-800 tokens (estimated as ~4 chars/token).
 */

export interface DocumentChunk {
  content: string
  heading: string | null
  chunkIndex: number
}

const MAX_CHUNK_CHARS = 2400 // ~600 tokens at 4 chars/token
const OVERLAP_CHARS = 200   // ~50 tokens overlap

/**
 * Límite duro por chunk para documentos largos/libros. Más generoso que el
 * editor corto (2400) porque un capítulo de libro tiene secciones densas: un
 * chunk demasiado fino pierde contexto y dispara el nº de embeddings. ~750
 * tokens a 4 chars/token deja margen holgado bajo el límite de 8191 tokens del
 * modelo text-embedding-3-small. */
const BOOK_MAX_CHUNK_CHARS = 3000
const BOOK_OVERLAP_CHARS = 250

/**
 * Split markdown into chunks by H2/H3 sections.
 */
export function chunkMarkdown(markdown: string): DocumentChunk[] {
  const lines = markdown.split('\n')
  const sections: { heading: string | null; content: string }[] = []

  let currentHeading: string | null = null
  let currentLines: string[] = []

  for (const line of lines) {
    const h2Match = line.match(/^##\s+(.+)/)
    const h3Match = line.match(/^###\s+(.+)/)

    if (h2Match || h3Match) {
      if (currentLines.length > 0) {
        sections.push({
          heading: currentHeading,
          content: currentLines.join('\n').trim(),
        })
      }
      currentHeading = (h2Match ?? h3Match)![1]
      currentLines = []
    } else {
      currentLines.push(line)
    }
  }

  // Push the last section
  if (currentLines.length > 0) {
    sections.push({
      heading: currentHeading,
      content: currentLines.join('\n').trim(),
    })
  }

  // Split oversized sections and build final chunks
  const chunks: DocumentChunk[] = []
  let chunkIndex = 0

  for (const section of sections) {
    if (!section.content || section.content.length < 50) continue

    if (section.content.length <= MAX_CHUNK_CHARS) {
      chunks.push({
        content: section.heading
          ? `${section.heading}\n\n${section.content}`
          : section.content,
        heading: section.heading,
        chunkIndex: chunkIndex++,
      })
    } else {
      // Split large section into sub-chunks with overlap
      let start = 0
      while (start < section.content.length) {
        const end = Math.min(start + MAX_CHUNK_CHARS, section.content.length)
        const chunkContent = section.content.slice(start, end)
        chunks.push({
          content: section.heading
            ? `${section.heading}\n\n${chunkContent}`
            : chunkContent,
          heading: section.heading,
          chunkIndex: chunkIndex++,
        })
        if (end >= section.content.length) break
        start = end - OVERLAP_CHARS
      }
    }
  }

  return chunks
}

/**
 * Trocea un documento LARGO (un libro o capítulo completo) en chunks robustos
 * para indexación RAG.
 *
 * A diferencia de {@link chunkMarkdown} (pensado para notas cortas del editor),
 * aquí:
 *  - Se respeta la jerarquía de encabezados H1/H2/H3. El `heading` de cada
 *    chunk acumula la ruta ("Capítulo 3 › Umbral › Test de 30'") para que las
 *    citas y anclas conserven el contexto del libro, no solo el subtítulo local.
 *  - Las secciones muy largas se subdividen por tamaño con un solape pequeño,
 *    intentando cortar en frontera de párrafo (doble salto de línea) para no
 *    partir frases por la mitad.
 *  - Se ignoran secciones triviales (< 50 chars) para no generar ruido.
 *
 * El texto de cada chunk arranca con el heading acumulado (igual que
 * `chunkMarkdown`), de modo que el pipeline de embeddings y las citas siguen
 * funcionando sin cambios.
 */
export function chunkLongDocument(
  markdown: string,
  opts: { maxChars?: number; overlapChars?: number } = {},
): DocumentChunk[] {
  const maxChars = opts.maxChars ?? BOOK_MAX_CHUNK_CHARS
  const overlapChars = opts.overlapChars ?? BOOK_OVERLAP_CHARS

  const lines = markdown.split('\n')
  const sections: { heading: string | null; content: string }[] = []

  // Ruta de encabezados activa por nivel (índice 0=H1, 1=H2, 2=H3).
  const headingStack: (string | null)[] = [null, null, null]
  let currentLines: string[] = []

  const composeHeading = (): string | null => {
    const parts = headingStack.filter((h): h is string => Boolean(h))
    return parts.length > 0 ? parts.join(' › ') : null
  }

  let activeHeading = composeHeading()

  const flush = () => {
    if (currentLines.length > 0) {
      sections.push({
        heading: activeHeading,
        content: currentLines.join('\n').trim(),
      })
      currentLines = []
    }
  }

  for (const line of lines) {
    const h1Match = line.match(/^#\s+(.+)/)
    const h2Match = line.match(/^##\s+(.+)/)
    const h3Match = line.match(/^###\s+(.+)/)

    if (h1Match || h2Match || h3Match) {
      flush()
      if (h1Match) {
        headingStack[0] = h1Match[1].trim()
        headingStack[1] = null
        headingStack[2] = null
      } else if (h2Match) {
        headingStack[1] = h2Match[1].trim()
        headingStack[2] = null
      } else if (h3Match) {
        headingStack[2] = h3Match[1].trim()
      }
      activeHeading = composeHeading()
    } else {
      currentLines.push(line)
    }
  }
  flush()

  const chunks: DocumentChunk[] = []
  let chunkIndex = 0

  const push = (heading: string | null, body: string) => {
    chunks.push({
      content: heading ? `${heading}\n\n${body}` : body,
      heading,
      chunkIndex: chunkIndex++,
    })
  }

  for (const section of sections) {
    if (!section.content || section.content.length < 50) continue

    if (section.content.length <= maxChars) {
      push(section.heading, section.content)
      continue
    }

    // Sección larga: subdividir por tamaño, cortando en frontera de párrafo
    // cuando sea posible para no partir frases.
    let start = 0
    while (start < section.content.length) {
      let end = Math.min(start + maxChars, section.content.length)

      if (end < section.content.length) {
        // Busca el último doble salto de línea dentro de la ventana (frontera
        // de párrafo). Solo lo usa si cae en la segunda mitad del chunk, para
        // no producir trozos demasiado pequeños.
        const window = section.content.slice(start, end)
        const paraBreak = window.lastIndexOf('\n\n')
        if (paraBreak > maxChars / 2) {
          end = start + paraBreak
        }
      }

      const body = section.content.slice(start, end).trim()
      if (body.length >= 50) push(section.heading, body)

      if (end >= section.content.length) break
      start = Math.max(end - overlapChars, start + 1)
    }
  }

  return chunks
}
