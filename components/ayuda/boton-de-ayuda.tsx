"use client";

/**
 * boton-de-ayuda.tsx — El botón «Ayuda» que abre «¿Qué quieres hacer?». Vive
 * arriba del lateral, bajo «Buscar…» (`sidebar-content.tsx`), y como icono en
 * la barrita móvil (`mobile-sidebar.tsx`): visible en todas las pantallas.
 * Plegado el lateral (`riel:`), se queda en el icono.
 */

import * as React from "react";
import { CircleHelp } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAyuda } from "@/components/ayuda/proveedor-de-ayuda";

export function BotonDeAyuda({
  soloIcono,
  onAbrir,
  className,
}: {
  soloIcono?: boolean;
  /** Antes de abrir el panel (el cajón móvil lo usa para cerrarse). */
  onAbrir?: () => void;
  className?: string;
}) {
  const { abrirPanel } = useAyuda();
  return (
    <button
      type="button"
      data-ayuda="boton-de-ayuda"
      onClick={() => {
        onAbrir?.();
        abrirPanel();
      }}
      aria-label="Ayuda: ¿qué quieres hacer?"
      className={cn(
        "flex min-h-11 min-w-11 items-center gap-2 rounded-md text-sm text-muted-foreground transition-colors",
        "hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:bg-muted",
        soloIcono ? "justify-center" : "w-full px-3 text-left riel:justify-center riel:px-0",
        className,
      )}
    >
      <CircleHelp aria-hidden="true" className="size-4 shrink-0" />
      {soloIcono ? null : <span className="flex-1 truncate riel:sr-only">¿Qué quieres hacer?</span>}
    </button>
  );
}
