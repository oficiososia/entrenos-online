"use client";

import * as React from "react";
import { Copy, Download, FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { mensajeParaElCoach } from "@/lib/errores";

/**
 * Baja un fichero del servidor SIN navegar fuera de la página.
 *
 * Antes los dos botones de export creaban un `<a href=…>` y le daban `click()`.
 * El comentario decía «enlace temporal con `download`» pero el atributo
 * `download` NO ESTABA, así que el navegador NAVEGABA a la URL. Cuando el
 * endpoint respondía bien, el `Content-Disposition: attachment` salvaba la
 * situación y el fichero bajaba igual; pero cuando respondía 401/404/400, lo
 * que el entrenador tenía delante era la página entera sustituida por:
 *
 *     {"error":"No encontrado."}
 *
 * Con `fetch` el error se puede LEER y contar: sigue sin haber navegación, y
 * un fallo acaba en un aviso en su idioma en vez de en un JSON a pantalla
 * completa.
 */
async function descargar(url: string, queIntentaba: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch (err) {
    console.error("[export] fetch", url, err);
    toast.error(mensajeParaElCoach(err, queIntentaba));
    return;
  }

  if (!res.ok) {
    // El cuerpo es JSON (`{"error": "..."}`) o texto. Se lee para el REGISTRO
    // y para que la puerta pueda clasificarlo; a la pantalla va la frase.
    const cuerpo = await res.text().catch(() => "");
    console.error("[export] respuesta no-ok", res.status, cuerpo);
    let detalle: unknown = { status: res.status, message: cuerpo };
    try {
      const json = JSON.parse(cuerpo) as { error?: string };
      if (typeof json.error === "string") {
        // Estas rutas ya escriben en español ("No encontrado.", "Falta el
        // parámetro 'id'."). Lo que fallaba no era el idioma, era el envase:
        // un JSON a pantalla completa. Se respeta el texto y se pone en un
        // aviso.
        detalle = { status: res.status, message: json.error };
      }
    } catch {
      // No era JSON; se queda el texto crudo, que la puerta clasificará.
    }
    toast.error(mensajeParaElCoach(detalle, queIntentaba));
    return;
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  // El nombre lo manda el servidor en `Content-Disposition`; con un blob ese
  // encabezado ya no llega al navegador, así que se lee aquí.
  a.download = nombreDeFichero(res) ?? "export";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

/** Saca el nombre del fichero de `Content-Disposition`, si viene. */
function nombreDeFichero(res: Response): string | null {
  const cd = res.headers.get("content-disposition");
  if (!cd) return null;
  const conComillas = /filename="([^"]+)"/i.exec(cd);
  if (conComillas?.[1]) return conComillas[1];
  const sinComillas = /filename=([^;]+)/i.exec(cd);
  return sinComillas?.[1]?.trim() ?? null;
}

type ExportType = "periodization" | "microcycle" | "session";

interface CsvExportButtonProps {
  type: ExportType;
  /** Id de la periodización (ancla de ownership). */
  periodizationId: string;
  /** Para type=microcycle. */
  microcycleId?: string;
  /** Para type=session. */
  assignmentId?: string;
  label: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
  /** Icono: spreadsheet (export grande) o download (export pequeño). */
  icon?: "spreadsheet" | "download";
  /** Tooltip nativo del botón (`title`). Úsalo para aclarar alcance/limitaciones. */
  title?: string;
}

/** Construye la URL del endpoint de descarga CSV. */
function buildExportUrl(props: CsvExportButtonProps): string {
  const params = new URLSearchParams({
    type: props.type,
    id: props.periodizationId,
  });
  if (props.type === "microcycle" && props.microcycleId) {
    params.set("microcycle", props.microcycleId);
  }
  if (props.type === "session" && props.assignmentId) {
    params.set("assignment", props.assignmentId);
  }
  return `/api/export/trainingpeaks?${params.toString()}`;
}

/**
 * Botón de descarga CSV de TrainingPeaks. Baja el fichero con `fetch` + blob
 * (ver `descargar`): no navega fuera de la página, y un fallo del endpoint
 * acaba en un aviso y no en un JSON a pantalla completa.
 */
export function CsvExportButton(props: CsvExportButtonProps) {
  const {
    label,
    variant = "outline",
    size = "sm",
    className,
    icon = "spreadsheet",
    // Por defecto aclara que esto es una hoja de referencia, NO un import a
    // TrainingPeaks: TP no tiene botón de importar CSV para planes
    // (docs/specs/trainingpeaks-export/plan-completo.md §1.2). Sobreescribible
    // por si algún caller quiere un matiz distinto.
    title = "Hoja de referencia (Excel/Sheets) — TrainingPeaks no tiene botón de importar CSV, este fichero no entra solo. Usa Copiar o .zwo para llevar la sesión a TP.",
  } = props;

  function handleClick() {
    void descargar(buildExportUrl(props), "No he podido preparar la hoja de referencia");
  }

  const Icon = icon === "download" ? Download : FileSpreadsheet;

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={handleClick}
      title={title}
    >
      <Icon aria-hidden="true" />
      {label}
    </Button>
  );
}

/** Construye la URL del endpoint de descarga `.zwo`/`.zip`. */
function buildZwoExportUrl(props: CsvExportButtonProps): string {
  const params = new URLSearchParams({ type: props.type, id: props.periodizationId });
  if (props.type === "microcycle" && props.microcycleId) {
    params.set("microcycle", props.microcycleId);
  }
  if (props.type === "session" && props.assignmentId) {
    params.set("assignment", props.assignmentId);
  }
  return `/api/export/trainingpeaks/zwo?${params.toString()}`;
}

/**
 * Botón de descarga `.zwo` (o `.zip` en lote) para TrainingPeaks. Mismo patrón
 * que `CsvExportButton` (`fetch` + blob, ver `descargar`), contra el endpoint
 * `.zwo`. En `session` baja un fichero (`.zwo`, o `.txt` si se degrada); en
 * `microcycle`/`periodization` baja un `.zip` con toda la semana/plan.
 */
export function ZwoExportButton(props: CsvExportButtonProps) {
  const {
    label,
    variant = "outline",
    size = "sm",
    className,
    icon = "download",
    title,
  } = props;

  function handleClick() {
    void descargar(buildZwoExportUrl(props), "No he podido preparar el fichero para TrainingPeaks");
  }

  const Icon = icon === "spreadsheet" ? FileDown : Download;

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={handleClick}
      title={title}
    >
      <Icon aria-hidden="true" />
      {label}
    </Button>
  );
}

interface CopyTextButtonProps {
  /** Texto a copiar al portapapeles. */
  text: string;
  label?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
}

/** Botón "Copiar para TrainingPeaks": copia texto plano al portapapeles. */
export function CopyTextButton({
  text,
  label = "Copiar para TrainingPeaks",
  variant = "outline",
  size = "sm",
  className,
}: CopyTextButtonProps) {
  const [pending, setPending] = React.useState(false);

  async function handleCopy() {
    if (pending) return;
    setPending(true);
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copiado al portapapeles.");
    } catch {
      toast.error("No se pudo copiar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={cn(className)}
      onClick={handleCopy}
      disabled={pending}
    >
      <Copy aria-hidden="true" />
      {label}
    </Button>
  );
}
