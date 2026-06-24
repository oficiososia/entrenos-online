#!/usr/bin/env node
/**
 * Seeds the three core RAG knowledge base documents into Supabase:
 *   1. Zonas de Intensidad en Triatlón — Sistema Z1-Z8
 *   2. Objetivos del Catálogo de Entrenos — Definición y Uso
 *   3. Escaleras de Peldaños — Doctrina Fraccionado→Continuo
 *
 * Usage: npx tsx scripts/seed-knowledge-base.ts
 *
 * Idempotent: deletes existing chunks for each document before re-inserting.
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'

// Load .env.local first
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

interface DocConfig {
  file: string
  title: string
  category: string
  description: string
  source: string
}

const DOCS: DocConfig[] = [
  {
    file: path.resolve(process.cwd(), 'scripts', 'docs', 'zonas-triathlon.md'),
    title: 'Zonas de Intensidad en Triatlón — Sistema Z1-Z8',
    category: 'zonas',
    description:
      'Sistema propio de 8 zonas de intensidad para triatlón: rangos de FTP/FC/ritmo, adaptaciones fisiológicas, duración de series y compatibilidad por fase de periodización.',
    source: 'Metodología interna — Sistema Z1-Z8 de la plataforma',
  },
  {
    file: path.resolve(process.cwd(), 'scripts', 'docs', 'objetivos-catalogo.md'),
    title: 'Objetivos del Catálogo de Entrenos — Definición y Uso',
    category: 'periodizacion',
    description:
      'Definición operativa de los cinco objective_code del catálogo (mantenimiento, desarrollo_activar, desarrollo_habilidad, desarrollo_progresion, desarrollo_generico) con reglas de diseño y tabla por fase.',
    source: 'Metodología interna — Catálogo de Entrenos',
  },
  {
    file: path.resolve(process.cwd(), 'scripts', 'docs', 'escaleras-peldanos.md'),
    title: 'Escaleras de Peldaños — Doctrina Fraccionado→Continuo',
    category: 'material_tecnico',
    description:
      'Doctrina de escaleras de peldaños: progresión de densidad fraccionado→continuo manteniendo volumen total constante. Ejemplos por disciplina, regla de oro, errores comunes y notación del catálogo.',
    source: 'Metodología interna — Catálogo de Entrenos',
  },
]

async function upsertDocument(
  supabase: ReturnType<typeof createClient>,
  config: DocConfig,
): Promise<void> {
  const { file, title, category, description, source } = config

  if (!fs.existsSync(file)) {
    console.error(`  File not found: ${file}`)
    process.exit(1)
  }

  const markdown = fs.readFileSync(file, 'utf-8')
  console.log(`\n📄 Processing: "${title}"`)
  console.log(`   File: ${file} (${markdown.length} chars)`)

  const chunks = chunkMarkdown(markdown)
  console.log(`   Chunks: ${chunks.length}`)

  // Upsert document — delete existing chunks first for idempotency
  const { data: existingDoc } = await supabase
    .from('knowledge_documents')
    .select('id')
    .eq('title', title)
    .eq('category', category)
    .single()

  let documentId: string

  if (existingDoc) {
    documentId = existingDoc.id
    console.log(`   Existing doc (${documentId}) — deleting old chunks and updating metadata...`)
    await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
    const { error: updateError } = await supabase
      .from('knowledge_documents')
      .update({ description, source })
      .eq('id', documentId)
    if (updateError) {
      console.error('   Failed to update document metadata:', updateError)
      process.exit(1)
    }
  } else {
    const { data: newDoc, error } = await supabase
      .from('knowledge_documents')
      .insert({ title, category, description, source })
      .select('id')
      .single()
    if (error || !newDoc) {
      console.error('   Failed to insert document:', error)
      process.exit(1)
    }
    documentId = newDoc.id
    console.log(`   Created document: ${documentId}`)
  }

  // Generate embeddings in batch
  console.log(`   Generating embeddings for ${chunks.length} chunks...`)
  const texts = chunks.map((c) => c.content)
  const embeddings = await embedBatch(texts)
  console.log(`   Generated ${embeddings.length} embeddings`)

  // Insert chunks
  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    heading: chunk.heading,
    embedding: embeddings[i] as unknown as string,
  }))

  const { error: insertError } = await supabase.from('knowledge_chunks').insert(rows)
  if (insertError) {
    console.error('   Failed to insert chunks:', insertError)
    process.exit(1)
  }

  console.log(`   ✅ Indexed ${rows.length} chunks for "${title}" (category: ${category})`)
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  console.log(`🚀 Seeding ${DOCS.length} knowledge base documents...`)

  for (const doc of DOCS) {
    await upsertDocument(supabase, doc)
  }

  console.log(`\n🎉 Done! ${DOCS.length} documents indexed into the knowledge base.`)
}

main().catch(console.error)
