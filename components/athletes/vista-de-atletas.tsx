/**
 * vista-de-atletas.tsx — El conmutador de vista de `/athletes`: Lista ·
 * Temporada. Son enlaces (`?vista=`, resueltos por el servidor): la lista no
 * paga la consulta de la temporada del equipo, y la vista se puede abrir
 * directamente. Cada opción mide 44 px de alto. La vista y su URL:
 * `lib/athletes/vista-de-atletas.ts`.
 */

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { VISTAS_DE_ATLETAS, hrefDeVista, type VistaDeAtletas } from "@/lib/athletes/vista-de-atletas";

const ETIQUETA: Record<VistaDeAtletas, string> = { lista: "Lista", temporada: "Temporada" };

export function VistaDeAtletasConmutador({
  actual,
  raw,
}: {
  actual: VistaDeAtletas;
  /** Los `searchParams` de la página: el resto de parámetros se conservan. */
  raw: Record<string, string | string[] | undefined>;
}) {
  return (
    <nav aria-label="Vista" className="inline-flex items-center gap-0.5 self-start rounded-lg border border-border bg-muted/50 p-0.5">
      {VISTAS_DE_ATLETAS.map((v) => (
        <Link
          key={v}
          href={hrefDeVista(raw, v)}
          aria-current={actual === v ? "page" : undefined}
          className={cn(
            "inline-flex h-11 items-center rounded-md px-4 text-sm font-medium transition-colors",
            actual === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {ETIQUETA[v]}
        </Link>
      ))}
    </nav>
  );
}
