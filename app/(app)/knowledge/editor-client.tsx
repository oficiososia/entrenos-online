"use client";

import React, { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Save, Loader2, BookOpen } from "lucide-react";
import { marked } from "marked";
import DOMPurify from "isomorphic-dompurify";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { saveDocumentAction } from "./knowledge-actions";
import { envolverTablas } from "@/lib/knowledge/envolver-tablas";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

interface EditorClientProps {
  /** Metodologías activas para el selector de alcance (code + nombre). */
  methodologies?: { code: string; name: string }[];
  initialData?: {
    id: string;
    title: string;
    category: string;
    description: string;
    source: string;
    markdown: string;
    methodology_code?: string | null;
    sport_code?: string | null;
    edition?: string | null;
    effective_on?: string | null;
  };
}

/** Deportes para el selector de alcance (vocabulario del RAG). */
const SPORT_OPTIONS: { code: string; label: string }[] = [
  { code: "triathlon", label: "Triatlón" },
  { code: "running", label: "Carrera" },
  { code: "cycling", label: "Ciclismo" },
  { code: "swimming", label: "Natación" },
  { code: "duathlon", label: "Duatlón" },
];

export function KnowledgeEditorClient({ methodologies = [], initialData }: EditorClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState(initialData?.title ?? "");
  const [category, setCategory] = useState(initialData?.category ?? "general");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [source, setSource] = useState(initialData?.source ?? "");
  const [markdown, setMarkdown] = useState(initialData?.markdown ?? "");
  const [methodologyCode, setMethodologyCode] = useState(initialData?.methodology_code ?? "");
  const [sportCode, setSportCode] = useState(initialData?.sport_code ?? "");
  const [edition, setEdition] = useState(initialData?.edition ?? "");
  const [effectiveOn, setEffectiveOn] = useState(initialData?.effective_on ?? "");

  const previewHtml = useMemo(() => {
    try {
      return envolverTablas(DOMPurify.sanitize(marked.parse(markdown || "") as string));
    } catch (err) {
      console.error(err);
      return "";
    }
  }, [markdown]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("El título es obligatorio.");
      return;
    }
    if (!markdown.trim()) {
      toast.error("El contenido en markdown es obligatorio.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await saveDocumentAction({
          id: initialData?.id,
          title,
          category,
          description,
          source,
          markdown,
          methodology_code: methodologyCode || null,
          sport_code: sportCode || null,
          edition: edition || null,
          effective_on: effectiveOn || null,
        });

        if (res.ok) {
          toast.success(
            initialData?.id
              ? "Documento actualizado correctamente."
              : "Documento guardado e indexado correctamente."
          );
          router.push("/knowledge");
          router.refresh();
        }
      } catch (error) {
        console.error(error);
        toast.error(mensajeParaElCoach(error, "No he podido guardar el documento"));
      }
    });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-4 shrink-0">
        <div className="flex items-center gap-3">
          {/* Editando, se vuelve al DOCUMENTO (antes ese camino lo daba la
              miga de pan de la barra superior, que ya no existe); creando,
              al listado. */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              router.push(initialData?.id ? `/knowledge/${initialData.id}` : "/knowledge")
            }
            className="gap-1.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{initialData?.id ? "Volver al documento" : "Volver al listado"}</span>
          </Button>
          <div className="h-6 w-px bg-border hidden sm:block" />
          <div>
            <h1 className="text-xl font-bold text-foreground">
              {initialData?.id ? "Editar Documento" : "Nuevo Documento de Referencia"}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sube manuales metodológicos o guías técnicas para nutrir el contexto RAG de la IA.
            </p>
          </div>
        </div>

        <Button
          onClick={handleSave}
          disabled={isPending}
          className="gap-1.5 shrink-0 w-full sm:w-auto"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {isPending ? "Indexando vectores..." : initialData?.id ? "Actualizar Documento" : "Guardar e Indexar"}
        </Button>
      </div>

      {/* Main split layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-6 min-h-0 overflow-hidden pb-6">
        {/* Left Column: Form Editor */}
        <Card className="flex flex-col min-h-0 border border-border/80 bg-card/30">
          <CardHeader className="py-4 border-b border-border/50 shrink-0">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" />
              <span>Datos del Documento</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-y-auto p-6 space-y-4 min-h-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="doc-title" className="text-xs font-semibold text-foreground">
                  Título
                </Label>
                <Input
                  id="doc-title"
                  placeholder="Ej. Guía de Escalado de Natación"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={isPending}
                  className="h-9 text-sm pointer-coarse:h-11"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="doc-category" className="text-xs font-semibold text-foreground">
                  Categoría
                </Label>
                <select
                  id="doc-category"
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isPending}
                >
                  <option value="material_tecnico">Material Técnico</option>
                  <option value="zonas">Zonas de Entrenamiento</option>
                  <option value="periodizacion">Periodización</option>
                  <option value="reglamento">Reglamento</option>
                  <option value="general">General</option>
                </select>
              </div>
            </div>

            {/* Alcance: metodología + deporte → evita que el RAG mezcle doctrina */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="doc-methodology" className="text-xs font-semibold text-foreground">
                  Metodología
                </Label>
                <select
                  id="doc-methodology"
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  value={methodologyCode}
                  onChange={(e) => setMethodologyCode(e.target.value)}
                  disabled={isPending}
                >
                  <option value="">Todas las metodologías (transversal)</option>
                  {methodologies.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-muted-foreground leading-normal">
                  Si solo aplica a una metodología, elígela; si vale para todas, deja «transversal».
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="doc-sport" className="text-xs font-semibold text-foreground">
                  Deporte
                </Label>
                <select
                  id="doc-sport"
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  value={sportCode}
                  onChange={(e) => setSportCode(e.target.value)}
                  disabled={isPending}
                >
                  <option value="">Todos los deportes (transversal)</option>
                  {SPORT_OPTIONS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="doc-description" className="text-xs font-semibold text-foreground">
                Descripción corta
              </Label>
              <Input
                id="doc-description"
                placeholder="Ej. Normas generales de escalado e intensidad de natación por zonas."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="doc-source" className="text-xs font-semibold text-foreground">
                Fuente o Referencia (Opcional)
              </Label>
              <Input
                id="doc-source"
                placeholder="Ej. Manual Friel, Coach Principal, etc."
                value={source}
                onChange={(e) => setSource(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
            </div>

            {/* Vigencia: para reglamentos y normativa, no para prosa metodológica
                suelta — ambos campos quedan opcionales a propósito. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="doc-edition" className="text-xs font-semibold text-foreground">
                  Edición / versión (opcional)
                </Label>
                <Input
                  id="doc-edition"
                  placeholder="Ej. Edición 2026, Competition Rules 2026"
                  value={edition}
                  onChange={(e) => setEdition(e.target.value)}
                  disabled={isPending}
                  className="h-9 text-sm pointer-coarse:h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-effective-on" className="text-xs font-semibold text-foreground">
                  Vigente desde (opcional)
                </Label>
                <Input
                  id="doc-effective-on"
                  type="date"
                  value={effectiveOn}
                  onChange={(e) => setEffectiveOn(e.target.value)}
                  disabled={isPending}
                  className="h-9 text-sm pointer-coarse:h-11"
                />
                <p className="text-[10px] text-muted-foreground leading-normal">
                  La fecha hasta la que el CONTENIDO está actualizado — no la fecha de impresión
                  ni la del pie de página del PDF, que pueden no coincidir.
                </p>
              </div>
            </div>

            <div className="space-y-1.5 flex flex-col flex-1 min-h-[350px]">
              <Label htmlFor="doc-markdown" className="text-xs font-semibold text-foreground mb-0.5">
                Contenido del Documento (Markdown)
              </Label>
              <p className="text-[10px] text-muted-foreground leading-normal">
                Usa encabezados <code>## H2</code> y <code>### H3</code> para separar subtemas. Cada sección se convertirá en un fragmento de conocimiento independiente para la IA.
              </p>
              <Textarea
                id="doc-markdown"
                placeholder="# Título del tema&#10;&#10;## Subsección 1&#10;Contenido de la subsección..."
                className="flex-1 font-mono text-sm min-h-[300px] bg-background/50 resize-none p-4 focus-visible:ring-primary/30"
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                disabled={isPending}
              />
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Live Rendered Preview */}
        <Card className="flex flex-col min-h-0 border border-border/80 bg-card/30">
          <CardHeader className="py-4 border-b border-border/50 shrink-0">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Vista Previa del Renderizado</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-y-auto p-6 min-h-0 bg-background/25">
            {markdown.trim() ? (
              <div
                className="markdown-preview"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground py-12">
                <BookOpen className="h-8 w-8 mb-2 opacity-40" />
                <p className="text-xs">El contenido formateado se mostrará aquí en tiempo real.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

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
        }
        .markdown-preview h2 {
          font-size: 1.3rem;
          font-weight: 700;
          margin-top: 1.5rem;
          margin-bottom: 0.75rem;
          color: var(--foreground);
        }
        .markdown-preview h3 {
          font-size: 1.1rem;
          font-weight: 600;
          margin-top: 1.25rem;
          margin-bottom: 0.5rem;
          color: var(--foreground);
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
