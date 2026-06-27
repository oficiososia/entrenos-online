/**
 * RAG Recall Probe
 * Tests which similarity threshold is needed to retrieve relevant docs
 * for the 5 queries that failed in eval.
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { embedText } from '../../lib/knowledge/embedder'

const QUERIES = [
  "Explícame qué es una escalera de peldaños fraccionado a continuo y pon un ejemplo en natación",
  "¿Cuándo usar el objetivo desarrollo_progresion y cuándo mantenimiento?",
  "¿Por qué una metodología polarizada 80/20 evita la Z3?",
  "En una semana de descarga, ¿reduzco volumen o intensidad?",
  "¿Es buena idea tres sesiones de calidad en días seguidos?",
]

const THRESHOLDS = [0.30, 0.35, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65]
const MATCH_COUNT = 8

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  // Check total chunks in DB
  const { count } = await supabase
    .from('knowledge_chunks')
    .select('*', { count: 'exact', head: true })
  console.log(`\n=== DB Status: ${count ?? 0} chunks total ===\n`)

  for (const query of QUERIES) {
    console.log(`\n${'='.repeat(80)}`)
    console.log(`QUERY: "${query}"`)
    console.log('='.repeat(80))

    let embedding: number[]
    try {
      embedding = await embedText(query)
    } catch (err) {
      console.error(`  ERROR generating embedding: ${err}`)
      continue
    }

    // Find the lowest threshold at which results appear
    let firstHitThreshold: number | null = null

    for (const threshold of THRESHOLDS) {
      const { data, error } = await supabase.rpc('match_knowledge_chunks', {
        query_embedding: embedding,
        match_threshold: threshold,
        match_count: MATCH_COUNT,
        filter_category: null,
        // Pasa los 3 filtros (como hace lib/knowledge/search.ts) para resolver
        // la firma canónica de match_knowledge_chunks sin ambigüedad.
        filter_methodology: null,
        filter_sport: null,
      })

      if (error) {
        console.error(`  [threshold=${threshold}] RPC error: ${error.message}`)
        continue
      }

      const results = data ?? []
      if (results.length === 0) {
        console.log(`  threshold=${threshold.toFixed(2)}: 0 results`)
      } else {
        if (firstHitThreshold === null) firstHitThreshold = threshold
        console.log(`  threshold=${threshold.toFixed(2)}: ${results.length} results`)
        for (const r of results.slice(0, 4)) {
          const heading = r.heading ?? '(sin heading)'
          const sim = ((r.similarity as number) * 100).toFixed(1)
          const preview = (r.content as string).slice(0, 80).replace(/\n/g, ' ')
          console.log(`    [${sim}%] ${heading} — ${preview}...`)
        }
      }
    }

    if (firstHitThreshold !== null) {
      console.log(`\n  *** First results at threshold=${firstHitThreshold.toFixed(2)} ***`)
    } else {
      console.log(`\n  *** NO RESULTS at any threshold — doc may not be indexed! ***`)
    }
  }

  // Summary table
  console.log(`\n\n${'='.repeat(80)}`)
  console.log('SUMMARY: First-hit threshold per query')
  console.log('='.repeat(80))
  for (const query of QUERIES) {
    // We already printed above; just echo short version
    console.log(`  "${query.slice(0, 60)}..."`)
  }
  console.log('\nDone. Review per-query sections above for details.\n')
}

main().catch(console.error)
