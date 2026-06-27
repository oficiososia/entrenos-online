"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { requireUser, getCurrentProfile } from "@/lib/auth";
import { chunkMarkdown } from "@/lib/knowledge/chunker";
import { embedBatch } from "@/lib/knowledge/embedder";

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
}

/** Opciones de metodología para el selector del editor (code + nombre legible). */
export async function getMethodologyOptions(): Promise<{ code: string; name: string }[]> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  const { data } = await supabase
    .from("training_methodologies")
    .select("code, name")
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  return data ?? [];
}

export async function getDocumentsAction(): Promise<DocumentWithChunkCount[]> {
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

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

  return (docs ?? []).map((doc: any) => ({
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
}

export async function saveDocumentAction(input: SaveDocumentInput) {
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const { id, title, category, description, source, markdown, methodology_code, sport_code } = input;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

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
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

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
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    throw new Error("Unauthorized: Solo los entrenadores o administradores pueden gestionar el conocimiento.");
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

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
