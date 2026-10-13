"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search, Edit, Trash2, Loader2, BookOpen, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import {
  deleteDocumentAction,
  getDocumentsAction,
  type DocumentWithChunkCount,
} from "./knowledge-actions";
import { ImportBookDialog } from "./import-book-dialog";
import { citationVigenciaLabel } from "@/lib/knowledge/citation";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

interface KnowledgeClientProps {
  initialDocuments: DocumentWithChunkCount[];
  /** Metodologías activas (code + nombre) para etiquetar y filtrar por alcance. */
  methodologyOptions?: { code: string; name: string }[];
}

/** Deportes para el filtro de alcance (mismo vocabulario que el editor). */
const SPORT_LABELS: Record<string, string> = {
  triathlon: "Triatlón",
  running: "Carrera",
  cycling: "Ciclismo",
  swimming: "Natación",
  duathlon: "Duatlón",
};

export function KnowledgeClient({ initialDocuments, methodologyOptions = [] }: KnowledgeClientProps) {
  const router = useRouter();
  const [documents, setDocuments] = useState<DocumentWithChunkCount[]>(initialDocuments);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  // "all" = todas; "transversal" = sin scope (NULL); o un code concreto.
  const [methodologyFilter, setMethodologyFilter] = useState<string>("all");
  const [sportFilter, setSportFilter] = useState<string>("all");

  const methodologyLabel = (code: string | null): string | null =>
    code ? methodologyOptions.find((m) => m.code === code)?.name ?? code : null;
  const sportLabel = (code: string | null): string | null =>
    code ? SPORT_LABELS[code] ?? code : null;

  // Delete State
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isPending, startTransition] = useTransition();

  const refreshDocs = async () => {
    try {
      const docs = await getDocumentsAction();
      setDocuments(docs);
    } catch (err) {
      console.error("Error refreshing documents:", err);
      toast.error("Error al refrescar la lista de documentos.");
    }
  };

  const handleAddClick = () => {
    router.push("/knowledge/new");
  };

  const handleEditClick = (doc: DocumentWithChunkCount) => {
    router.push(`/knowledge/${doc.id}/edit`);
  };

  const handleDelete = async () => {
    if (!deleteConfirmId) return;
    setIsDeleting(true);
    try {
      const res = await deleteDocumentAction(deleteConfirmId);
      if (res.ok) {
        toast.success("Documento eliminado correctamente.");
        setDeleteConfirmId(null);
        startTransition(() => {
          refreshDocs();
        });
      } else {
        // La action devolvió ok:false sin lanzar excepción.
        const msg = (res as { ok: false; error?: string }).error;
        toast.error(msg ?? "No se pudo eliminar el documento. Inténtalo de nuevo.");
      }
    } catch (error) {
      console.error(error);
      toast.error(mensajeParaElCoach(error, "No he podido eliminar el documento"));
    } finally {
      setIsDeleting(false);
    }
  };

  // Filter Documents
  const filteredDocuments = documents.filter((doc) => {
    const matchesSearch =
      doc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (doc.description && doc.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (doc.source && doc.source.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesCategory = categoryFilter === "all" || doc.category === categoryFilter;

    const matchesMethodology =
      methodologyFilter === "all" ||
      (methodologyFilter === "transversal"
        ? doc.methodology_code === null
        : doc.methodology_code === methodologyFilter);

    const matchesSport =
      sportFilter === "all" ||
      (sportFilter === "transversal"
        ? doc.sport_code === null
        : doc.sport_code === sportFilter);

    return matchesSearch && matchesCategory && matchesMethodology && matchesSport;
  });

  const hasActiveFilters =
    searchQuery !== "" ||
    categoryFilter !== "all" ||
    methodologyFilter !== "all" ||
    sportFilter !== "all";

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case "material_tecnico":
        return (
          <Badge variant="outline" className="bg-blue-500/10 text-blue-500 border-blue-500/20">
            Material Técnico
          </Badge>
        );
      case "zonas":
        return (
          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
            Zonas
          </Badge>
        );
      case "periodizacion":
        return (
          <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20">
            Periodización
          </Badge>
        );
      case "reglamento":
        return (
          <Badge variant="outline" className="bg-rose-500/10 text-rose-500 border-rose-500/20">
            Reglamento
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="bg-slate-500/10 text-slate-500 border-slate-500/20">
            General
          </Badge>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4">
      {/* Search & Actions Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Buscar documento..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 pointer-coarse:h-11"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              variant={categoryFilter === "all" ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setCategoryFilter("all")}
            >
              Todos
            </Button>
            <Button
              variant={categoryFilter === "material_tecnico" ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setCategoryFilter("material_tecnico")}
            >
              Material Técnico
            </Button>
            <Button
              variant={categoryFilter === "zonas" ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setCategoryFilter("zonas")}
            >
              Zonas
            </Button>
            <Button
              variant={categoryFilter === "periodizacion" ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setCategoryFilter("periodizacion")}
            >
              Periodización
            </Button>
            <Button
              variant={categoryFilter === "reglamento" ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setCategoryFilter("reglamento")}
            >
              Reglamento
            </Button>
            <Button
              variant={categoryFilter === "general" ? "secondary" : "ghost"}
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => setCategoryFilter("general")}
            >
              General
            </Button>
          </div>

          {/* Scope filters: methodology + sport */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por metodología"
              value={methodologyFilter}
              onChange={(e) => setMethodologyFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
            >
              <option value="all">Toda metodología</option>
              <option value="transversal">Transversal (sin metodología)</option>
              {methodologyOptions.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por deporte"
              value={sportFilter}
              onChange={(e) => setSportFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
            >
              <option value="all">Todo deporte</option>
              <option value="transversal">Transversal (sin deporte)</option>
              {Object.entries(SPORT_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ImportBookDialog
            methodologies={methodologyOptions}
            onIngested={() => startTransition(() => { refreshDocs(); })}
          />
          <Button onClick={handleAddClick} size="sm" className="gap-1.5 shrink-0">
            <Plus className="h-4 w-4" />
            Añadir Documento
          </Button>
        </div>
      </div>

      {/* Documents Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {isPending && documents.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed rounded-xl bg-card/20 px-4">
            <BookOpen className="h-10 w-10 text-muted-foreground/60 mb-3" />
            <h3 className="text-base font-semibold text-foreground">No se encontraron documentos</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-xs">
              {hasActiveFilters
                ? "Prueba cambiando los filtros o la búsqueda."
                : "Comienza subiendo documentos metodológicos para nutrir el contexto RAG de la IA."}
            </p>
            {!hasActiveFilters && (
              <Button onClick={handleAddClick} size="sm" variant="outline" className="mt-4 gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Subir primer documento
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-6">
            {filteredDocuments.map((doc) => {
              const vigenciaLabel = citationVigenciaLabel({
                documentEdition: doc.edition,
                documentEffectiveOn: doc.effective_on,
              });
              return (
              <Card key={doc.id} className="relative flex flex-col justify-between hover:shadow-xs transition-all border border-border/80 bg-card/30">
                <CardHeader className="relative pb-2 border-b border-border/50">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-1.5">
                      <CardTitle className="line-clamp-2 text-base font-semibold leading-tight text-foreground pr-2 pointer-coarse:py-2">
                        {/* Leer el documento (la misma página que abren las citas). */}
                        <Link
                          href={`/knowledge/${doc.id}`}
                          className="touch-target underline-offset-2 outline-none hover:underline focus-visible:underline"
                        >
                          {doc.title}
                        </Link>
                      </CardTitle>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {getCategoryBadge(doc.category)}
                        {methodologyLabel(doc.methodology_code) && (
                          <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20">
                            {methodologyLabel(doc.methodology_code)}
                          </Badge>
                        )}
                        {sportLabel(doc.sport_code) && (
                          <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20">
                            {sportLabel(doc.sport_code)}
                          </Badge>
                        )}
                        {doc.methodology_code === null && doc.sport_code === null && (
                          <Badge variant="outline" className="bg-slate-500/10 text-slate-400 border-slate-500/20">
                            Transversal
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 -mt-1 -mr-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleEditClick(doc)}
                        title="Editar documento"
                        aria-label={`Editar «${doc.title}»`}
                        className="h-8 w-8 pointer-coarse:size-11 text-muted-foreground hover:text-foreground"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setDeleteConfirmId(doc.id)}
                        title="Eliminar documento"
                        aria-label={`Eliminar «${doc.title}»`}
                        className="h-8 w-8 pointer-coarse:size-11 hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="py-4 flex-1 flex flex-col justify-between gap-4 text-sm">
                  <p className="text-muted-foreground text-xs line-clamp-3 leading-relaxed">
                    {doc.description || "Sin descripción proporcionada."}
                  </p>

                  <div className="flex flex-col gap-1.5 text-xs text-muted-foreground/80 pt-2 border-t border-dashed border-border/60">
                    {doc.source && (
                      <span className="flex items-center gap-1.5 truncate">
                        <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                        <span className="truncate">Fuente: {doc.source}</span>
                      </span>
                    )}
                    {vigenciaLabel && <span className="truncate">{vigenciaLabel}</span>}
                    <span className="flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                      <span>
                        Fragmentos indexados: <span className="font-semibold text-foreground">{doc.chunkCount}</span>
                      </span>
                    </span>
                    <span className="text-[10px] text-muted-foreground/60 mt-1">
                      Modificado: {new Date(doc.updated_at).toLocaleDateString("es-ES")}
                    </span>
                  </div>
                </CardContent>
              </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Alert */}
      <AlertDialog
        open={deleteConfirmId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteConfirmId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar documento de conocimiento?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción es irreversible. Se eliminará permanentemente el documento y todos sus fragmentos indexados. La IA ya no contará con esta información en su base de conocimiento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-1.5"
            >
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isDeleting ? "Eliminando..." : "Sí, eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
