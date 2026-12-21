/**
 * conmutador-de-enlaces.tsx — EL CONMUTADOR de vista por enlaces: dos o más
 * opciones en una cápsula, la actual resaltada, cada una de 44 px de alto (el
 * dedo del iPad; 38 con ratón, como el segmentado de iOS). Son ENLACES (la vista va en la URL y la resuelve el
 * servidor), no pestañas de cliente. Lo usan «Lista · Temporada» de
 * `/athletes` (`components/athletes/vista-de-atletas.tsx`), «Mapa · Foto» de
 * `/athletes/[id]/temporada` y las pestañas de la ficha del atleta
 * (`components/athletes/pestanas-de-la-ficha.tsx`).
 */

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Las clases del SEGMENTADO de iOS, para los grupos de botones o enlaces que
 * no pasan por `ConmutadorDeEnlaces` (periodos de Carga, agrupación…): la
 * cápsula gris y el segmento actual en blanco con su sombra, como en el
 * canvas del rediseño. Sustituyen a los grupos con borde gris (21-dic-2026).
 */
export const claseCapsulaSegmentada =
  "concentrica inline-flex max-w-full flex-wrap items-center gap-0.5 self-start rounded-[11px] bg-secondary p-[3px] [--relleno:3px]";

export function claseSegmento(actual: boolean): string {
  return cn(
    "foco inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-interior px-3.5 text-sm tabular-nums text-foreground transition-colors pointer-coarse:h-11",
    actual ? "bg-card font-semibold shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-[#636366]" : "hover:bg-card/50",
  );
}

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
    <nav aria-label={etiqueta} className={cn("concentrica inline-flex items-center gap-0.5 self-start rounded-[11px] bg-secondary p-[3px] [--relleno:3px]", className)}>
      {opciones.map((o) => (
        <Link
          key={o.clave}
          href={o.href}
          aria-current={o.actual ? "page" : undefined}
          data-ayuda={o.ayuda}
          transitionTypes={["segmento"]}
          className={cn(
            "foco inline-flex h-[38px] shrink-0 items-center justify-center rounded-interior px-4 text-[15px] text-foreground transition-colors pointer-coarse:h-11",
            o.actual ? "bg-card font-semibold shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-[#636366]" : "hover:bg-card/50",
          )}
        >
          {o.etiqueta}
        </Link>
      ))}
    </nav>
  );
}
