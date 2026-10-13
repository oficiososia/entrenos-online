"use client";

import React, { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BookUp, Loader2, Upload, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import { ingestLongDocumentAction } from "@/lib/knowledge/ingest";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

interface ImportBookDialogProps {
  /** Metodologías activas (code + nombre) para el selector de alcance. */
  methodologies?: { code: string; name: string }[];
  /** Llamado tras una ingesta correcta para refrescar el listado. */
  onIngested?: () => void;
}

/** Deportes para el selector de alcance (mismo vocabulario que el editor). */
const SPORT_OPTIONS: { code: string; label: string }[] = [
  { code: "triathlon", label: "Triatlón" },
  { code: "running", label: "Carrera" },
  { code: "cycling", label: "Ciclismo" },
  { code: "swimming", label: "Natación" },
  { code: "duathlon", label: "Duatlón" },
];

/** Extensiones de fichero soportadas hoy (texto plano / markdown). */
const ACCEPTED_FILE_TYPES = ".txt,.md,.markdown,text/plain,text/markdown";

/**
 * Diálogo de ingesta masiva: importar un documento largo / libro completo al RAG.
 *
 * Admite pegar texto/markdown largo (sin el límite práctico del editor corto) o
 * subir un fichero .txt/.md (se lee en el cliente y se manda como texto).
 * Reusa el pipeline chunk+embed vía `ingestLongDocumentAction`.
 *
 * TODO(pdf/epub): cuando se añada una dependencia de extracción de texto
 * (p. ej. unpdf para PDF o epub2 para EPUB), el punto de extensión es
 * `extractTextFromFile`: extraer el texto → asignarlo a `content` → mismo
 * pipeline. No se añade una dependencia pesada sin aviso explícito.
 */
export function ImportBookDialog({ methodologies = [], onIngested }: ImportBookDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("general");
  const [mode, setMode] = useState<"book" | "normative">("book");
  const [description, setDescription] = useState("");
  const [source, setSource] = useState("");
  const [content, setContent] = useState("");
  const [methodologyCode, setMethodologyCode] = useState("");
  const [sportCode, setSportCode] = useState("");
  const [edition, setEdition] = useState("");
  const [effectiveOn, setEffectiveOn] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);

  const resetForm = () => {
    setTitle("");
    setCategory("general");
    setMode("book");
    setDescription("");
    setSource("");
    setContent("");
    setMethodologyCode("");
    setSportCode("");
    setEdition("");
    setEffectiveOn("");
    setFileName(null);
  };

  /**
   * Al pasar a "Reglamento", sugiere la categoría "reglamento" — solo si el
   * coach no ha tocado ya la categoría (sigue en el valor por defecto
   * "general"). Es una sugerencia, no una regla: el coach puede cambiarla
   * después sin que el modo de troceo se vea afectado (son independientes a
   * propósito — un resumen en prosa SOBRE un reglamento no debe trocearse
   * por artículo, así que acoplar ambos campos habría sido un error).
   */
  const handleModeChange = (next: "book" | "normative") => {
    setMode(next);
    if (next === "normative" && category === "general") setCategory("reglamento");
  };

  /**
   * Punto de extensión para formatos: hoy solo texto plano / markdown (se lee
   * directamente). PDF/EPUB requerirían extracción previa (ver TODO arriba).
   */
  const extractTextFromFile = async (file: File): Promise<string> => {
    const name = file.name.toLowerCase();
    const isTextLike =
      name.endsWith(".txt") ||
      name.endsWith(".md") ||
      name.endsWith(".markdown") ||
      file.type.startsWith("text/");
    if (!isTextLike) {
      throw new Error(
        "Por ahora solo se admiten ficheros .txt y .md. Para PDF/EPUB, copia y pega el texto.",
      );
    }
    return file.text();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await extractTextFromFile(file);
      setContent(text);
      setFileName(file.name);
      // Autocompleta el título con el nombre del fichero si está vacío.
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(txt|md|markdown)$/i, ""));
      }
      toast.success(`Fichero «${file.name}» cargado (${text.length.toLocaleString("es-ES")} caracteres).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo leer el fichero.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("El título es obligatorio.");
      return;
    }
    if (!content.trim()) {
      toast.error("Pega el texto del documento o sube un fichero .txt/.md.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await ingestLongDocumentAction({
          title,
          category,
          mode,
          description,
          source,
          content,
          methodology_code: methodologyCode || null,
          sport_code: sportCode || null,
          edition: edition || null,
          effective_on: effectiveOn || null,
        });
        if (res.ok) {
          toast.success(
            res.replaced
              ? `Documento reemplazado y reindexado: ${res.chunkCount} fragmentos.`
              : `Libro importado e indexado: ${res.chunkCount} fragmentos creados.`,
          );
          setOpen(false);
          resetForm();
          onIngested?.();
          router.refresh();
        }
      } catch (error) {
        console.error(error);
        toast.error(mensajeParaElCoach(error, "No he podido importar el documento"));
      }
    });
  };

  const charCount = content.length;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!isPending) setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5 shrink-0" />
        }
      >
        <BookUp className="h-4 w-4" />
        Importar libro
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookUp className="h-5 w-5 text-primary" />
            Importar documento largo / libro
          </DialogTitle>
          <DialogDescription>
            Pega un libro o capítulo completo, o sube un fichero .txt/.md. Se trocea
            por capítulos y secciones y se indexa en el RAG. Re-importar el mismo título
            reemplaza sus fragmentos.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="book-title" className="text-xs font-semibold">
                Título
              </Label>
              <Input
                id="book-title"
                placeholder="Ej. Triathlete's Training Bible (Friel)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-category" className="text-xs font-semibold">
                Categoría
              </Label>
              <select
                id="book-category"
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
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

          {/* Tipo de documento → qué troceador usa la ingesta. Independiente
              de la categoría a propósito (ver handleModeChange): un libro
              puede categorizarse "reglamento" sin trocearse por artículo, y
              viceversa. */}
          <div className="space-y-1.5">
            <Label htmlFor="book-mode" className="text-xs font-semibold">
              Tipo de documento
            </Label>
            <select
              id="book-mode"
              className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as "book" | "normative")}
              disabled={isPending}
            >
              <option value="book">Libro / documento largo (por capítulos)</option>
              <option value="normative">Reglamento / normativa (por artículo)</option>
            </select>
            <p className="text-[10px] text-muted-foreground leading-normal">
              {mode === "normative"
                ? "Trocea por número de capítulo/artículo (\"2.1. DEPORTISTAS\", \"Artículo 5\") en vez de por encabezados. Usa esto para reglamentos convertidos de PDF."
                : "Trocea por encabezados Markdown (# / ## / ###). Usa esto para libros y manuales con esa estructura."}
            </p>
          </div>

          {/* Alcance: metodología + deporte → aislamiento de doctrina */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="book-methodology" className="text-xs font-semibold">
                Metodología
              </Label>
              <select
                id="book-methodology"
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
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
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-sport" className="text-xs font-semibold">
                Deporte
              </Label>
              <select
                id="book-sport"
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-sm pointer-coarse:h-11 pointer-coarse:text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="book-description" className="text-xs font-semibold">
                Descripción corta (opcional)
              </Label>
              <Input
                id="book-description"
                placeholder="Ej. Manual de periodización por fases"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-source" className="text-xs font-semibold">
                Fuente / Referencia (opcional)
              </Label>
              <Input
                id="book-source"
                placeholder="Ej. Joe Friel, VeloPress"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
            </div>
          </div>

          {/* Vigencia: pensado para reglamentos — un libro de metodología puede
              dejarlo en blanco sin problema (columnas opcionales). */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="book-edition" className="text-xs font-semibold">
                Edición / versión (opcional)
              </Label>
              <Input
                id="book-edition"
                placeholder="Ej. Edición 2026, Competition Rules 2026"
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-effective-on" className="text-xs font-semibold">
                Vigente desde (opcional)
              </Label>
              <Input
                id="book-effective-on"
                type="date"
                value={effectiveOn}
                onChange={(e) => setEffectiveOn(e.target.value)}
                disabled={isPending}
                className="h-9 text-sm pointer-coarse:h-11"
              />
              <p className="text-[10px] text-muted-foreground leading-normal">
                La fecha hasta la que el CONTENIDO está actualizado — no la de impresión ni la
                del pie de página del PDF, que pueden no coincidir.
              </p>
            </div>
          </div>

          {/* Subir fichero */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Subir fichero (.txt / .md)</Label>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_FILE_TYPES}
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
                disabled={isPending}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => fileInputRef.current?.click()}
                disabled={isPending}
              >
                <Upload className="h-4 w-4" />
                Elegir fichero
              </Button>
              {fileName && (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  {fileName}
                </span>
              )}
            </div>
            <p className="text-[10px] text-muted-foreground leading-normal">
              Para PDF o EPUB, copia y pega el texto en el campo de abajo (la extracción
              automática llegará más adelante).
            </p>
          </div>

          {/* Pegar texto */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="book-content" className="text-xs font-semibold">
                Texto / Markdown del documento
              </Label>
              <span className="text-[10px] text-muted-foreground">
                {charCount.toLocaleString("es-ES")} caracteres
              </span>
            </div>
            <p className="text-[10px] text-muted-foreground leading-normal">
              Usa <code># H1</code> para capítulos y <code>## H2</code> / <code>### H3</code> para
              secciones. Las secciones largas se subdividen automáticamente.
            </p>
            <Textarea
              id="book-content"
              placeholder="# Capítulo 1&#10;&#10;## Sección&#10;Texto del libro..."
              className="font-mono text-sm min-h-[220px] bg-background/50 resize-y p-4 focus-visible:ring-primary/30"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={isPending}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="gap-1.5">
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BookUp className="h-4 w-4" />
              )}
              {isPending ? "Troceando e indexando..." : "Importar e indexar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
