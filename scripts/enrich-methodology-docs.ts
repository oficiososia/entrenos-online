#!/usr/bin/env node
/**
 * Enriquece documentos de metodología EXISTENTES añadiendo una sección
 * "Números clave citados (por fase y zona)" como chunks nuevos (con embeddings),
 * sin tocar el contenido previo. Idempotente: borra antes los chunks de esa
 * sección si ya existen.
 */

import * as dotenv from 'dotenv'
import * as path from 'path'
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

import { createClient } from '@supabase/supabase-js'
import { chunkMarkdown } from '../lib/knowledge/chunker'
import { embedBatch } from '../lib/knowledge/embedder'

const HEADING = 'Números clave citados (por fase y zona)'

const ENRICH: Record<string, string> = {
  'Metodología Polarizada 80/20': `## ${HEADING}

Distribución de intensidad (Seiler, modelo trifásico). Medida por SESIONES; por TIEMPO el Z1 sube a ~90–95% (las sesiones HIT son más cortas).

| Fase | Z1 | Z2 | Z3 |
|---|---|---|---|
| Base | 78–91% | 2–11% | 2–9% |
| Build | 70–85% | 10–20% | 5–15% |
| Peak | 77–92% | <5–8% | 7–15% |
| Taper | 77–88% | 3–15% | 5–8% (volumen −32 ± 15%) |

Números citados: Seiler & Kjerland 2006 = 75±3 / 8±3 / 17±4 (por sesiones); meta-análisis 2024 = 81,3% LIT / 3,4% MIT / 15,4% HIT; máximo 2 sesiones HIT/semana; 4×8 min > 4×4 > 4×16 (2×/sem); "Road to Gold" ~90–95% LIT en peak; +11,7% VO2max en 9 sem (Stöggl & Sperlich 2013). Aclaración: el "80/20" es por sesiones ≈ 90–95/5–10 por tiempo.

Fuentes: Seiler & Kjerland 2006 (PubMed 16430681); PMC3912323; PMC4096917; PMC12568352; PMC11679080.`,

  'Metodología Piramidal': `## ${HEADING}

Piramidal = Z1 > Z2 > Z3; incluye un bloque de Z2 (umbral aeróbico) que el polarizado evita.

| Fase | Z1 | Z2 | Z3 |
|---|---|---|---|
| Base | 78–91% | 5–17% | 2–9% |
| Build | 70–85% | 10–20% | 5–10% |
| Peak | 75–83% | 5–10% | 10–15% (shift a polarizado) |
| Taper | 80–85% | ~5% | 10–15% |

Números: típico Z1 75–80 / Z2 10–20 / Z3 5–10; el piramidal es el más prevalente en élite (51% de 175 distribuciones, Frontiers 2023); techo de Z2 ≤ 10–20% del volumen; máx ~2 HIT/sem. Patrón más respaldado: PIRAMIDAL en base → POLARIZADO en competición (Filipas 2022: PYR→POL −15 s en 5 km vs POL puro −11 s). POL vs PYR sin diferencia significativa a ≥12 semanas (Rosenblat 2024).

Fuentes: PMC9299127 (Filipas 2022); Frontiers 2023 (fspor.2023.1258585); PMC12568352; PMC11329428.`,

  'Metodología Threshold / Sweet Spot': `## ${HEADING}

Sweet Spot = 88–94% FTP (Z4 bajo / Z3 alto). Más Z3–Z4 que el polarizado; óptimo para 5–10 h/semana.

| Fase | Sesiones SST/sem | Umbral (Z5)/sem | ~% Z2 |
|---|---|---|---|
| Base | 1–2 | 0 | 65–75% |
| Build | 1–2 | 1 | 55–65% |
| Peak | 0–1 | 1–2 | 50–60% |
| Taper | 0 | 0–1 corto | 70–80% |

Protocolos: estándar **2×20 min @90% FTP**; inicio 3×10 @90%; over-unders 2'@105% / 2'@90%. TiZ sweet spot: 30–40 min (entrada) → 60–90 (avanzado); ciclo de carga 3:1. Umbral puro Z5 = 95–105% FTP, 20–60 min/semana. Equivalencia: ~90 min SST ≈ 3 h Z2. No eleva el VO2max (combinar con bloques Z6).

Fuentes: TrainerRoad; FasCat Coaching; Roadman Cycling; High North Performance; ROUVY.`,

  'Metodología Joe Friel (Triathlete\'s Training Bible)': `## ${HEADING}

Zonas por LTHR (run): Z1 <85% · Z2 85–89% · Z3 90–94% · Z4 95–99% · Z5a 100–102% · Z5b 103–106% · Z5c >106%. Bici por FTP: Z2 55–74% · Z4 90–104% · Z5 105–120%.

Fases ATP (duración): Prep 2–4 · Base 1/2/3 (3–4 sem c/u, ≈12–16 total) · Build 1/2 (6–9) · Peak 1–2 · Race 1–3 · Transition 1–8.

| Fase | Volumen | Zonas dominantes |
|---|---|---|
| Base 1 | medio↑ | ~50% Z2; sin Z4/Z5 |
| Base 2 | medio-alto | Z1–Z2 + intro Z3 (ME 2×20 ó 3×12 min) |
| Base 3 | alto | Z1–Z2 + Z4 (ME 6–12 min, descanso 25%) |
| Build | medio-alto | Z4–Z5a; ME continuo 20–40 min Z4 |
| Peak | −20/30% | Z4–Z5b breves + mucho Z1 |

Regla: **Base = 80–90% del tiempo en Z1–Z2**. Fuerza: AA 40–60% 1RM (20–30 reps) → MS 6–8 reps (85–95%). Ciclo de carga **3:1 (<40 años) / 2:1 (>40)**. Progresión ≤10%/sem (noveles). ≤2–3 carreras A/temporada.

Fuentes: TrainingPeaks (ATP, zonas); joefrieltraining.com; Coach Ray.`,
}

async function main() {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  for (const [title, markdown] of Object.entries(ENRICH)) {
    const { data: doc } = await supabase
      .from('knowledge_documents').select('id').eq('title', title).single()
    if (!doc) { console.warn(`⚠️  No existe doc: "${title}" — saltando`); continue }

    // Idempotencia: borrar chunks previos de esta sección
    await supabase.from('knowledge_chunks').delete().eq('document_id', doc.id).eq('heading', HEADING)

    const { data: maxRow } = await supabase
      .from('knowledge_chunks').select('chunk_index')
      .eq('document_id', doc.id).order('chunk_index', { ascending: false }).limit(1).single()
    const baseIdx = (maxRow?.chunk_index ?? -1) + 1

    const chunks = chunkMarkdown(markdown)
    const embeddings = await embedBatch(chunks.map(c => c.content))
    const rows = chunks.map((chunk, i) => ({
      document_id: doc.id,
      chunk_index: baseIdx + i,
      content: chunk.content,
      heading: chunk.heading,
      embedding: embeddings[i] as unknown as string,
    }))
    const { error } = await supabase.from('knowledge_chunks').insert(rows)
    if (error) { console.error(`Insert error (${title}):`, error); process.exit(1) }
    console.log(`✅ "${title}" enriquecido (+${rows.length} chunks)`)
  }
}

main().catch(console.error)
