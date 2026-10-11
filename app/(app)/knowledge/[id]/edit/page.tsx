import { notFound, redirect } from "next/navigation";
import { requireUser, getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getDocumentMarkdownAction, getMethodologyOptions } from "../../knowledge-actions";
import { KnowledgeEditorClient } from "../../editor-client";

interface EditPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditKnowledgePage({ params }: EditPageProps) {
  await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    redirect("/knowledge");
  }

  const { id } = await params;

  const supabase = await createClient();
  const { data: doc, error } = await supabase
    .from("knowledge_documents")
    .select("id, title, category, description, source, methodology_code, sport_code, edition, effective_on")
    .eq("id", id)
    .single();

  // Mismo criterio que la ficha de lectura: PGRST116 (`.single()` sin fila) es
  // el único 404 honesto; el resto se propaga en vez de disfrazarse de «no
  // existe».
  if (error && error.code !== "PGRST116") {
    console.error("[knowledge/[id]/edit] lectura del documento", error);
    throw error;
  }
  if (!doc) {
    notFound();
  }

  const [markdown, methodologies] = await Promise.all([
    getDocumentMarkdownAction(id),
    getMethodologyOptions(),
  ]);

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
      {/* Migaja del header: esta ruta anida bajo /knowledge/[id] — el título
          del documento (migaja ancestra) lo registra
          app/(app)/knowledge/[id]/layout.tsx para toda la subruta; "Editar"
          (la propia) ya tiene label fijo en ROUTE_LABELS. */}

      <KnowledgeEditorClient
        methodologies={methodologies}
        initialData={{
          id: doc.id,
          title: doc.title,
          category: doc.category,
          description: doc.description || "",
          source: doc.source || "",
          markdown,
          methodology_code: doc.methodology_code,
          sport_code: doc.sport_code,
          edition: doc.edition,
          effective_on: doc.effective_on,
        }}
      />
    </div>
  );
}
