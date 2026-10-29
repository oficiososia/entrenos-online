import * as React from "react";

import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** Título de la pantalla (h1). 28px / 700, según MASTER.md (Nexo). */
  title: string;
  /** Subtítulo opcional. Acepta nodos (p.ej. contadores en mono). */
  description?: React.ReactNode;
  /** Acciones a la derecha (CTA, diálogos…). */
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Cabecera de página canónica del sistema de diseño (ver
 * design-system/entrenos-online/MASTER.md §4: titular 28px / 700, -0.025em).
 *
 * Unifica el patrón repetido en todas las secciones (título + subtítulo +
 * acciones) para que Biblioteca, Periodización, Agentes y Conocimiento se vean
 * coherentes. Reemplaza los h1 ad-hoc con `font-extrabold`/márgenes dispares.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "mb-6 flex shrink-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-bold tracking-[-0.025em] text-foreground">
          {title}
        </h1>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
