"use server";

/**
 * Server action de ingesta de documentos largos o libros en el RAG: trocea, calcula embeddings y reindexa
 * los chunks de forma idempotente por título (`ingestLongDocumentAction`).
 * Lo llama app/(app)/knowledge/import-book-dialog.tsx.
 */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import { requireCoach, getCurrentProfile } from "@/lib/auth";
import { chunkLongDocument, chunkNormativeText, prepareNormativeText } from "@/lib/knowledge/chunker";
import { embedBatch } from "@/lib/knowledge/embedder";

/**
 * Ingesta de DOCUMENTOS LARGOS / LIBROS en el RAG.
 *
 * Reusa exactamente el mismo pipeline que el editor corto
 * (chunk → embed text-embedding-3-small 1536d → knowledge_chunks), con DOS
 * troceadores robustos a elegir vía `mode` (por defecto "book", para no
 * cambiar el comportamiento de las importaciones existentes):
 *  - "book" → {@link chunkLongDocument}: respeta la jerarquía H1/H2/H3 y
 *    subdivide secciones largas con solape. Pensado para libros/capítulos en
 *    Markdown.
 *  - "normative" → {@link prepareNormativeText} (limpia índice + cabecera/pie
 *    de página recurrente) seguido de {@link chunkNormativeText} (trocea por
 *    capítulo/artículo numerado). Pensado para reglamentos convertidos de PDF
 *    a texto, que no traen encabezados Markdown.
 *
 * Acepta texto/markdown pegado SIN el límite práctico del editor, o el texto ya
 * extraído de un fichero .txt/.md subido en cliente (mismo camino, el cliente
 * lee el fichero y nos pasa el texto).
 *
 * Idempotencia: si ya existe un documento con el MISMO título, se REEMPLAZAN sus
 * chunks (se reusa el `document_id`, se borran los chunks viejos y se reindexan
 * los nuevos). Así re-ingestar un libro corregido no duplica fragmentos ni deja
 * huérfanos. Si no existe, se crea un documento nuevo.
 */

export interface IngestLongDocumentInput {
  title: string;
  category: string;
  description?: string;
  source?: string;
  /** Texto/markdown largo (libro o capítulo). Ya extraído si venía de fichero. */
  content: string;
  /**
   * Qué troceador usar. "book" (por defecto) = {@link chunkLongDocument}
   * (jerarquía H1/H2/H3, Markdown). "normative" = reglamento por capítulo/
   * artículo numerado ({@link prepareNormativeText} + {@link chunkNormativeText}).
   */
  mode?: "book" | "normative";
  /** Metodología a la que aplica. null/"" = transversal (todas). */
  methodology_code?: string | null;
  /** Deporte al que aplica. null/"" = transversal (todos). */
  sport_code?: string | null;
  /** Edición/versión del documento ("Edición 2026"). Opcional: texto libre para reglamentos y similares. */
  edition?: string | null;
  /**
   * Fecha desde la que el CONTENIDO está vigente (YYYY-MM-DD) — NO la fecha de
   * impresión/pie de página del PDF si difiere (ver comentario de la columna
   * en la migración 20260829161404_knowledge_edition_and_effective_date.sql).
   */
  effective_on?: string | null;
}

export interface IngestResult {
  ok: true;
  id: string;
  chunkCount: number;
  /** true si se reemplazó un documento existente con el mismo título. */
  replaced: boolean;
}

async function assertCoachOrAdmin() {
  await requireCoach();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error(
      "Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.",
    );
  }
}

export async function ingestLongDocumentAction(
  input: IngestLongDocumentInput,
): Promise<IngestResult> {
  const user = await requireCoach();
  await assertCoachOrAdmin();

  const {
    title,
    category,
    description,
    source,
    content,
    mode = "book",
    methodology_code,
    sport_code,
    edition,
    effective_on,
  } = input;

  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    throw new Error("El título es obligatorio.");
  }
  if (!content.trim()) {
    throw new Error("El contenido del documento está vacío.");
  }

  // Trocea PRIMERO: si el documento no produce chunks, fallamos antes de tocar
  // la base de datos. En modo "normative" se limpia índice + furniture de
  // página ANTES de trocear — chunkNormativeText no lo hace por sí solo (ver
  // el JSDoc de prepareNormativeText: mezclar esa limpieza en el troceador
  // arriesgaba también los documentos que SÍ se ingieren en modo "book").
  const chunks =
    mode === "normative"
      ? chunkNormativeText(prepareNormativeText(content).text)
      : chunkLongDocument(content);
  if (chunks.length === 0) {
    throw new Error(
      "El documento no produjo ningún fragmento indexable. Revisa que tenga texto y encabezados.",
    );
  }

  // Cliente de sesión, nunca service_role (no existe en Vercel desde 56b327a).
  // Escribe knowledge_documents + knowledge_chunks con las mismas policies
  // coach/admin que el editor corto — ver
  // supabase/migrations/20260723120000_knowledge_methodology_coach_writes_rls.sql.
  const supabase = await createClient();
  // Cuota de IA (auditoría ronda 2, R2-M2): los embeddings son baratos, pero
  // un libro entero son muchas tandas. Antes de escribir nada.
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) throw new Error(cuota);

  // Idempotencia por título: ¿ya existe un documento con este título exacto?
  const { data: existing, error: lookupError } = await supabase
    .from("knowledge_documents")
    .select("id")
    .eq("title", trimmedTitle)
    .limit(1)
    .maybeSingle();

  if (lookupError) {
    console.error("[ingestLongDocumentAction] Lookup error:", lookupError);
    throw lookupError;
  }

  let documentId: string;
  const replaced = Boolean(existing?.id);

  if (existing?.id) {
    documentId = existing.id;
    const { error: updateError } = await supabase
      .from("knowledge_documents")
      .update({
        category,
        description: description || null,
        source: source || null,
        methodology_code: methodology_code || null,
        sport_code: sport_code || null,
        edition: edition || null,
        effective_on: effective_on || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", documentId);
    if (updateError) {
      console.error("[ingestLongDocumentAction] Update error:", updateError);
      throw updateError;
    }

    // Borra los chunks viejos para reindexar de cero (sin huérfanos).
    const { error: deleteError } = await supabase
      .from("knowledge_chunks")
      .delete()
      .eq("document_id", documentId);
    if (deleteError) {
      console.error("[ingestLongDocumentAction] Delete old chunks error:", deleteError);
      throw deleteError;
    }
  } else {
    const { data: newDoc, error: insertError } = await supabase
      .from("knowledge_documents")
      .insert({
        title: trimmedTitle,
        category,
        description: description || null,
        source: source || null,
        methodology_code: methodology_code || null,
        sport_code: sport_code || null,
        edition: edition || null,
        effective_on: effective_on || null,
      })
      .select("id")
      .single();
    if (insertError || !newDoc) {
      console.error("[ingestLongDocumentAction] Insert document error:", insertError);
      throw insertError || new Error("Fallo al crear el documento.");
    }
    documentId = newDoc.id;
  }

  // Mismo pipeline de embeddings que el editor (text-embedding-3-small 1536d).
  const texts = chunks.map((c) => c.content);
  const embeddings = await embedBatch(texts);

  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    heading: chunk.heading,
    embedding: embeddings[i],
  }));

  const { error: insertChunksError } = await supabase
    .from("knowledge_chunks")
    .insert(rows);
  if (insertChunksError) {
    console.error("[ingestLongDocumentAction] Insert chunks error:", insertChunksError);
    throw insertChunksError;
  }

  revalidatePath("/knowledge");
  return { ok: true, id: documentId, chunkCount: chunks.length, replaced };
}
