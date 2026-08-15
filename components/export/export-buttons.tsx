"use client";

import * as React from "react";
import { Copy, Download, FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
 * Botón de descarga CSV de TrainingPeaks. Dispara la descarga creando un
 * enlace temporal con `download` (no navega fuera de la página).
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
    const url = buildExportUrl(props);
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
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
 * que `CsvExportButton` (enlace temporal con `download`), contra el endpoint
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
    const url = buildZwoExportUrl(props);
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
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
