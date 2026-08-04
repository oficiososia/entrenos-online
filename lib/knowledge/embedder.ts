import { embed, embedMany } from 'ai'
import { openai } from '@ai-sdk/openai'

import { recordAiUsage } from '@/lib/ai/usage-recorder'

// text-embedding-3-small returns 1536 dimensions by default
const embeddingModel = openai.embedding('text-embedding-3-small')

export async function embedText(text: string): Promise<number[]> {
  const { embedding, usage } = await embed({
    model: embeddingModel,
    value: text,
  })
  await recordAiUsage({ task: 'embedding', usage })
  return embedding
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []
  const BATCH_SIZE = 100
  const allEmbeddings: number[][] = []
  // Los tokens se ACUMULAN y se registran una sola vez al final: una ingesta
  // de 50 tandas debe dejar una fila en `ai_usage`, no cincuenta.
  let totalTokens = 0
  let batches = 0
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE)
    const { embeddings, usage } = await embedMany({
      model: embeddingModel,
      values: batch,
    })
    totalTokens += usage?.tokens ?? 0
    batches += 1
    allEmbeddings.push(...embeddings)
  }
  await recordAiUsage({
    task: 'embedding',
    usage: { tokens: totalTokens },
    metadata: { batches, texts: texts.length },
  })
  return allEmbeddings
}
