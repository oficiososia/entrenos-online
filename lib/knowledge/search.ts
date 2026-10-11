/**
 * Búsqueda semántica en la base de conocimiento (`searchKnowledge`): embebe la consulta, filtra por categoría,
 * deporte y metodología (resuelta con resolveMethodologyCode) y devuelve `KnowledgeChunk` ordenados por similitud.
 * Lo llaman lib/ai/knowledge-tools.ts, lib/ai/catalog-generators.ts, lib/ai/cell-matrix-generator.ts y app/api/ai/generate-week-v2/route.ts.
 */
import { createClient } from '@/lib/supabase/server'
import { embedText } from './embedder'
import { resolveMethodologyCode } from '@/lib/methodologies/resolve-methodology-code'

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
  /** Edición/versión del documento fuente ("Edición 2026"). NULL = sin dato (ver knowledge_documents.edition). */
  documentEdition: string | null
  /** Fecha desde la que el CONTENIDO del documento fuente está vigente (YYYY-MM-DD). NULL = sin dato (ver knowledge_documents.effective_on). */
  documentEffectiveOn: string | null
}

export interface SearchOptions {
  matchThreshold?: number
  matchCount?: number
  category?: string
  /** Código O NOMBRE (español, alias) de la metodología activa del atleta —
   * p.ej. "polarized_80_20" o "polarizada"—. Se resuelve al código canónico
   * vía `resolveMethodologyCode` ANTES de filtrar (frontera única del RAG,
   * ver más abajo en `searchKnowledge`): un nombre en español o un alias
   * conocido ancla el filtro igual que el código exacto. Cuando resuelve, la
   * búsqueda devuelve solo chunks agnósticos (methodology_code IS NULL) y
   * chunks específicos de esa metodología. NUNCA mezcla doctrina de otras
   * metodologías. Si el string no resuelve a ningún código conocido, NO
   * filtra por metodología (degrada a agnóstico) y deja un warning en
   * consola — nunca en silencio total. Déjalo sin valor para búsquedas de
   * fisiología general. */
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

  // Frontera ÚNICA de resolución de metodología: cualquier caller (tool de
  // chat, swim-generator, catalog-generators...) puede pasar el nombre en
  // español ("polarizada"), un código canónico, o nada — aquí SIEMPRE se
  // resuelve antes de filtrar. Sin esto, un string que no coincide LITERAL
  // con la BD degradaba la búsqueda a solo conocimiento agnóstico EN
  // SILENCIO (bug diagnosticado; ver lib/methodologies/resolve-methodology-code.ts).
  // Si el coach SÍ escribió algo (methodology no vacío) pero no resuelve a
  // ningún código conocido, no es un "sin metodología" deliberado: dejamos
  // rastro con un warning para que no sea un silencio total, aunque la
  // búsqueda continúa (transversal/agnóstica, igual que si no se hubiera
  // pasado nada).
  const resolvedMethodology = resolveMethodologyCode(methodology)
  if (methodology && !resolvedMethodology) {
    console.warn(
      `[searchKnowledge] methodology "${methodology}" no resuelve a un código canónico; ` +
      'la búsqueda continúa SIN filtrar por metodología (solo conocimiento agnóstico).'
    )
  }

  const queryEmbedding = await embedText(query)

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('match_knowledge_chunks', {
    query_embedding: queryEmbedding,
    match_threshold: matchThreshold,
    match_count: matchCount,
    filter_category: category ?? null,
    filter_methodology: resolvedMethodology,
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
    documentEdition: (row.document_edition as string | null) ?? null,
    documentEffectiveOn: (row.document_effective_on as string | null) ?? null,
  }))
}
