import { createClient } from '@/lib/supabase/server'
import { embedText } from './embedder'

export interface KnowledgeChunk {
  id: string
  documentId: string
  documentTitle: string
  content: string
  heading: string | null
  category: string
  methodologyCode: string | null
  sportCode: string | null
  similarity: number
}

export interface SearchOptions {
  matchThreshold?: number
  matchCount?: number
  category?: string
  /** Código de la metodología activa del atleta. Cuando se pasa, la búsqueda
   * devuelve solo chunks agnósticos (methodology_code IS NULL) y chunks
   * específicos de esa metodología. NUNCA mezcla doctrina de otras
   * metodologías. Déjalo sin valor para búsquedas de fisiología general. */
  methodology?: string | null
  /** Código del deporte activo del atleta (triathlon|running|cycling|swimming|
   * duathlon). Cuando se pasa, la búsqueda devuelve solo chunks transversales
   * (sport_code IS NULL) y chunks específicos de ese deporte. NUNCA mezcla
   * doctrina de otros deportes. Déjalo sin valor para conocimiento transversal
   * que aplica a cualquier deporte. */
  sport?: string | null
}

/**
 * Default similarity threshold for RAG recall.
 * text-embedding-3-small produces cosine similarities in the 0.35-0.70 range
 * for semantically related content in Spanish triathlon methodology docs.
 * Empirically calibrated: threshold 0.65 missed 5/8 queries (similarity
 * peaked at 41-65%); 0.35 recovers all relevant docs without excessive noise.
 */
export const DEFAULT_MATCH_THRESHOLD = 0.35

/**
 * Default number of chunks to retrieve per query.
 * Increased from 5 to 6 to capture more context when chunks are short.
 */
export const DEFAULT_MATCH_COUNT = 6

export async function searchKnowledge(
  query: string,
  options: SearchOptions = {}
): Promise<KnowledgeChunk[]> {
  const {
    matchThreshold = DEFAULT_MATCH_THRESHOLD,
    matchCount = DEFAULT_MATCH_COUNT,
    category,
    methodology,
    sport,
  } = options

  const queryEmbedding = await embedText(query)

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('match_knowledge_chunks', {
    query_embedding: queryEmbedding,
    match_threshold: matchThreshold,
    match_count: matchCount,
    filter_category: category ?? null,
    filter_methodology: methodology ?? null,
    filter_sport: sport ?? null,
  })

  if (error) {
    console.error('[searchKnowledge] Error:', error)
    return []
  }

  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    documentId: row.document_id as string,
    documentTitle: row.document_title as string,
    content: row.content as string,
    heading: row.heading as string | null,
    category: row.category as string,
    methodologyCode: (row.methodology_code as string | null) ?? null,
    sportCode: (row.sport_code as string | null) ?? null,
    similarity: row.similarity as number,
  }))
}
