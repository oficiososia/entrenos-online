#!/usr/bin/env node
/**
 * Siembra los documentos de metodología de RUNNING (Daniels VDOT y Pfitzinger)
 * en la base de conocimiento, scoped a su methodology_code, con chunks +
 * embeddings. Idempotente por (title, category). Editable luego en /knowledge.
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
    file: 'daniels-doc.md',
    title: 'Metodología Jack Daniels (VDOT / Running Formula)',
    category: 'periodizacion',
    description: 'Marco de Jack Daniels para carrera: zonas E/M/T/I/R, topes de calidad (E>=80, T<=10, I<=8, R<=5), 4 fases y escalado por VDOT. Con fuentes.',
    source: 'Daniels Running Formula + análisis citados (Coach Ray, RunDNA, Running with Rock)',
    methodology_code: 'daniels_vdot',
  },
  {
    file: 'pfitzinger-doc.md',
    title: 'Metodología Pete Pfitzinger (Advanced Marathoning)',
    category: 'periodizacion',
    description: 'Marco piramidal de Pfitzinger para maratón: tipos de sesión, reparto del volumen (long+medium-long 45-55%), 4 mesociclos, dobles desde mileage alto. Con fuentes.',
    source: 'Advanced Marathoning + análisis citados (Running with Rock, FitEvals, RunningAHEAD)',
    methodology_code: 'pfitzinger',
  },
]

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars')
    process.exit(1)
  }
  const supabase = createClient(supabaseUrl, serviceKey)

  for (const doc of DOCS) {
    const filePath = path.resolve(process.cwd(), 'scripts', doc.file)
    if (!fs.existsSync(filePath)) {
      console.error(`Markdown file not found: ${filePath}`)
      process.exit(1)
    }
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
      console.log(`🔄 Existe (${documentId}); reemplazando chunks...`)
      await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
      const { error } = await supabase
        .from('knowledge_documents')
        .update({ description: doc.description, source: doc.source, methodology_code: doc.methodology_code })
        .eq('id', documentId)
      if (error) { console.error('Update error:', error); process.exit(1) }
    } else {
      const { data: newDoc, error } = await supabase
        .from('knowledge_documents')
        .insert({
          title: doc.title,
          category: doc.category,
          description: doc.description,
          source: doc.source,
          methodology_code: doc.methodology_code,
        })
        .select('id')
        .single()
      if (error || !newDoc) { console.error('Insert error:', error); process.exit(1) }
      documentId = newDoc.id
      console.log(`✅ Creado: ${documentId}`)
    }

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
    console.log(`🎉 Indexados ${rows.length} chunks (methodology_code=${doc.methodology_code})`)
  }
}

main().catch(console.error)
