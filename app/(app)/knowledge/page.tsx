import { cookies } from "next/headers";
import { getDocumentsAction } from "./knowledge-actions";
import { KnowledgeClient } from "./knowledge-client";

export default async function KnowledgeAdminPage() {
  // Call cookies() to mark this route as dynamic during prerendering
  await cookies();

  const documents = await getDocumentsAction();

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      {/* Header */}
      <div className="mb-6 border-b pb-4 shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Base de Conocimiento RAG
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Administra los documentos técnicos y manuales de referencia que la IA utiliza para contextualizar entrenamientos y progresiones.
          </p>
        </div>
      </div>

      <KnowledgeClient initialDocuments={documents} />
    </div>
  );
}
