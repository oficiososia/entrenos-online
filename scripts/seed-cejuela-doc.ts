#!/usr/bin/env node
/**
 * Siembra el documento de la metodología de Roberto Cejuela (ECO + distribución
 * polarizada/piramidal) en la base de conocimiento, con chunks + embeddings.
 * Idempotente por (title, category). Visible y editable después en /knowledge.
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

const title = "Metodología Roberto Cejuela — Cuantificación ECO y distribución polarizada/piramidal"
const category = "periodizacion"
const description = "Marco metodológico de Roberto Cejuela (UA): sistema de zonas (VT1/VT2), carga ECO (factores por disciplina), distribución de intensidad con números reales de sus estudios, y base piramidal. Con fuentes citadas."
const source = "Estudios revisados por pares de R. Cejuela (Frontiers, IJSPP, J Human Kinetics, JHSE)"

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  const filePath = path.resolve(process.cwd(), 'scripts', 'cejuela-doc.md')
  if (!fs.existsSync(filePath)) {
    console.error(`Markdown file not found at: ${filePath}`)
    process.exit(1)
  }

  const markdown = fs.readFileSync(filePath, 'utf-8')
  console.log(`📄 Documento: "${title}" (${markdown.length} chars)`)

  const chunks = chunkMarkdown(markdown)
  console.log(`✂️  ${chunks.length} chunks`)

  const { data: existingDoc } = await supabase
    .from('knowledge_documents')
    .select('id')
    .eq('title', title)
    .eq('category', category)
    .single()

  let documentId: string
  if (existingDoc) {
    documentId = existingDoc.id
    console.log(`🔄 Existe (${documentId}); borrando chunks antiguos y actualizando metadata...`)
    await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
    const { error: updateError } = await supabase
      .from('knowledge_documents')
      .update({ description, source })
      .eq('id', documentId)
    if (updateError) { console.error('Update metadata error:', updateError); process.exit(1) }
  } else {
    const { data: newDoc, error } = await supabase
      .from('knowledge_documents')
      .insert({ title, category, description, source })
      .select('id')
      .single()
    if (error || !newDoc) { console.error('Insert document error:', error); process.exit(1) }
    documentId = newDoc.id
    console.log(`✅ Documento creado: ${documentId}`)
  }

  console.log(`🧠 Generando embeddings de ${chunks.length} chunks...`)
  const texts = chunks.map(c => c.content)
  const embeddings = await embedBatch(texts)

  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    heading: chunk.heading,
    embedding: embeddings[i] as unknown as string,
  }))

  const { error: insertError } = await supabase.from('knowledge_chunks').insert(rows)
  if (insertError) { console.error('Insert chunks error:', insertError); process.exit(1) }

  console.log(`🎉 Indexados ${rows.length} chunks para "${title}" (categoría: ${category})`)
}

main().catch(console.error)
