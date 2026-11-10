/**
 * conmutador-de-enlaces.tsx — EL CONMUTADOR de vista por enlaces: dos o más
 * opciones en una cápsula, la actual resaltada, cada una de 44 px de alto (el
 * dedo del iPad). Son ENLACES (la vista va en la URL y la resuelve el
 * servidor), no pestañas de cliente. Lo usan «Lista · Temporada» de
 * `/athletes` (`components/athletes/vista-de-atletas.tsx`), «Mapa · Foto» de
 * `/athletes/[id]/temporada` y las pestañas de la ficha del atleta
 * (`components/athletes/pestanas-de-la-ficha.tsx`).
 */

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export function ConmutadorDeEnlaces({
  opciones,
  className,
  etiqueta = "Vista",
}: {
  opciones: ReadonlyArray<{ clave: string; etiqueta: string; href: string; actual: boolean; ayuda?: string }>;
  className?: string;
  /** El nombre accesible del grupo de enlaces. */
  etiqueta?: string;
}) {
  return (
    <nav aria-label={etiqueta} className={cn("concentrica inline-flex items-center gap-0.5 self-start border border-border bg-muted/50 p-0.5 [--borde:1px] [--relleno:2px]", className)}>
      {opciones.map((o) => (
        <Link
          key={o.clave}
          href={o.href}
          aria-current={o.actual ? "page" : undefined}
          data-ayuda={o.ayuda}
          className={cn(
            "foco inline-flex h-11 shrink-0 items-center rounded-interior px-4 text-sm font-medium transition-colors",
            o.actual ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.etiqueta}
        </Link>
      ))}
    </nav>
  );
}
