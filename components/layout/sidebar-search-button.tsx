"use client";

import * as React from "react";
import { Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { openCommandPalette } from "@/components/layout/command-palette";

interface SidebarSearchButtonProps {
  /** Antes de abrir la paleta (el cajón móvil lo usa para cerrarse). */
  onOpen?: () => void;
  /** Solo icono (la barrita móvil). */
  soloIcono?: boolean;
  className?: string;
}

/** El sistema operativo no cambia: no hay nada a lo que suscribirse. */
const sinSuscripcion = () => () => {};

/**
 * Botón «Buscar… Ctrl K» que abre la paleta de comandos. Vive arriba del
 * lateral (y como icono en la barrita móvil); el atajo de teclado lo escucha
 * la propia paleta (`command-palette.tsx`), esté donde esté este botón.
 *
 * En el carril de iconos (`riel:`) se queda en la lupa: el texto pasa a
 * `sr-only` y el `aria-label` sigue diciendo qué hace.
 */
export function SidebarSearchButton({ onOpen, soloIcono, className }: SidebarSearchButtonProps) {
  // El modificador depende del sistema, que el servidor no conoce: el servidor
  // pinta «Ctrl K» y el cliente lo corrige al hidratar sin desajuste.
  const shortcutLabel = React.useSyncExternalStore(
    sinSuscripcion,
    () => (/Mac|iPod|iPhone|iPad/i.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );

  return (
    <button
      type="button"
      onClick={() => {
        onOpen?.();
        openCommandPalette();
      }}
      aria-label={`Buscar (${shortcutLabel})`}
      className={cn(
        "group flex min-h-11 min-w-11 items-center gap-2 rounded-md text-sm text-muted-foreground transition-colors",
        "hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        soloIcono
          ? "justify-center"
          : "w-full border border-input bg-background px-3 text-left riel:justify-center riel:border-transparent riel:bg-transparent riel:px-0",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-4 shrink-0 group-hover:text-foreground" />
      {soloIcono ? null : (
        <>
          <span className="flex-1 truncate riel:sr-only">Buscar…</span>
          <kbd className="pointer-events-none inline-flex h-5 select-none items-center rounded border border-border bg-muted px-1.5 font-mono text-xs font-medium text-muted-foreground riel:hidden">
            {shortcutLabel}
          </kbd>
        </>
      )}
    </button>
  );
}
