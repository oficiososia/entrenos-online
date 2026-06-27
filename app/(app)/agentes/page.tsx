import { cookies } from "next/headers";
import { Wrench, CalendarRange, BookOpen, Lock, Waves } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  PLANNING_ONLY_TOOLS,
  LIBRARY_ONLY_TOOLS,
  MODIFICATION_TOOLS,
  SHARED_TOOLS,
  NATACION_TOOLS,
} from "@/lib/ai/agent-tools";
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

const AGENTS = [
  {
    id: "biblioteca",
    name: "Agente Biblioteca",
    icon: BookOpen,
    description:
      "Ayuda al entrenador a diseñar contenido reutilizable: familias de 10 niveles, escaleras de peldaños, piezas y sesiones de biblioteca.",
    tools: [
      ...Array.from(LIBRARY_ONLY_TOOLS),
      ...Array.from(MODIFICATION_TOOLS),
      ...Array.from(SHARED_TOOLS),
    ],
    knowledgeScope: "transversal" as const,
  },
  {
    id: "planificacion",
    name: "Agente Planificación",
    icon: CalendarRange,
    description:
      "Propone sesiones y microciclos para atletas concretos respetando su perfil, fase del mesociclo y metodología activa.",
    tools: [
      ...Array.from(PLANNING_ONLY_TOOLS),
      ...Array.from(MODIFICATION_TOOLS),
      ...Array.from(SHARED_TOOLS),
    ],
    knowledgeScope: "scoped" as const,
  },
  {
    id: "modificacion",
    name: "Agente Modificación",
    icon: Wrench,
    description:
      "Explica, progresa, varía o modifica la estructura de entrenos existentes. No planifica atletas ni diseña contenido de biblioteca.",
    tools: [
      ...Array.from(MODIFICATION_TOOLS),
      ...Array.from(SHARED_TOOLS),
    ],
    knowledgeScope: "transversal" as const,
  },
  {
    id: "natacion",
    name: "Agente Natación",
    icon: Waves,
    description:
      "Genera sesiones completas y variadas de natación (estilo OpenSwim): a partir de un objetivo + zona + nivel crea calentamiento, técnica, serie principal y vuelta a la calma, variando estilo, modo y material.",
    tools: [
      ...Array.from(NATACION_TOOLS),
      ...Array.from(MODIFICATION_TOOLS),
      ...Array.from(SHARED_TOOLS),
    ],
    knowledgeScope: "transversal" as const,
  },
];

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
  const allToolCount =
    PLANNING_ONLY_TOOLS.size +
    LIBRARY_ONLY_TOOLS.size +
    NATACION_TOOLS.size +
    MODIFICATION_TOOLS.size +
    SHARED_TOOLS.size;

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
