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
