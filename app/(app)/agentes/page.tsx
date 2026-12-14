import { cookies } from "next/headers";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Lock, Route } from "lucide-react";

import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { describeMcpConfig } from "@/lib/mcp/config";
import { AGENT_IDS, AGENT_META, agentToolNames } from "@/lib/ai/agent-router";
import { resolveAgentIdentity } from "@/lib/ai/agent-identity";
import { etiquetaDeHerramienta } from "@/lib/ai/tool-labels";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import type { ClaveFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva";
import { AgentAvatar } from "@/components/domain/agent-avatar";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { AgentesIaTabs } from "@/components/layout/agentes-ia-tabs";

/* -------------------------------------------------------------------------- */
/* Agent definitions                                                           */
/* -------------------------------------------------------------------------- */

/**
 * ESTA PANTALLA NO DEFINE AGENTES. El registro vive en
 * `lib/ai/agent-identity.ts` (`AGENT_META`), que es el mismo que leen
 * `app/api/chat/route.ts` para enrutar el turno y seleccionar tools, y el hilo
 * del chat para firmar cada respuesta. El ICONO y el COLOR también salen de
 * ahí (vía `resolveAgentIdentity`), no de esta pantalla: así el agente que
 * firma un mensaje y el que se describe aquí tienen la misma cara. Un agente
 * nuevo aparece automáticamente.
 *
 * Las tools salen con las funciones en reserva que ESTE entrenador ha
 * encendido (las que escriben la estructura del plan por fuera del mapa solo
 * existen con su función encendida, `TOOLS_EN_RESERVA`): la misma lista que
 * recibe el modelo en `app/api/chat/route.ts`.
 */
function agentesCon(encendidas: readonly ClaveFuncionEnReserva[]) {
  return AGENT_IDS.map((id) => ({
    ...AGENT_META[id],
    identity: resolveAgentIdentity(id)!,
    tools: agentToolNames(id, encendidas),
  }));
}

/* -------------------------------------------------------------------------- */
/* Page                                                                        */
/* -------------------------------------------------------------------------- */

export default async function AgentesPage() {
  // Mark route as dynamic
  await cookies();

  await requireCoachPage();
  const supabase = await createClient();

  /**
   * ESTADO DE LA PUERTA EXTERNA (MCP) — el chequeo que antes no existía.
   *
   * `/api/mcp` es la única superficie por la que un modelo de FUERA (Claude
   * Code, un agente propio) lee este dominio. Si le faltan variables responde
   * 503 y no lo sabe nadie: el 2026-09-21 llevaba caído en producción un
   * tiempo indeterminado porque nunca se había comprobado allí. Aquí se ve sin
   * hacer `curl`, en la misma pantalla que ya explica los agentes de DENTRO.
   *
   * `describeMcpConfig()` devuelve NOMBRES, nunca valores — ni siquiera al
   * coach, que los pone en Vercel y no los necesita de vuelta.
   *
   * Solo para coach/admin: los atletas no se redirigen fuera de este layout
   * (el aviso de rol es un banner, no un redirect — ver `app/(app)/layout.tsx`),
   * así que una cuenta de atleta puede llegar hasta aquí y no tiene por qué
   * ver qué le falta al servidor.
   */
  const profile = await getCurrentProfile();
  const esCoach = profile?.role === "coach" || profile?.role === "admin";
  const mcp = describeMcpConfig();

  // Solo los totales: la lista de documentos vive en la pestaña Conocimiento.
  const { data: rawDocs, error: docsError } = await supabase
    .from("knowledge_documents")
    .select("id, knowledge_chunks(id)");

  type RawDoc = { id: string; knowledge_chunks: { id: string }[] | { id: string } | null };
  const docs = ((rawDocs ?? []) as RawDoc[]).map((doc) => ({
    chunkCount: Array.isArray(doc.knowledge_chunks) ? doc.knowledge_chunks.length : 0,
  }));

  // Un fallo de la consulta no es «0 documentos»: se dice como fallo.
  if (docsError) console.error("[agentes] no se pudo leer la base de conocimiento:", docsError);
  const totalChunks = docs.reduce((sum, d) => sum + d.chunkCount, 0);
  const agentes = agentesCon((await leerFuncionesEnReserva()).visibles);
  // Tools distintas alcanzables por algún agente (no la suma de los conjuntos).
  const allToolCount = new Set(agentes.flatMap((a) => a.tools)).size;

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      {/* Header */}
      <PageHeader
        title="Agentes IA"
        description={
          <>
            {agentes.length} agentes especializados &middot;{" "}
            {allToolCount} herramientas en total &middot;{" "}
            {docsError
              ? "no se ha podido leer la base de conocimiento; recarga la página"
              : `base de conocimiento compartida de ${docs.length} documentos y ${totalChunks} fragmentos`}
          </>
        }
      />
      <AgentesIaTabs activa="agentes" />

      {/* Puerta externa (MCP) — chequeo de configuración, solo para el coach */}
      {esCoach &&
        (mcp.configurado ? (
          <p className="mb-6 flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Puerta externa configurada: <code className="font-mono">POST /api/mcp</code>{" "}
            responde a un cliente MCP que traiga tu token.
          </p>
        ) : (
          <div
            role="status"
            className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4"
          >
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              La puerta externa está cerrada
            </p>
            <p className="mt-1.5 text-sm text-foreground">
              <code className="font-mono">/api/mcp</code> responde 503, así que
              ningún modelo de fuera puede leer tu dominio. Falta ponerle estas
              variables de entorno:
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {mcp.faltan.map((nombre) => (
                <Badge key={nombre} variant="outline" className="font-mono text-xs">
                  {nombre}
                </Badge>
              ))}
            </div>
            <p className="mt-2.5 text-xs text-muted-foreground">
              Los valores los pones tú en Vercel (y en{" "}
              <code className="font-mono">.env.local</code> para local). La app
              no los muestra aquí ni en ningún sitio: solo te dice cuáles
              faltan. Qué es cada una, en{" "}
              <code className="font-mono">docs/bd/MCP.md</code>.
            </p>
          </div>
        ))}

      {/* Agent cards */}
      <section className="mb-8">
        <h2 className="text-base font-semibold text-foreground mb-3">
          Agentes especializados
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agentes.map((agent) => {
            return (
              <Card key={agent.id}>
                <CardHeader>
                  <div className="flex items-center gap-2.5">
                    <AgentAvatar identity={agent.identity} size="md" />
                    <CardTitle>{agent.name}</CardTitle>
                  </div>
                  <CardDescription>{agent.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Cuándo responde — la regla REAL de enrutado del router */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">
                      Cuándo responde
                    </p>
                    <p className="flex items-start gap-1.5 text-sm leading-relaxed text-foreground">
                      <Route
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span>{agent.whenRouted}</span>
                    </p>
                  </div>

                  {/* Tools */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">
                      Herramientas ({agent.tools.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {agent.tools.map((tool) => (
                        <Badge key={tool} variant="secondary" className="text-xs" title={tool}>
                          {etiquetaDeHerramienta(tool)}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* Knowledge scope */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">
                      Qué conocimiento consulta
                    </p>
                    {agent.knowledgeScope === "transversal" ? (
                      <Badge variant="outline" className="text-xs">
                        transversal — zonas, material, escaleras
                      </Badge>
                    ) : (
                      <div className="flex flex-col gap-1">
                        <Badge variant="outline" className="text-xs w-fit">
                          periodización + metodología
                        </Badge>
                        <Badge variant="outline" className="text-xs w-fit gap-1">
                          <Lock className="h-3 w-3" />
                          solo de la metodología activa
                        </Badge>
                        <Badge variant="outline" className="text-xs w-fit gap-1">
                          <Lock className="h-3 w-3" />
                          solo del deporte activo
                        </Badge>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Base de conocimiento: resumen; se gestiona en su pestaña */}
      <section>
        <h2 className="text-base font-semibold text-foreground mb-1">
          Base de conocimiento
        </h2>
        <p className="text-sm text-muted-foreground">
          {docs.length} documentos &middot; {totalChunks} fragmentos indexados,
          compartidos por todos los agentes. Se consultan, se filtran por
          alcance y se editan en la pestaña{" "}
          <Link href="/knowledge" className="touch-target font-medium text-foreground underline underline-offset-4">
            Conocimiento
          </Link>
          ; las reglas fijas de cada metodología, en{" "}
          <Link href="/metodologias" className="touch-target font-medium text-foreground underline underline-offset-4">
            Metodologías
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
