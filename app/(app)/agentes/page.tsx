import { cookies } from "next/headers";
import { Bot, CalendarRange, BookOpen, Lock, Route, Waves } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  AGENT_IDS,
  AGENT_META,
  agentToolNames,
  type AgentId,
} from "@/lib/ai/agent-router";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

interface KnowledgeDocRow {
  id: string;
  title: string;
  category: string;
  methodology_code: string | null;
  sport_code: string | null;
}

interface DocWithChunks extends KnowledgeDocRow {
  chunkCount: number;
}

/* -------------------------------------------------------------------------- */
/* Agent definitions                                                           */
/* -------------------------------------------------------------------------- */

/**
 * ESTA PANTALLA NO DEFINE AGENTES. El registro vive en
 * `lib/ai/agent-router.ts` (`AGENT_META` + `agentToolNames`), que es el mismo
 * que usa `app/api/chat/route.ts` para enrutar el turno y seleccionar tools.
 * Aquí solo se decide el ICONO — lo único que es puramente de UI. Un agente
 * nuevo aparece automáticamente (con icono genérico si no se le asigna uno).
 */
const AGENT_ICONS: Partial<Record<AgentId, typeof BookOpen>> = {
  biblioteca: BookOpen,
  planificacion: CalendarRange,
  natacion: Waves,
};

const AGENTS = AGENT_IDS.map((id) => ({
  ...AGENT_META[id],
  icon: AGENT_ICONS[id] ?? Bot,
  tools: agentToolNames(id),
}));

/** Tools distintas alcanzables por algún agente (no la suma de los conjuntos). */
const ALL_TOOL_NAMES = new Set(AGENTS.flatMap((a) => a.tools));

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function getScopeBadge(
  doc: KnowledgeDocRow,
): { label: string; locked: boolean } {
  if (doc.methodology_code) {
    return { label: `metodología: ${doc.methodology_code}`, locked: true };
  }
  if (doc.sport_code) {
    return { label: `deporte: ${doc.sport_code}`, locked: true };
  }
  return { label: "transversal", locked: false };
}

function getCategoryBadgeVariant(
  category: string,
): "default" | "secondary" | "outline" {
  switch (category) {
    case "periodization":
    case "methodology":
      return "default";
    case "physiology":
    case "zones":
      return "secondary";
    default:
      return "outline";
  }
}

/* -------------------------------------------------------------------------- */
/* Page                                                                        */
/* -------------------------------------------------------------------------- */

export default async function AgentesPage() {
  // Mark route as dynamic
  await cookies();

  await requireUser();
  const supabase = await createClient();

  // Fetch knowledge documents with chunk counts
  const { data: rawDocs } = await supabase
    .from("knowledge_documents")
    .select(
      "id, title, category, methodology_code, sport_code, knowledge_chunks(id)",
    )
    .order("created_at", { ascending: false });

  type RawDoc = {
    id: string;
    title: string;
    category: string;
    methodology_code: string | null;
    sport_code: string | null;
    knowledge_chunks: { id: string }[] | { id: string } | null;
  };
  const docs: DocWithChunks[] = ((rawDocs ?? []) as RawDoc[]).map((doc) => ({
    id: doc.id,
    title: doc.title,
    category: doc.category,
    methodology_code: doc.methodology_code ?? null,
    sport_code: doc.sport_code ?? null,
    chunkCount: Array.isArray(doc.knowledge_chunks)
      ? doc.knowledge_chunks.length
      : 0,
  }));

  const totalChunks = docs.reduce((sum, d) => sum + d.chunkCount, 0);
  const allToolCount = ALL_TOOL_NAMES.size;

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      {/* Header */}
      <PageHeader
        title="Agentes de IA"
        description={
          <>
            {AGENTS.length} agentes especializados &middot;{" "}
            {allToolCount} herramientas en total &middot; base de conocimiento
            compartida de {docs.length} documentos y {totalChunks} fragmentos
          </>
        }
      />

      {/* Agent cards */}
      <section className="mb-8">
        <h2 className="text-base font-semibold text-foreground mb-3">
          Agentes especializados
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {AGENTS.map((agent) => {
            const Icon = agent.icon;
            return (
              <Card key={agent.id}>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Icon className="h-5 w-5 text-muted-foreground shrink-0" />
                    <CardTitle>{agent.name}</CardTitle>
                  </div>
                  <CardDescription>{agent.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Cuándo responde — la regla REAL de enrutado del router */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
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
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                      Herramientas ({agent.tools.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {agent.tools.map((tool) => (
                        <Badge key={tool} variant="secondary" className="font-mono text-xs">
                          {tool}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* Knowledge scope */}
                  <div>
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                      Alcance del conocimiento RAG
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
                          scoped por metodología activa
                        </Badge>
                        <Badge variant="outline" className="text-xs w-fit gap-1">
                          <Lock className="h-3 w-3" />
                          scoped por deporte activo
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

      {/* Knowledge base (RAG) */}
      <section>
        <h2 className="text-base font-semibold text-foreground mb-1">
          Base de conocimiento (RAG)
        </h2>
        <p className="text-sm text-muted-foreground mb-3">
          {docs.length} documentos &middot; {totalChunks} fragmentos indexados
        </p>

        {docs.length === 0 ? (
          <div className="rounded-lg border bg-card/50 p-6 text-center text-sm text-muted-foreground">
            No hay documentos en la base de conocimiento.
          </div>
        ) : (
          <div className="rounded-lg border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                    Documento
                  </th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                    Categoría
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">
                    Fragmentos
                  </th>
                  <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                    Alcance
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {docs.map((doc) => {
                  const scope = getScopeBadge(doc);
                  return (
                    <tr key={doc.id} className="hover:bg-muted/25 transition-colors">
                      <td className="px-4 py-2.5 text-foreground font-medium">
                        {doc.title}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={getCategoryBadgeVariant(doc.category)}
                          className="text-xs"
                        >
                          {doc.category}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                        {doc.chunkCount}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={scope.locked ? "outline" : "secondary"}
                          className="text-xs gap-1"
                        >
                          {scope.locked && <Lock className="h-3 w-3" />}
                          {scope.label}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
