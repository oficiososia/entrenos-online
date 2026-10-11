/**
 * Embeddings del RAG con un modelo de OpenAI (`embedText`, `embedBatch`), con timeout propio y registro de uso.
 * Lo llaman lib/knowledge/search.ts (consulta), lib/knowledge/ingest.ts y app/(app)/knowledge/knowledge-actions.ts (indexado).
 */
import { embed, embedMany } from 'ai'
import { openai } from '@ai-sdk/openai'

import { recordAiUsage } from '@/lib/ai/usage-recorder'

// text-embedding-3-small returns 1536 dimensions by default
const embeddingModel = openai.embedding('text-embedding-3-small')

/**
 * Cota dura de latencia (anti-cuelgue): esta llamada no traía NINGÚN timeout ni
 * abortSignal, a diferencia del resto de llamadas al modelo en el proyecto
 * (swim-generator.ts `SWIM_MODEL_TIMEOUT_MS`). Es la que de verdad puede colgar
 * `searchKnowledge` (y con ella `search_knowledge` y el RAG de
 * `generate_swim_technique_block`) para SIEMPRE si el proveedor se queda
 * colgado: se llama ANTES de cualquier otra protección de tiempo del generador
 * y con reintentos por defecto del SDK (2) sin capar. Un embedding es pequeño y
 * rápido (normalmente <2 s): 20 s es generoso y falla rápido en vez de dejar la
 * conversación "ejecutando" sin límite.
 */
const EMBED_TIMEOUT_MS = 20_000

export async function embedText(text: string): Promise<number[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), EMBED_TIMEOUT_MS)
  try {
    const { embedding, usage } = await embed({
      model: embeddingModel,
      value: text,
      abortSignal: controller.signal,
      maxRetries: 1,
    })
    await recordAiUsage({ task: 'embedding', usage })
    return embedding
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(
        `El embedding superó el presupuesto de ${EMBED_TIMEOUT_MS / 1000} s y se abortó (evita colgar la búsqueda).`,
      )
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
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
