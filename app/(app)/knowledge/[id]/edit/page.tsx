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
    .select("id, title, category, description, source, methodology_code, sport_code")
    .eq("id", id)
    .single();

  if (error || !doc) {
    notFound();
  }

  const [markdown, methodologies] = await Promise.all([
    getDocumentMarkdownAction(id),
    getMethodologyOptions(),
  ]);

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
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
        }}
      />
    </div>
  );
}
