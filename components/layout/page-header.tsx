import * as React from "react";

import { CabeceraDeMarca, IslaDeAcciones } from "@/components/layout/cabecera-de-marca";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  /** Título de la pantalla (h1), en Barlow sobre la cabecera de marca. */
  title: string;
  /** Subtítulo opcional, en blanco sobre el degradado. */
  description?: React.ReactNode;
  /** Acciones a la derecha (CTA, diálogos…), en la isla blanca. */
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Cabecera de página canónica. Desde el barrido de estilo (21-dic-2026) es la
 * CABECERA DE MARCA compacta (`CabeceraDeMarca`, degradado Profundo → Abismo,
 * título en Barlow) con las acciones en su isla blanca (`IslaDeAcciones`), así
 * que todas las pantallas que la usan (Agentes IA, Conocimiento,
 * Metodologías, «Más» de la temporada, «solo entrenadores») salen con el
 * mismo color que Biblioteca, Temporada e Inicio sin tocarlas una a una.
 */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <CabeceraDeMarca
      comoH1
      compacta
      titulo={title}
      detalle={description ? <p className="max-w-[75ch] text-pretty">{description}</p> : undefined}
      acciones={actions ? <IslaDeAcciones>{actions}</IslaDeAcciones> : undefined}
      className={cn("mb-4", className)}
    />
  );
}
