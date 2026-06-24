#!/usr/bin/env node
/**
 * Temporary script to seed the Triathlon Methodology document into Supabase.
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'

// Load .env.local first
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

const title = "Análisis Exhaustivo de Recursos y Progresiones Metodológicas para la Construcción de una Biblioteca de Entrenamiento en Triatlón"
const category = "general"
const description = "Recopilación de repositorios de código abierto, bases de datos estandarizadas y marcos teóricos validados longitudinalmente para triatlón."
const source = "Investigador Experto en Metodología de Triatlón"

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  const filePath = path.resolve(process.cwd(), 'scripts', 'triathlon-doc.md')
  if (!fs.existsSync(filePath)) {
    console.error(`Markdown file not found at: ${filePath}`)
    process.exit(1)
  }

  const markdown = fs.readFileSync(filePath, 'utf-8')
  console.log(`📄 Processing document: "${title}" (${markdown.length} characters)`)

  const chunks = chunkMarkdown(markdown)
  console.log(`✂️  Split into ${chunks.length} chunks`)

  // Upsert document (delete existing chunks first for idempotency)
  const { data: existingDoc } = await supabase
    .from('knowledge_documents')
    .select('id')
    .eq('title', title)
    .eq('category', category)
    .single()

  let documentId: string

  if (existingDoc) {
    documentId = existingDoc.id
    console.log(`🔄 Document exists (${documentId}), deleting old chunks and updating metadata...`)
    await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
    const { error: updateError } = await supabase
      .from('knowledge_documents')
      .update({ description, source })
      .eq('id', documentId)
    if (updateError) {
      console.error('Failed to update document metadata:', updateError)
      process.exit(1)
    }
  } else {
    const { data: newDoc, error } = await supabase
      .from('knowledge_documents')
      .insert({ title, category, description, source })
      .select('id')
      .single()
    if (error || !newDoc) {
      console.error('Failed to insert document:', error)
      process.exit(1)
    }
    documentId = newDoc.id
    console.log(`✅ Created document: ${documentId}`)
  }

  // Generate embeddings in batch
  console.log(`🧠 Generating embeddings for ${chunks.length} chunks...`)
  const texts = chunks.map(c => c.content)
  const embeddings = await embedBatch(texts)
  console.log(`✅ Generated ${embeddings.length} embeddings`)

  // Insert chunks
  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    heading: chunk.heading,
    embedding: embeddings[i] as unknown as string,
  }))

  console.log(`📥 Inserting ${rows.length} chunks...`)
  const { error: insertError } = await supabase.from('knowledge_chunks').insert(rows)
  if (insertError) {
    console.error('Failed to insert chunks:', insertError)
    process.exit(1)
  }

  console.log(`🎉 Successfully indexed ${rows.length} chunks for "${title}" (category: ${category})`)
}

main().catch(console.error)
