#!/usr/bin/env node
/**
 * Siembra los documentos de las metodologías de periodización clásica
 * (Issurin/bloques y Matveyev/lineal) en la base de conocimiento, scoped a su
 * methodology_code, con chunks + embeddings. Idempotente. Editable en /knowledge.
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

interface DocSpec {
  file: string
  title: string
  category: string
  description: string
  source: string
  methodology_code: string
}

const DOCS: DocSpec[] = [
  {
    file: 'issurin-doc.md',
    title: 'Metodología Periodización por Bloques (Issurin — ATR)',
    category: 'periodizacion',
    description: 'Periodización por bloques de Issurin (Acumulación/Transmutación/Realización), efectos residuales, 2-4 picos/año y reglas de escalado por bloque. Con fuentes.',
    source: 'Issurin Block Periodization + estudios aplicados (Rønnestad, Breil, Frontiers)',
    methodology_code: 'block_issurin',
  },
  {
    file: 'matveyev-doc.md',
    title: 'Metodología Periodización Lineal Clásica (Matveyev)',
    category: 'periodizacion',
    description: 'Modelo lineal de Matveyev: relación inversa volumen-intensidad, fases (preparatorio/competitivo/transición), un pico, reglas de escalado. Con fuentes.',
    source: 'Periodización clásica (Matveyev 1964-65) + literatura de resistencia citada',
    methodology_code: 'linear_matveyev',
  },
]

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
  if (!supabaseUrl || !serviceKey) {
    console.error('Missing env vars')
    process.exit(1)
  }
  const supabase = createClient(supabaseUrl, serviceKey)

  for (const doc of DOCS) {
    const filePath = path.resolve(process.cwd(), 'scripts', doc.file)
    if (!fs.existsSync(filePath)) { console.error(`No existe: ${filePath}`); process.exit(1) }
    const markdown = fs.readFileSync(filePath, 'utf-8')
    const chunks = chunkMarkdown(markdown)
    console.log(`\n📄 "${doc.title}" (${markdown.length} chars, ${chunks.length} chunks)`)

    const { data: existingDoc } = await supabase
      .from('knowledge_documents')
      .select('id')
      .eq('title', doc.title)
      .eq('category', doc.category)
      .single()

    let documentId: string
    if (existingDoc) {
      documentId = existingDoc.id
      await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
      const { error } = await supabase
        .from('knowledge_documents')
        .update({ description: doc.description, source: doc.source, methodology_code: doc.methodology_code })
        .eq('id', documentId)
      if (error) { console.error('Update error:', error); process.exit(1) }
      console.log(`🔄 Actualizado ${documentId}`)
    } else {
      const { data: newDoc, error } = await supabase
        .from('knowledge_documents')
        .insert({ title: doc.title, category: doc.category, description: doc.description, source: doc.source, methodology_code: doc.methodology_code })
        .select('id')
        .single()
      if (error || !newDoc) { console.error('Insert error:', error); process.exit(1) }
      documentId = newDoc.id
      console.log(`✅ Creado ${documentId}`)
    }

    const embeddings = await embedBatch(chunks.map(c => c.content))
    const rows = chunks.map((chunk, i) => ({
      document_id: documentId,
      chunk_index: chunk.chunkIndex,
      content: chunk.content,
      heading: chunk.heading,
      embedding: embeddings[i] as unknown as string,
    }))
    const { error: insertError } = await supabase.from('knowledge_chunks').insert(rows)
    if (insertError) { console.error('Insert chunks error:', insertError); process.exit(1) }
    console.log(`🎉 ${rows.length} chunks (methodology_code=${doc.methodology_code})`)
  }
}

main().catch(console.error)
