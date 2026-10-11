#!/usr/bin/env node
/**
 * Ingesta los reglamentos de competición (FETRI + World Triathlon) en la base
 * de conocimiento RAG, con el modo de troceo NORMATIVO (por capítulo/artículo
 * numerado — ver lib/knowledge/chunker.ts `chunkNormativeText`), no el de
 * libro/Markdown que usan los demás scripts `seed-*.ts` de esta carpeta.
 *
 * Lee los .txt ya convertidos con `pdftotext -layout -enc UTF-8` (el -enc es
 * OBLIGATORIO: sin él, pdftotext devuelve «participaci�n», «ser�n» — un
 * reglamento con los acentos rotos no se puede buscar) desde `.reglamentos/`
 * (fuera del repo trackeado — ver .gitignore si hace falta añadirlo).
 *
 * Idempotente por título: re-ejecutar reemplaza los chunks del documento
 * existente en vez de duplicarlo (mismo criterio que ingestLongDocumentAction
 * y el resto de scripts seed-*.ts).
 *
 * Uso: npx tsx scripts/seed-reglamentos.ts
 */

import * as dotenv from "dotenv";
import * as path from "path";
import * as fs from "fs";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { chunkNormativeText, prepareNormativeText } from "../lib/knowledge/chunker";
import { embedBatch } from "../lib/knowledge/embedder";

interface ReglamentoDoc {
  filePath: string;
  title: string;
  /** Edición/versión — texto libre, lo que reconoce un humano. */
  edition: string;
  /**
   * Fecha desde la que el CONTENIDO está vigente — NO la fecha de impresión
   * ni la del pie de página del PDF si difieren (ver el comentario de la
   * columna en la migración 20260829161404_knowledge_edition_and_effective_date.sql).
   */
  effectiveOn: string;
  source: string;
  description: string;
}

const CATEGORY = "reglamento";
// Transversal a propósito: un reglamento de triatlón cubre natación, ciclismo
// y carrera — no hay una única disciplina a la que anclarlo. Ídem
// methodology_code: un reglamento no es doctrina de entrenamiento de ninguna
// metodología concreta.
const SPORT_CODE = null;
const METHODOLOGY_CODE = null;

const DOCS: ReglamentoDoc[] = [
  {
    filePath: path.resolve(process.cwd(), ".reglamentos", "fetri-layout.txt"),
    title: "Reglamento de Competiciones FETRI — Edición 2026",
    edition: "Circular 4/2026 · Autorizada CSD junio de 2026 (registro n.º 1288)",
    effectiveOn: "2026-07-22",
    source:
      "https://triatlon.org/wp-content/uploads/2026/07/Circular.4.26-Competiciones-Reglamento-de-Competiciones.pdf",
    description:
      "Reglamento de competiciones de la Federación Española de Triatlón (FETRI), edición 2026: conducta de deportistas, sanciones, natación, ciclismo, carrera a pie, área de transición, oficiales técnicos, reclamaciones, y modalidades específicas.",
  },
  {
    filePath: path.resolve(process.cwd(), ".reglamentos", "wt-layout.txt"),
    title: "World Triathlon Competition Rules 2026",
    edition: "2026 Competition Rules · enmendado a 29 de abril de 2026",
    // La fecha de la ÚLTIMA ENMIENDA reflejada (portada: "added/deleted as of
    // 31st March and 29th April 2026"), NO el "13 December 2025" que trae el
    // PIE DE PÁGINA de cada página del documento — esa es justo la trampa que
    // motivó la columna effective_on en primer lugar.
    effectiveOn: "2026-04-29",
    source: "https://cms.triathlon.org/download-file/world-triathlon-competition-rules-2026",
    description:
      "World Triathlon Competition Rules 2026: reglas de competición internacionales para triatlón, duatlón y disciplinas relacionadas — conducta, penalizaciones, categorías, formatos de prueba y apéndices técnicos.",
  },
];

