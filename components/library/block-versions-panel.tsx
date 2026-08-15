/**
 * BlockVersionsPanel — Linaje de versiones de una pieza (workout_block).
 *
 * Hace VISIBLE la genealogía que se escribe en `workouts.parent_workout_id` y
 * `workouts.source` pero que hasta ahora no se leía en ninguna UI. Lista cada
 * variación con:
 * - su índice (#N, ancla a `#peldano-N` de la escalera),
 * - un BADGE de procedencia, SIEMPRE (ver lib/library/version-lineage.ts),
 * - "derivado de #M" cuando deriva de otra variación (enlace al ancla del padre).
 *
 * El badge ya no puede faltar. Antes, `source` NULL no pintaba nada y se
 * etiquetaba "Base", que el ojo lee como «esto es del entrenador» — que es
 * justo la afirmación falsa que costó descubrir que 90 filas «base» las había
 * sembrado una migración. Ahora lo que no se sabe se pinta como "Sin
 * determinar", en rojo, porque no saberlo es peor que saberlo generado.
 *
 * Se OMITE por completo cuando TODA la pieza es del entrenador y nada deriva de
 * nada — ahí no hay nada que avisar.
 */

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import {
  resolveLineages,
  hasVersionLineage,
  badgeForSource,
  type LineageInput,
} from "@/lib/library/version-lineage";

interface BlockVersionsPanelProps {
  /** Todas las variaciones de la pieza (workouts), en cualquier orden. */
  rungs: LineageInput[];
}

export function BlockVersionsPanel({ rungs }: BlockVersionsPanelProps) {
  // Sin linaje interesante (todo base/catálogo) → no renderizamos nada.
  if (!hasVersionLineage(rungs)) return null;

  const lineages = resolveLineages(rungs);
  const sorted = [...rungs].sort(
    (a, b) => a.variation_index - b.variation_index,
  );

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Versiones
      </h2>
      <ul className="space-y-1.5">
        {sorted.map((w) => {
          const lineage = lineages.get(w.id);
          const badge = lineage?.badge ?? badgeForSource(w.source);
          const parentIdx = lineage?.parentVariationIndex ?? null;
          return (
            <li
              key={w.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
            >
              <a
                href={`#peldano-${w.variation_index}`}
                className="font-mono text-[13px] tabular-nums text-foreground underline-offset-2 hover:underline"
              >
                #{w.variation_index}
              </a>
              <Badge
                variant={badge.variant}
                className="h-4 px-1.5 py-0 text-[10px]"
                title={badge.title}
              >
                {badge.label}
              </Badge>
              {parentIdx != null && (
                <a
                  href={`#peldano-${parentIdx}`}
                  className="font-mono text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  title={`Deriva del peldaño ${parentIdx}`}
                >
                  derivado de #{parentIdx}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
