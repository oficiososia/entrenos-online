import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Edit } from "lucide-react";
import { Marked } from "marked";
import DOMPurify from "isomorphic-dompurify";

import { requireUser, getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { headingToAnchor } from "@/lib/knowledge/slug";
import { citationVigenciaLabel } from "@/lib/knowledge/citation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { getDocumentMarkdownAction } from "../knowledge-actions";

interface ViewPageProps {
  params: Promise<{ id: string }>;
}

/** Etiquetas de deporte (mismo vocabulario que el editor y el listado). */
const SPORT_LABELS: Record<string, string> = {
  triathlon: "Triatlón",
  running: "Carrera",
  cycling: "Ciclismo",
  swimming: "Natación",
  duathlon: "Duatlón",
};

/** Etiquetas legibles de categoría (espejo del editor). */
const CATEGORY_LABELS: Record<string, string> = {
  material_tecnico: "Material Técnico",
  zonas: "Zonas de Entrenamiento",
  periodizacion: "Periodización",
  reglamento: "Reglamento",
  general: "General",
};

/**
 * Renderiza el markdown del documento a HTML inyectando `id` en cada H1/H2/H3.
 *
 * El ancla se deriva con `headingToAnchor` —el MISMO helper que usa el
 * constructor de citas— para que los deep-links `/knowledge/{id}#{ancla}`
 * salten al heading correcto.
 */
function renderMarkdownWithAnchors(markdown: string): string {
  const marked = new Marked({
    renderer: {
      heading(token) {
        const { tokens, depth } = token;
        // `this.parser` está disponible en el contexto del renderer de marked.
        const inner = this.parser.parseInline(tokens);
        // `token.text` es el texto crudo del heading (con cualquier marcador
        // markdown), idéntico al `chunk.heading` que persiste el chunker y que
        // usa el constructor de citas → el ancla coincide exactamente.
        const id = headingToAnchor(token.text);
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
    },
  });

  const html = marked.parse(markdown) as string;
  // Conserva el atributo `id` en los headings tras sanear (DOMPurify ya lo
  // permite por defecto; lo declaramos explícito para que no se pierda).
  return DOMPurify.sanitize(html, { ADD_ATTR: ["id"] });
}

export default async function ViewKnowledgePage({ params }: ViewPageProps) {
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

  // `.single()` devuelve PGRST116 cuando NO hay fila: ese —y solo ese— es el
  // 404 honesto. Cualquier otro error (timeout 57014, conexión, RLS) se
  // propaga a `app/(app)/error.tsx`: decirle al coach «este documento no
  // existe» cuando lo que falló fue la lectura le hace pensar que lo ha
  // perdido.
  if (error && error.code !== "PGRST116") {
    console.error("[knowledge/[id]] lectura del documento", error);
    throw error;
  }
  if (!doc) {
    notFound();
  }

  const markdown = await getDocumentMarkdownAction(id);
  const html = renderMarkdownWithAnchors(markdown);

  const sportLabel = doc.sport_code ? SPORT_LABELS[doc.sport_code] ?? doc.sport_code : null;
  const categoryLabel = CATEGORY_LABELS[doc.category] ?? doc.category;
  const isTransversal = doc.methodology_code === null && doc.sport_code === null;
  const vigenciaLabel = citationVigenciaLabel({
    documentEdition: doc.edition,
    documentEffectiveOn: doc.effective_on,
  });

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-y-auto">
      {/* Migaja del header: título del documento — la registra
          app/(app)/knowledge/[id]/layout.tsx para toda la subruta. */}

      <PageHeader
        title={doc.title}
        description={doc.description || "Documento de referencia de la base de conocimiento RAG."}
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              render={<Link href="/knowledge" />}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Volver al listado</span>
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              render={<Link href={`/knowledge/${doc.id}/edit`} />}
            >
              <Edit className="h-4 w-4" />
              <span>Editar</span>
            </Button>
          </>
        }
      />

      {/* Badges de alcance: categoría + metodología + deporte */}
      <div className="flex flex-wrap items-center gap-1.5 mb-6 shrink-0">
        <Badge variant="outline" className="bg-slate-500/10 text-slate-500 border-slate-500/20">
          {categoryLabel}
        </Badge>
        {doc.methodology_code && (
          <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20">
            {doc.methodology_code}
          </Badge>
        )}
        {sportLabel && (
          <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20">
            {sportLabel}
          </Badge>
        )}
        {isTransversal && (
          <Badge variant="outline" className="bg-slate-500/10 text-slate-400 border-slate-500/20">
            Transversal
          </Badge>
        )}
        {vigenciaLabel && (
          <Badge variant="outline" className="bg-sky-500/10 text-sky-600 border-sky-500/20">
            {vigenciaLabel}
          </Badge>
        )}
        {doc.source && (
          <span className="text-xs text-muted-foreground ml-1">Fuente: {doc.source}</span>
        )}
      </div>

      {/* Cuerpo del documento renderizado, con anclas en los headings */}
      {markdown.trim() ? (
        <article
          className="markdown-preview max-w-3xl pb-12"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Este documento aún no tiene contenido.</p>
      )}

      <style>{`
        .markdown-preview {
          font-size: 0.925rem;
          line-height: 1.6;
          color: var(--foreground);
        }
        .markdown-preview h1 {
          font-size: 1.6rem;
          font-weight: 800;
          margin-top: 1.5rem;
          margin-bottom: 0.75rem;
          padding-bottom: 0.25rem;
          border-bottom: 1px solid var(--border);
          color: var(--foreground);
          scroll-margin-top: 1rem;
        }
        .markdown-preview h2 {
          font-size: 1.3rem;
          font-weight: 700;
          margin-top: 1.5rem;
          margin-bottom: 0.75rem;
          color: var(--foreground);
          scroll-margin-top: 1rem;
        }
        .markdown-preview h3 {
          font-size: 1.1rem;
          font-weight: 600;
          margin-top: 1.25rem;
          margin-bottom: 0.5rem;
          color: var(--foreground);
          scroll-margin-top: 1rem;
        }
        .markdown-preview p {
          margin-bottom: 1rem;
          color: var(--muted-foreground);
        }
        .markdown-preview strong {
          color: var(--foreground);
          font-weight: 600;
        }
        .markdown-preview ul {
          list-style-type: disc;
          padding-left: 1.5rem;
          margin-bottom: 1rem;
          color: var(--muted-foreground);
        }
        .markdown-preview ol {
          list-style-type: decimal;
          padding-left: 1.5rem;
          margin-bottom: 1rem;
          color: var(--muted-foreground);
        }
        .markdown-preview li {
          margin-bottom: 0.25rem;
        }
        .markdown-preview blockquote {
          border-left: 4px solid var(--primary);
          padding-left: 1rem;
          margin: 1.5rem 0;
          font-style: italic;
          color: var(--muted-foreground);
        }
        .markdown-preview code {
          font-family: var(--font-mono, monospace);
          background-color: var(--muted);
          padding: 0.15rem 0.3rem;
          border-radius: 0.25rem;
          font-size: 0.85em;
          color: var(--foreground);
        }
        .markdown-preview pre {
          background-color: var(--muted);
          padding: 1rem;
          border-radius: 0.5rem;
          overflow-x: auto;
          margin-bottom: 1rem;
          border: 1px solid var(--border);
        }
        .markdown-preview pre code {
          background-color: transparent;
          padding: 0;
          font-size: 0.85rem;
          color: inherit;
        }
        .markdown-preview table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 1.5rem;
          font-size: 0.85rem;
        }
        .markdown-preview th, .markdown-preview td {
          border: 1px solid var(--border);
          padding: 0.6rem;
          text-align: left;
        }
        .markdown-preview th {
          background-color: var(--muted);
          font-weight: 600;
          color: var(--foreground);
        }
      `}</style>
    </div>
  );
}
