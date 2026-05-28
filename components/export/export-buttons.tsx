"use client";

import * as React from "react";
import { Copy, Download, FileSpreadsheet } from "lucide-react";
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
