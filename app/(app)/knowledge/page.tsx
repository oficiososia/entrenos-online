import { cookies } from "next/headers";
import { getDocumentsAction, getMethodologyOptions } from "./knowledge-actions";
import { KnowledgeClient } from "./knowledge-client";
import { PageHeader } from "@/components/layout/page-header";

export default async function KnowledgeAdminPage() {
  // Call cookies() to mark this route as dynamic during prerendering
  await cookies();

  const [documents, methodologyOptions] = await Promise.all([
    getDocumentsAction(),
    getMethodologyOptions(),
  ]);

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      {/* Header */}
      <PageHeader
        title="Base de Conocimiento RAG"
        description="Administra los documentos técnicos y manuales de referencia que la IA utiliza para contextualizar entrenamientos y progresiones."
      />

      <KnowledgeClient initialDocuments={documents} methodologyOptions={methodologyOptions} />
    </div>
  );
}
