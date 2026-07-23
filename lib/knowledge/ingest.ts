"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser, getCurrentProfile } from "@/lib/auth";
import { chunkLongDocument } from "@/lib/knowledge/chunker";
import { embedBatch } from "@/lib/knowledge/embedder";

/**
 * Ingesta de DOCUMENTOS LARGOS / LIBROS en el RAG.
 *
 * Reusa exactamente el mismo pipeline que el editor corto
 * (chunk → embed text-embedding-3-small 1536d → knowledge_chunks), pero con un
 * troceador robusto para libros ({@link chunkLongDocument}) que respeta la
 * jerarquía H1/H2/H3 y subdivide secciones largas con solape.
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
  /** Metodología a la que aplica. null/"" = transversal (todas). */
  methodology_code?: string | null;
  /** Deporte al que aplica. null/"" = transversal (todos). */
  sport_code?: string | null;
}

export interface IngestResult {
  ok: true;
  id: string;
  chunkCount: number;
  /** true si se reemplazó un documento existente con el mismo título. */
  replaced: boolean;
}

async function assertCoachOrAdmin() {
  await requireUser();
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
  await assertCoachOrAdmin();

  const { title, category, description, source, content, methodology_code, sport_code } =
    input;

  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    throw new Error("El título es obligatorio.");
  }
  if (!content.trim()) {
    throw new Error("El contenido del documento está vacío.");
  }

  // Trocea PRIMERO: si el documento no produce chunks, fallamos antes de tocar
  // la base de datos.
  const chunks = chunkLongDocument(content);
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