async function ingestOne(supabase: SupabaseClient, doc: ReglamentoDoc) {
  if (!fs.existsSync(doc.filePath)) {
    console.error(`✗ No existe: ${doc.filePath} — salto "${doc.title}".`);
    return;
  }

  const raw = fs.readFileSync(doc.filePath, "utf-8");
  console.log(`\n📄 ${doc.title} (${raw.split("\n").length} líneas, ${raw.length} chars)`);

  const { text: cleaned, stats } = prepareNormativeText(raw);
  console.log(
    `   limpieza: ${stats.tocLines} líneas de índice, ${stats.furnitureLines} de cabecera/pie recurrente, ${stats.pageNumberLines} de número de página descartadas`,
  );

  const chunks = chunkNormativeText(cleaned);
  console.log(`   ✂️  ${chunks.length} chunks`);
  if (chunks.length === 0) {
    console.error(`✗ "${doc.title}" no produjo ningún chunk — salto sin tocar la base de datos.`);
    return;
  }

  const { data: existing, error: lookupError } = await supabase
    .from("knowledge_documents")
    .select("id")
    .eq("title", doc.title)
    .limit(1)
    .maybeSingle();
  if (lookupError) {
    console.error(`✗ Error buscando documento existente para "${doc.title}":`, lookupError);
    return;
  }

  let documentId: string;
  if (existing) {
    documentId = existing.id as string;
    console.log(`   🔄 Ya existe (${documentId}); borrando chunks antiguos y actualizando metadata...`);
    const { error: deleteError } = await supabase.from("knowledge_chunks").delete().eq("document_id", documentId);
    if (deleteError) {
      console.error(`✗ Error borrando chunks antiguos de "${doc.title}":`, deleteError);
      return;
    }
    const { error: updateError } = await supabase
      .from("knowledge_documents")
      .update({
        category: CATEGORY,
        description: doc.description,
        source: doc.source,
        methodology_code: METHODOLOGY_CODE,
        sport_code: SPORT_CODE,
        edition: doc.edition,
        effective_on: doc.effectiveOn,
        updated_at: new Date().toISOString(),
      })
      .eq("id", documentId);
    if (updateError) {
      console.error(`✗ Error actualizando metadata de "${doc.title}":`, updateError);
      return;
    }
  } else {
    const { data: newDoc, error: insertError } = await supabase
      .from("knowledge_documents")
      .insert({
        title: doc.title,
        category: CATEGORY,
        description: doc.description,
        source: doc.source,
        methodology_code: METHODOLOGY_CODE,
        sport_code: SPORT_CODE,
        edition: doc.edition,
        effective_on: doc.effectiveOn,
      })
      .select("id")
      .single();
    if (insertError || !newDoc) {
      console.error(`✗ Error creando documento "${doc.title}":`, insertError);
      return;
    }
    documentId = newDoc.id as string;
    console.log(`   ✅ Documento creado: ${documentId}`);
  }

  console.log(`   🧠 Generando embeddings de ${chunks.length} chunks...`);
  const texts = chunks.map((c) => c.content);
  const embeddings = await embedBatch(texts);

  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    heading: chunk.heading,
    embedding: embeddings[i] as unknown as string,
  }));

  const { error: insertChunksError } = await supabase.from("knowledge_chunks").insert(rows);
  if (insertChunksError) {
    console.error(`✗ Error insertando chunks de "${doc.title}":`, insertChunksError);
    return;
  }

  console.log(`   🎉 Indexados ${rows.length} chunks para "${doc.title}" (categoría: ${CATEGORY})`);

  // Tres headings de ejemplo (los primeros con "más de un nivel", es decir un
  // artículo real, no solo un capítulo) — para verificar a ojo que la cita
  // llega al artículo y no se queda en el capítulo.
  const ejemplos = chunks.filter((c) => c.heading?.includes("›")).slice(0, 3);
  console.log(`   headings de ejemplo:`);
  ejemplos.forEach((c) => console.log(`     - ${c.heading}`));
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!supabaseUrl || !serviceKey) {
    console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  for (const doc of DOCS) {
    await ingestOne(supabase, doc);
  }
}

main().catch((err) => {
  console.error("Fallo inesperado:", err);
  process.exit(1);
});
