"use server";

/**
 * Server actions del gestor de la base de conocimiento (RAG): listar documentos,
 * guardar uno (trocea el markdown y calcula los embeddings), borrarlo y leer su
 * markdown, más la lista de metodologías para el selector.
 *
 * Las importan las páginas de app/(app)/knowledge/ (page, new, [id], [id]/edit) y
 * los clientes knowledge-client.tsx y editor-client.tsx.
 */

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import { requireCoach, getCurrentProfile } from "@/lib/auth";
import { chunkMarkdown } from "@/lib/knowledge/chunker";
import { embedBatch } from "@/lib/knowledge/embedder";

/**
 * Cliente: SIEMPRE el de sesión (`@/lib/supabase/server`), nunca service_role.
 *
 * Estas actions construían el cliente con `SUPABASE_SERVICE_ROLE_KEY`, que no
 * existe en Vercel a propósito desde 56b327a — el resultado era
 * "Error: supabaseKey is required." en producción. Las lecturas ya estaban
 * permitidas por RLS para cualquier authenticated; las escrituras las habilita
 * ahora `knowledge_*_write_coach` (coach/admin) en
 * supabase/migrations/20260723120000_knowledge_methodology_coach_writes_rls.sql.
 * El guard de rol en TS se mantiene: falla antes y con un mensaje legible.
 */

export interface DocumentWithChunkCount {
  id: string;
  title: string;
  category: string;
  description: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
  chunkCount: number;
  /** Metodología a la que aplica el doc. null = transversal (todas). */
  methodology_code: string | null;
  /** Deporte al que aplica el doc. null = transversal (todos). */
  sport_code: string | null;
  /** Edición/versión ("Edición 2026"). null = sin dato. */
  edition: string | null;
  /** Fecha desde la que el CONTENIDO está vigente (YYYY-MM-DD) — no la de impresión del PDF. null = sin dato. */
  effective_on: string | null;
}

/** Opciones de metodología para el selector del editor (code + nombre legible). */
export async function getMethodologyOptions(): Promise<{ code: string; name: string }[]> {
  await requireCoach();
  // Sin guard de rol explícito a propósito: `training_methodologies` es un
  // catálogo de lectura para cualquier authenticated, y sin sesión la RLS
  // devuelve 0 filas (antes, con service_role, lo servía a quien preguntara).
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("training_methodologies")
    .select("code, name")
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  // Se PROPAGA, igual que sus hermanas de este fichero. Un `[]` aquí no es
  // cosmético: deja el selector del editor con la única opción «transversal»,
  // y el coach que guarde en ese momento persiste `methodology_code: null`
  // sobre un documento que SÍ tenía metodología — un fallo de lectura acabaría
  // escribiendo un dato falso y mezclando doctrina en el RAG.
  if (error) {
    console.error("[getMethodologyOptions]", error);
    throw error;
  }
  return data ?? [];
}

export async function getDocumentsAction(): Promise<DocumentWithChunkCount[]> {
  await requireCoach();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const supabase = await createClient();

  const { data: docs, error } = await supabase
    .from("knowledge_documents")
    .select(`
      id,
      title,
      category,
      description,
      source,
      methodology_code,
      sport_code,
      edition,
      effective_on,
      created_at,
      updated_at,
      knowledge_chunks (
        id
      )
    `)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[getDocumentsAction] Error fetching documents:", error);
    throw error;
  }

  // Shape del embed de PostgREST (mismo estilo que getMethodologyRulesAction):
  // knowledge_chunks llega como array solo para contarlo.
  const rows = (docs ?? []) as unknown as Array<{
    id: string;
    title: string;
    category: string;
    description: string | null;
    source: string | null;
    methodology_code: string | null;
    sport_code: string | null;
    edition: string | null;
    effective_on: string | null;
    created_at: string;
    updated_at: string;
    knowledge_chunks: { id: string }[] | null;
  }>;

  return rows.map((doc) => ({
    id: doc.id,
    title: doc.title,
    category: doc.category,
    description: doc.description,
    source: doc.source,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    chunkCount: doc.knowledge_chunks?.length ?? 0,
    methodology_code: doc.methodology_code ?? null,
    sport_code: doc.sport_code ?? null,
    edition: doc.edition ?? null,
    effective_on: doc.effective_on ?? null,
  }));
}

