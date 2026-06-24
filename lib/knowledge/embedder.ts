import { embed, embedMany } from 'ai'
import { openai } from '@ai-sdk/openai'

// text-embedding-3-small returns 1536 dimensions by default
const embeddingModel = openai.embedding('text-embedding-3-small')

export async function embedText(text: string): Promise<number[]> {
  const { embedding } = await embed({
    model: embeddingModel,
    value: text,
  })
  return embedding
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []
  const BATCH_SIZE = 100
  const allEmbeddings: number[][] = []
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE)
    const { embeddings } = await embedMany({
      model: embeddingModel,
      values: batch,
    })
    allEmbeddings.push(...embeddings)
  }
  return allEmbeddings
}
