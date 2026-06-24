#!/usr/bin/env node
/**
 * Seed script to index a knowledge document into the RAG knowledge base.
 * Usage: npx tsx scripts/seed-knowledge.ts --file <path> --category <category> --title <title>
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'

// Load .env.local first
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

const VALID_CATEGORIES = ['material_tecnico', 'zonas', 'periodizacion', 'general'] as const
type KnowledgeCategory = (typeof VALID_CATEGORIES)[number]

const args = process.argv.slice(2)
const getArg = (flag: string) => {
  const idx = args.indexOf(flag)
  return idx !== -1 ? args[idx + 1] : null
}

const filePath = getArg('--file')
const rawCategory = getArg('--category') ?? 'general'
const title = getArg('--title') ?? path.basename(filePath ?? '', '.md')

if (!filePath) {
  console.error('Usage: npx tsx scripts/seed-knowledge.ts --file <path> --category <category> --title <title>')
  console.error(`  Valid categories: ${VALID_CATEGORIES.join(', ')}`)
  process.exit(1)
}

// Validate category against the enum defined in lib/ai/knowledge-tools.ts
// A typo here (e.g. "zona" instead of "zonas") would silently store the chunk
// but match_knowledge_chunks filters by exact category, making it unreachable.
if (!VALID_CATEGORIES.includes(rawCategory as KnowledgeCategory)) {
  console.error(`Invalid category "${rawCategory}". Valid values: ${VALID_CATEGORIES.join(', ')}`)
  process.exit(1)
}
const category = rawCategory as KnowledgeCategory

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  const markdown = fs.readFileSync(path.resolve(filePath!), 'utf-8')
  console.log(`📄 Processing: ${title} (${markdown.length} chars)`)

  const chunks = chunkMarkdown(markdown)
  console.log(`✂️  Split into ${chunks.length} chunks`)

  // Upsert document (delete existing chunks first for idempotency).
  // The idempotency key is (title + category). Re-seeding with the SAME title
  // but a DIFFERENT category will create a duplicate document — there is no
  // deduplication across categories. To fix a category mistake: delete the old
  // document manually from knowledge_documents, then re-run with the correct category.
  const { data: existingDoc } = await supabase
    .from('knowledge_documents')
    .select('id')
    .eq('title', title)
    .eq('category', category)
    .single()

  let documentId: string

  if (existingDoc) {
    documentId = existingDoc.id
    console.log(`🔄 Document exists (${documentId}), deleting old chunks...`)
    await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
  } else {
    const { data: newDoc, error } = await supabase
      .from('knowledge_documents')
      .insert({ title, category })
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
  console.log(`🧠 Generating embeddings...`)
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

  const { error: insertError } = await supabase.from('knowledge_chunks').insert(rows)
  if (insertError) {
    console.error('Failed to insert chunks:', insertError)
    process.exit(1)
  }

  console.log(`🎉 Indexed ${rows.length} chunks for "${title}" (category: ${category})`)
}

main().catch(console.error)