interface SaveDocumentInput {
  id?: string;
  title: string;
  category: string;
  description?: string;
  source?: string;
  markdown: string;
  /** Metodología a la que aplica el doc. null/"" = transversal (todas). */
  methodology_code?: string | null;
  /** Deporte al que aplica. null/"" = transversal (todos). */
  sport_code?: string | null;
  /** Edición/versión ("Edición 2026"). null/"" = sin dato. */
  edition?: string | null;
  /** Fecha desde la que el CONTENIDO está vigente (YYYY-MM-DD) — no la de impresión del PDF. null/"" = sin dato. */
  effective_on?: string | null;
}

export async function saveDocumentAction(input: SaveDocumentInput) {
  const user = await requireCoach();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const { id, title, category, description, source, markdown, methodology_code, sport_code, edition, effective_on } =
    input;

  const supabase = await createClient();
  // Cuota de IA (auditoría ronda 2, R2-M2): los embeddings son baratos, pero
  // un libro entero son muchas tandas. Antes de escribir nada.
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) throw new Error(cuota);

  let documentId = id;

  if (id) {
    // Update document
    const { error: updateError } = await supabase
      .from("knowledge_documents")
      .update({
        title,
        category,
        description: description || null,
        source: source || null,
        methodology_code: methodology_code || null,
        sport_code: sport_code || null,
        edition: edition || null,
        effective_on: effective_on || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (updateError) {
      console.error("[saveDocumentAction] Update document error:", updateError);
      throw updateError;
    }

    // Delete existing chunks for idempotency
    const { error: deleteChunksError } = await supabase
      .from("knowledge_chunks")
      .delete()
      .eq("document_id", id);

    if (deleteChunksError) {
      console.error("[saveDocumentAction] Delete old chunks error:", deleteChunksError);
      throw deleteChunksError;
    }
  } else {
    // Insert new document
    const { data: newDoc, error: insertError } = await supabase
      .from("knowledge_documents")
      .insert({
        title,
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
      console.error("[saveDocumentAction] Insert document error:", insertError);
      throw insertError || new Error("Fallo al crear el documento.");
    }
    documentId = newDoc.id;
  }

  // Generate chunks and embeddings
  const chunks = chunkMarkdown(markdown);
  if (chunks.length > 0) {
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
      console.error("[saveDocumentAction] Insert chunks error:", insertChunksError);
      throw insertChunksError;
    }
  }

  revalidatePath("/knowledge");
  return { ok: true, id: documentId };
}

export async function deleteDocumentAction(id: string) {
  await requireCoach();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from("knowledge_documents")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("[deleteDocumentAction] Error deleting document:", error);
    throw error;
  }

  revalidatePath("/knowledge");
  return { ok: true };
}

export async function getDocumentMarkdownAction(id: string): Promise<string> {
  await requireCoach();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const supabase = await createClient();

  const { data: chunks, error } = await supabase
    .from("knowledge_chunks")
    .select("content, heading, chunk_index")
    .eq("document_id", id)
    .order("chunk_index", { ascending: true });

  if (error) {
    console.error("[getDocumentMarkdownAction] Error fetching chunks:", error);
    throw error;
  }

  let markdown = "";
  let lastHeading: string | null = null;
  for (const chunk of chunks ?? []) {
    let content = chunk.content;
    if (chunk.heading) {
      const prefix = chunk.heading + "\n\n";
      if (content.startsWith(prefix)) {
        const remaining = content.slice(prefix.length);
        if (chunk.heading === lastHeading) {
          // Continuation chunk, avoid duplicating heading
          content = remaining;
        } else {
          // New section heading
          content = `## ${chunk.heading}\n\n${remaining}`;
          lastHeading = chunk.heading;
        }
      }
    } else {
      lastHeading = null;
    }
    markdown += (markdown ? "\n\n" : "") + content;
  }

  return markdown;
}
