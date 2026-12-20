/**
 * Los avisos de un bloque: el PUNTO del mapa y el DETALLE de la pantalla del
 * bloque (fase 7, 20-dic). Los dos leen `avisosDelBloque`
 * (`lib/library/avisos-del-bloque.ts`), así que dicen lo mismo.
 *
 * Los monta `catalog-map.tsx` (el punto) y `cell-levels-screen.tsx` (el
 * detalle, en la cabecera del bloque).
 */

import { cn } from "@/lib/utils";
import { avisosDelBloque, esPorRevisar, type AvisoDelBloque } from "@/lib/library/avisos-del-bloque";
import type { CatalogMapCell } from "@/lib/library/catalog-map";

const TONO_DEL_TEXTO: Readonly<Record<AvisoDelBloque["tone"], string>> = {
  problem: "font-medium text-red-700 dark:text-red-400",
  warn: "font-medium text-amber-700 dark:text-amber-400",
  info: "text-muted-foreground",
};

/** El punto del mapa: solo si hay algo que revisar. La frase va en su etiqueta. */
export function PuntoDeRevisar({ cell, className }: { cell: CatalogMapCell; className?: string }) {
  const porRevisar = avisosDelBloque(cell).filter(esPorRevisar);
  if (porRevisar.length === 0) return null;
  const frase = `Tiene algo que revisar: ${porRevisar.map((a) => a.text).join(", ")}`;
  return (
    <span
      role="img"
      aria-label={frase}
      title={frase}
      data-testid="punto-de-revisar"
      className={cn("size-2 shrink-0 rounded-full bg-amber-600 dark:bg-amber-400", className)}
    />
  );
}

/** El detalle dentro del bloque: cada aviso con su frase entera, en una línea. */
export function AvisosDelBloque({ cell }: { cell: CatalogMapCell }) {
  const avisos = avisosDelBloque(cell);
  if (avisos.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" aria-label="Avisos del bloque">
      {avisos.map((a) => (
        <li key={a.key} className="flex items-center gap-1.5">
          {esPorRevisar(a) ? (
            <span aria-hidden className="size-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
          ) : null}
          <span title={a.title} className={TONO_DEL_TEXTO[a.tone]}>
            {a.text}
          </span>
        </li>
      ))}
    </ul>
  );
}
