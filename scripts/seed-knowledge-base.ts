#!/usr/bin/env node
/**
 * Canonical seed script for the RAG knowledge base.
 *
 * Supports both transversal (sport_code = null, methodology_code = null) and
 * sport/methodology-specific documents.
 *
 * Usage:
 *   npx tsx scripts/seed-knowledge-base.ts             # siembra TODO (re-embebe la base entera)
 *   npx tsx scripts/seed-knowledge-base.ts --only <t>  # solo los docs cuyo título contiene <t>
 *
 * To add a new document: add an entry to DOCS below.
 * To re-seed a specific document: use --only (idempotent; evita re-embeber
 * el resto de la base, que cuesta dinero sin motivo).
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
import * as fs from 'fs'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

// ─── DocConfig ────────────────────────────────────────────────────────────────

interface DocConfig {
  /** Path to the Markdown source file (relative to project root). */
  filePath: string
  /** Display title stored in knowledge_documents. */
  title: string
  /** Knowledge category. Must match the enum in knowledge-tools.ts. */
  category: 'material_tecnico' | 'zonas' | 'periodizacion' | 'general'
  /** Optional short description of the document. */
  description?: string
  /** Attribution source (author / research name). */
  source?: string
  /**
   * Methodology scope. NULL = transversal (returned for any methodology).
   * Set to a code (e.g. 'polarizado') to scope to that methodology only.
   */
  methodology_code?: string | null
  /**
   * Sport scope. NULL = transversal (returned for any sport).
   * Set to a code (triathlon|running|cycling|swimming|duathlon) to scope to
   * that sport only — prevents mixing doctrine across sports.
   */
  sport_code?: string | null
}

// ─── Document catalogue ───────────────────────────────────────────────────────
// All existing docs are transversal: sport_code = null, methodology_code = null.
// They represent physiology and methodology knowledge that crosses sport lines.

