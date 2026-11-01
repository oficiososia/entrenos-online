import { esCoachOAdmin, getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { cookies } from "next/headers";
import { getDocumentsAction, getMethodologyOptions } from "./knowledge-actions";
import { KnowledgeClient } from "./knowledge-client";
import { PageHeader } from "@/components/layout/page-header";
import { SoloEntrenadores } from "@/components/layout/solo-entrenadores";
import { AgentesIaTabs } from "@/components/layout/agentes-ia-tabs";

export default async function KnowledgeAdminPage() {
  // Call cookies() to mark this route as dynamic during prerendering
  await cookies();
  await requireCoachPage();
  // El rol de prueba entra en la app pero no gestiona el conocimiento: se dice
  // en vez de dejar que la action lance («Algo fue mal»).
  if (!esCoachOAdmin((await getCurrentProfile())?.role)) {
    return <SoloEntrenadores seccion="Base de conocimiento" />;
  }

  const [documents, methodologyOptions] = await Promise.all([
    getDocumentsAction(),
    getMethodologyOptions(),
  ]);

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      {/* Header */}
      <PageHeader
        title="Agentes IA"
        description="Base de conocimiento RAG: los documentos técnicos y manuales de referencia que los agentes consultan (search_knowledge) para contextualizar entrenamientos y progresiones."
      />
      <AgentesIaTabs activa="conocimiento" />

      <KnowledgeClient initialDocuments={documents} methodologyOptions={methodologyOptions} />
    </div>
  );
}
