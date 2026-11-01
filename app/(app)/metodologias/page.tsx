import { esCoachOAdmin, getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { cookies } from "next/headers";
import { getMethodologyRulesAction } from "./methodology-rules-actions";
import { MethodologyRulesClient } from "./methodology-rules-client";
import { PageHeader } from "@/components/layout/page-header";
import { SoloEntrenadores } from "@/components/layout/solo-entrenadores";
import { AgentesIaTabs } from "@/components/layout/agentes-ia-tabs";

export default async function MetodologiasPage() {
  // Call cookies() to mark this route as dynamic during prerendering
  await cookies();
  await requireCoachPage();
  // El rol de prueba entra en la app pero no ve las metodologías: se dice en
  // vez de dejar que la action lance («Algo fue mal»).
  if (!esCoachOAdmin((await getCurrentProfile())?.role)) {
    return <SoloEntrenadores seccion="Metodologías" />;
  }

  const methodologies = await getMethodologyRulesAction();

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      <PageHeader
        title="Agentes IA"
        description="Metodologías (reglas fijas): reglas deterministas que el planificador aplica automáticamente. Complementan la base de conocimiento RAG con lógica estructurada e invariante por metodología y fase."
      />
      <AgentesIaTabs activa="metodologias" />

      <MethodologyRulesClient methodologies={methodologies} />
    </div>
  );
}