const DOCS: DocConfig[] = [
  // ── Conocimiento AGNÓSTICO / TRANSVERSAL (sport_code y methodology_code = null) ──
  {
    filePath: 'scripts/docs/zonas-triathlon.md',
    title: 'Zonas de Intensidad en Triatlón — Sistema Z1-Z8',
    category: 'zonas',
    description:
      'Sistema propio de 8 zonas de intensidad para triatlón: rangos de FTP/FC/ritmo, adaptaciones fisiológicas, duración de series y compatibilidad por fase de periodización.',
    source: 'Metodología interna — Sistema Z1-Z8 de la plataforma',
  },
  {
    filePath: 'scripts/docs/objetivos-catalogo.md',
    title: 'Objetivos del Catálogo de Entrenos — Definición y Uso',
    category: 'periodizacion',
    description:
      'Definición operativa de los cinco objective_code del catálogo (mantenimiento, desarrollo_activar, desarrollo_habilidad, desarrollo_progresion, desarrollo_generico) con reglas de diseño y tabla por fase.',
    source: 'Metodología interna — Catálogo de Entrenos',
  },
  {
    filePath: 'scripts/docs/escaleras-peldanos.md',
    title: 'Escaleras de Peldaños — Doctrina Fraccionado→Continuo',
    category: 'material_tecnico',
    description:
      'Doctrina de escaleras de peldaños: progresión de densidad fraccionado→continuo manteniendo volumen total constante. Ejemplos por disciplina, regla de oro, errores comunes y notación del catálogo.',
    source: 'Metodología interna — Catálogo de Entrenos',
  },
  {
    // Documento HERMANO del anterior, y la pareja es el punto: "peldaño"
    // significaba DOS cosas —avanzar dentro de la celda y subir de nivel— y el
    // RAG solo documentaba la primera. El troceador (lib/knowledge/chunker.ts)
    // solo corta por H2/H3, nunca por H1, y la cita se etiqueta con el TÍTULO
    // del documento: por eso son dos ficheros y no dos secciones de uno.
    filePath: 'scripts/docs/progresion-de-nivel.md',
    title: 'Progresión de Nivel — Rampa de Volumen N1→N10',
    category: 'material_tecnico',
    description:
      'El eje NIVEL del catálogo (workout_blocks.level_id): el volumen sube al subir de nivel (corr +0,95), a diferencia del eje variación, donde se mantiene constante. Gramática de transiciones, palancas medidas y las excepciones de Z8 y ciclismo.',
    source: 'Metodología interna — Catálogo de Entrenos',
  },
  {
    // Tercero de la familia de progresiones: los dos hermanos dicen CÓMO se
    // mueve cada eje; éste dice QUÉ tipos de sesión tienen escalera y cuáles
    // no, con la evidencia graduada (FUERTE/MODERADA/AUSENTE) y cada cifra
    // citada. Respaldo completo en docs/investigacion/progresion-evidencia.md.
    filePath: 'scripts/docs/progresion-que-progresa-y-que-no.md',
    title: 'Qué Progresa y Qué No — Evidencia de Progresiones por Zona',
    category: 'material_tecnico',
    description:
      'Qué tipos de sesión tienen escalera que subir y cuáles no, con evidencia graduada cruzada con la doctrina medida del coach: Z1/Z2 progresa solo por volumen (un peldaño por diseño), Z4 tiene máximo interior (recortar es legítimo), Z7-Z8 sin dosis-respuesta demostrada, el freno del 82% apoyado, el +10% por sesión como tasa suya (no garantía), y los seis huecos donde manda su criterio.',
    source: 'Investigación 2026-08 + doctrina medida del coach',
  },
  // ── RETIRADO 2026-08-20: docs/PLANIFICACION-referencia-entrenador.md (hoy en docs/_archivo/) ──
  // NO volver a sembrarlo sin arreglar antes el documento. Se ingestaba como
  // doctrina de periodización y CONTRADECÍA al motor justo en los tres puntos
  // que su propia descripción anunciaba:
  //   · Reparto de fases de Friel — el doc dice 10/40/35/15; el motor usa
  //     {base .60, build .25, peak .08, race .07} (propose-structure.ts:76).
  //   · Taper "exactamente 2 semanas" — el motor lo decide por
  //     prioridad × distancia × duración, no por una constante.
  //   · Deload 3:1 / 2:1 fijo — la cadencia real la fija
  //     loadingPatternForPhase() (mesocycle-progression.ts:56).
  // El copiloto llevaba desde junio citando esas cifras con la autoridad de
  // "metodología interna". La parte de filosofía del documento (jerarquía
  // temporada→bloque→semana, control del coach) SÍ se sostiene: si se quiere
  // recuperar, extraer esa parte a un fichero propio y sembrar ese, en vez de
  // devolver el documento entero. Auditoría del núcleo de periodización,
  // 2026-08-20 — ver engram periodizacion/docs-nucleo-legacy.
  // ── Conocimiento ESPECÍFICO DE METODOLOGÍA (sellado con methodology_code) ──
  {
    filePath: 'docs/metodologias/polarized_80_20.md',
    title: 'Metodología Polarizada 80/20',
    category: 'periodizacion',
    methodology_code: 'polarized_80_20',
    description:
      'Doctrina de la metodología polarizada 80/20: ~80% del tiempo en Z1-Z2 y ~20% en Z4+, minimizando Z3. Distribución de fases y zonas, patrón de carga 3:1, taper por distancia y semana tipo.',
    source: 'Investigación — Seiler, Fitzgerald (80/20)',
  },
  {
    filePath: 'docs/metodologias/pyramidal.md',
    title: 'Metodología Piramidal',
    category: 'periodizacion',
    methodology_code: 'pyramidal',
    description:
      'Doctrina de la metodología piramidal: forma de pirámide de intensidad (mucho Z1-Z2, capa media de Z3-Z4 de umbral, poca alta intensidad). A diferencia del polarizado, NO elimina el umbral.',
    source: 'Investigación — Issurin, Seiler, estudios pyramidal vs polarized',
  },
  {
    filePath: 'docs/metodologias/threshold_sweet_spot.md',
    title: 'Metodología Threshold / Sweet Spot',
    category: 'periodizacion',
    methodology_code: 'threshold_sweet_spot',
    description:
      'Doctrina threshold / sweet spot: concentra el trabajo en sweet spot (~88-94% FTP) y umbral Z4 para máximo retorno por tiempo. Fases, zonas, carga, taper, semana tipo y riesgos.',
    source: 'Investigación — TrainerRoad, FasCat, CTS, TrainingPeaks',
  },
  {
    filePath: 'docs/metodologias/friel.md',
    title: "Metodología Joe Friel (Triathlete's Training Bible)",
    category: 'periodizacion',
    methodology_code: 'friel',
    description:
      'Doctrina de Joe Friel: periodización clásica por fases (Prep, Base, Build, Peak, Race, Transition), énfasis en habilidades y fuerza en base, bloques 3:1, taper de 1-2 semanas y ajuste por edad.',
    source: "Investigación — Joe Friel, The Triathlete's Training Bible",
  },
  {
    filePath: 'docs/metodologias/fuerza-resistencia.md',
    title: 'Metodología: Fuerza para deportes de resistencia',
    category: 'periodizacion',
    methodology_code: 'fuerza_resistencia',
    description:
      'Doctrina de fuerza para deportistas de resistencia: fases (Adaptación Anatómica, Fuerza Máxima, Conversión/Potencia, Mantenimiento) mapeadas al macrociclo, sesiones de fuerza por semana y fase, entrenamiento concurrente e interferencia, especificidad por deporte, y mantenimiento de la carga hasta competición. Transversal (complementa cualquier metodología de zonas).',
    source:
      'Investigación verificada — metaanálisis y RCT (Llanos-Lagos 2024/2025, Vikmoen 2016, Luckin-Baldwin 2021, Blagrove 2018, Spiering 2021, Eddens 2018); marco de fases Bompa/Friel',
  },
]

