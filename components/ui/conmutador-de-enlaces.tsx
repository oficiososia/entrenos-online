/**
 * conmutador-de-enlaces.tsx — EL CONMUTADOR de vista por enlaces: dos o más
 * opciones en una cápsula, la actual resaltada, cada una de 44 px de alto (el
 * dedo del iPad). Son ENLACES (la vista va en la URL y la resuelve el
 * servidor), no pestañas de cliente. Lo usan «Lista · Temporada» de
 * `/athletes` (`components/athletes/vista-de-atletas.tsx`) y «Mapa · Foto» de
 * `/athletes/[id]/temporada`.
 */

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export function ConmutadorDeEnlaces({
  opciones,
  className,
}: {
  opciones: ReadonlyArray<{ clave: string; etiqueta: string; href: string; actual: boolean }>;
  className?: string;
}) {
  return (
    <nav aria-label="Vista" className={cn("inline-flex items-center gap-0.5 self-start rounded-lg border border-border bg-muted/50 p-0.5", className)}>
      {opciones.map((o) => (
        <Link
          key={o.clave}
          href={o.href}
          aria-current={o.actual ? "page" : undefined}
          className={cn(
            "inline-flex h-11 items-center rounded-md px-4 text-sm font-medium transition-colors",
            o.actual ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.etiqueta}
        </Link>
      ))}
    </nav>
  );
}