// ─── Main ─────────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seedDoc(supabase: any, doc: DocConfig) {
  const absPath = path.resolve(process.cwd(), doc.filePath)
  if (!fs.existsSync(absPath)) {
    console.error(`  ✗ File not found: ${absPath}`)
    return
  }

  const markdown = fs.readFileSync(absPath, 'utf-8')
  console.log(`  Processing: "${doc.title}" (${markdown.length} chars)`)

  const chunks = chunkMarkdown(markdown)
  console.log(`  Split into ${chunks.length} chunks`)

  // Upsert document (idempotency key: title + category)
  const { data: existingDoc } = await supabase
    .from('knowledge_documents')
    .select('id')
    .eq('title', doc.title)
    .eq('category', doc.category)
    .single()

  let documentId: string

  if (existingDoc) {
    documentId = existingDoc.id
    console.log(`  Updating existing document (${documentId})...`)
    await supabase.from('knowledge_chunks').delete().eq('document_id', documentId)
    const { error: updateError } = await supabase
      .from('knowledge_documents')
      .update({
        description: doc.description ?? null,
        source: doc.source ?? null,
        methodology_code: doc.methodology_code ?? null,
        sport_code: doc.sport_code ?? null,
      })
      .eq('id', documentId)
    if (updateError) {
      console.error('  ✗ Failed to update document metadata:', updateError)
      return
    }
  } else {
    const { data: newDoc, error } = await supabase
      .from('knowledge_documents')
      .insert({
        title: doc.title,
        category: doc.category,
        description: doc.description ?? null,
        source: doc.source ?? null,
        methodology_code: doc.methodology_code ?? null,
        sport_code: doc.sport_code ?? null,
      })
      .select('id')
      .single()
    if (error || !newDoc) {
      console.error('  ✗ Failed to insert document:', error)
      return
    }
    documentId = newDoc.id
    console.log(`  Created document: ${documentId}`)
  }

  // Generate embeddings
  console.log(`  Generating embeddings for ${chunks.length} chunks...`)
  const texts = chunks.map(c => c.content)
  const embeddings = await embedBatch(texts)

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
    console.error('  ✗ Failed to insert chunks:', insertError)
    return
  }

  console.log(`  Indexed ${rows.length} chunks (category: ${doc.category}, sport: ${doc.sport_code ?? 'transversal'}, methodology: ${doc.methodology_code ?? 'transversal'})`)
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

  if (!supabaseUrl || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars')
    process.exit(1)
  }

  if (DOCS.length === 0) {
    console.log('No documents configured in DOCS array. Add entries to seed-knowledge-base.ts.')
    return
  }

  // --only <título o fragmento>: siembra solo los docs cuyo título lo contiene
  // (case-insensitive). Sin él se re-embebe la base ENTERA — que cuesta dinero.
  const onlyIdx = process.argv.indexOf('--only')
  const only = onlyIdx !== -1 ? process.argv[onlyIdx + 1] : null
  if (onlyIdx !== -1 && !only) {
    console.error('--only requiere un título (o fragmento de título) a continuación')
    process.exit(1)
  }
  const docsToSeed = only
    ? DOCS.filter(d => d.title.toLowerCase().includes(only.toLowerCase()))
    : DOCS
  if (only && docsToSeed.length === 0) {
    console.error(`--only "${only}" no casa con ningún título. Títulos disponibles:`)
    for (const d of DOCS) console.error(`  - ${d.title}`)
    process.exit(1)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createClient(supabaseUrl, serviceKey) as any

  console.log(`Seeding ${docsToSeed.length} document(s)${only ? ` (--only "${only}")` : ''}...`)
  for (const doc of docsToSeed) {
    console.log(`\n[${doc.title}]`)
    await seedDoc(supabase, doc)
  }

  console.log('\nDone.')
}

main().catch(console.error)
