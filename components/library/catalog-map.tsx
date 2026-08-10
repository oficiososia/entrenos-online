/**
 * CatalogMap — el MAPA del catálogo: zona × objetivo, una pantalla, sin scroll.
 *
 * Sustituye a la rejilla de 40 filas × 10 niveles. El eje de nivel no
 * desaparece: se resume. Cada celda dice el nombre de la pieza, el arco de
 * volumen de la escalera y qué peldaños existen (los 10 puntitos); el detalle
 * nivel a nivel vive en su propia pantalla, `/library/celda/...`.
 *
 * Por qué: los 10 niveles enseñaban la misma línea diez veces cambiando un
 * número, porque una escalera es una pieza canónica + una regla de escalado, no
 * diez piezas. Ese 90% de repetición era lo que obligaba a texto de 10-11px y
 * lo que hacía que "no se viera nada".
 *
 * Server Component: son enlaces y datos, no hay estado. La edición vive en la
 * pantalla de la celda.
 */

import Link from "next/link";
import { Plus } from "lucide-react";

import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { cn } from "@/lib/utils";
import { LADDER_HEALTH_TOKENS } from "@/components/library/ladder-health-tokens";
import { cellVolumeRange } from "@/lib/library/catalog-volume";
import {
  buildCatalogMap,
  catalogMapCoverage,
  missingLevelRanges,
  formatMissingLevels,
  type CatalogMapCell,
} from "@/lib/library/catalog-map";
import { SCAFFOLD_OBJECTIVES, SCAFFOLD_LEVELS } from "@/lib/library/catalog-scaffold";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { SidebarDisc } from "@/lib/library/types";

interface CatalogMapProps {
  rows: CatalogSheetRow[];
  activeDisc: SidebarDisc;
}

export function cellHref(disc: SidebarDisc, zone: string, objCode: string): string {
  return `/library/celda/${disc}/${zone}/${objCode}`;
}

export function CatalogMap({ rows, activeDisc }: CatalogMapProps) {
  const cells = buildCatalogMap(rows);
  const coverage = catalogMapCoverage(cells);

  // 8 zonas × 5 objetivos, en el orden del scaffold.
  const byZone = new Map<string, CatalogMapCell[]>();
  for (const cell of cells) {
    const list = byZone.get(cell.zone);
    if (list) list.push(cell);
    else byZone.set(cell.zone, [cell]);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="text-sm text-muted-foreground">
          Cada celda es una escalera de 10 niveles. Ábrela para ver y editar sus
          peldaños.
        </p>
        <p className="text-sm tabular-nums text-muted-foreground">
          <span className="font-medium text-foreground">
            {coverage.coordsFilled}/{coverage.coordsTotal}
          </span>{" "}
          coordenadas
          <span className="mx-2 text-muted-foreground/40">·</span>
          <span className="font-medium text-foreground">
            {coverage.levelsFilled}/{coverage.levelsTotal}
          </span>{" "}
          niveles
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">
            Catálogo por zona y objetivo. Cada celda enlaza con la escalera de
            niveles de esa coordenada.
          </caption>
          <thead className="sticky top-0 z-10 bg-background">
            <tr>
              <th
                scope="col"
                className="w-14 border-b border-r px-2 py-2 text-left text-xs font-medium text-muted-foreground"
              >
                Zona
              </th>
              {SCAFFOLD_OBJECTIVES.map((obj) => (
                <th
                  key={obj.code}
                  scope="col"
                  title={obj.name}
                  className="border-b border-r px-3 py-2 text-left text-sm font-semibold text-foreground last:border-r-0"
                >
                  {obj.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...byZone.entries()].map(([zone, zoneCells]) => (
              <tr key={zone} className="group/row">
                <th
                  scope="row"
                  className="border-b border-r bg-muted/30 px-2 py-2 align-top"
                >
                  <ZoneBadge code={zone as ZoneCode} />
                </th>
                {zoneCells.map((cell) => (
                  <td
                    key={cell.key}
                    className="border-b border-r p-0 align-top last:border-r-0"
                  >
                    <MapCell cell={cell} disc={activeDisc} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Celda                                                                       */
/* -------------------------------------------------------------------------- */

function MapCell({ cell, disc }: { cell: CatalogMapCell; disc: SidebarDisc }) {
  const href = cellHref(disc, cell.zone, cell.objective.code);
  const isEmpty = cell.filledCount === 0;

  if (isEmpty) {
    return (
      <Link
        href={href}
        className={cn(
          "flex h-full min-h-[5.25rem] flex-col items-center justify-center gap-1 p-3",
          "text-muted-foreground/70 transition-colors hover:bg-muted/50 hover:text-foreground",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        )}
      >
        <Plus className="size-4" aria-hidden />
        <span className="text-xs">
          Vacía
          <span className="sr-only">
            {" "}
            — {cell.zone} {cell.objective.name}. Abrir para crearla.
          </span>
        </span>
      </Link>
    );
  }

  const range = cellVolumeRange(cell.low, cell.high);
  const missing = formatMissingLevels(missingLevelRanges(cell));

  return (
    <Link
      href={href}
      className={cn(
        "flex h-full min-h-[5.25rem] flex-col gap-1.5 p-3",
        "transition-colors hover:bg-muted/50",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
    >
      <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
        {cell.name ?? (
          <span className="font-normal italic text-muted-foreground">
            Sin nombre
          </span>
        )}
      </span>

      {range ? (
        <span className="text-xs tabular-nums text-muted-foreground">{range}</span>
      ) : null}

      <LevelDots cell={cell} missing={missing} />

      <CellFlags cell={cell} />
    </Link>
  );
}

/* -------------------------------------------------------------------------- */
/* Los 10 puntos — la escalera de niveles en 88px                              */
/* -------------------------------------------------------------------------- */

function LevelDots({ cell, missing }: { cell: CatalogMapCell; missing: string }) {
  const label =
    missing.length > 0
      ? `${cell.filledCount} de 10 niveles · faltan ${missing}`
      : "Los 10 niveles completos";

  return (
    <span className="mt-auto flex items-center gap-1.5" title={label}>
      <span className="flex gap-[2px]" role="img" aria-label={label}>
        {SCAFFOLD_LEVELS.map((n, i) => (
          <span
            key={n}
            className={cn(
              "h-2.5 w-[6px] rounded-[1px]",
              cell.filled[i] ? "bg-primary" : "bg-muted-foreground/20",
            )}
          />
        ))}
      </span>
      <span
        aria-hidden
        className={cn(
          "text-[11px] tabular-nums",
          cell.filledCount === SCAFFOLD_LEVELS.length
            ? "text-muted-foreground"
            : "font-medium text-foreground",
        )}
      >
        {cell.filledCount}/10
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Avisos — solo cuando hay algo que decir                                     */
/* -------------------------------------------------------------------------- */

function CellFlags({ cell }: { cell: CatalogMapCell }) {
  const flags: Array<{ key: string; text: string; className: string; title: string }> =
    [];

  if (cell.flatLevels > 0 && cell.flatLevels === cell.filledCount) {
    // Plano por dos motivos MUY distintos, y decirlos igual confunde: o hay un
    // solo peldaño por nivel, o hay varios pero con el texto repetido. Lo
    // segundo con el chip "N peldaños" al lado se leía como contradicción.
    const repetidos = cell.peldanos > cell.filledCount;
    flags.push({
      key: "plana",
      text: repetidos ? "peldaños repetidos" : "sin variantes",
      className: LADDER_HEALTH_TOKENS.plana.cell,
      title: repetidos
        ? "Hay varios peldaños por nivel, pero con el mismo texto: no varían nada."
        : "Ningún nivel tiene más de un peldaño: no hay con qué variar el entreno.",
    });
  } else if (cell.flatLevels > 0) {
    flags.push({
      key: "floja",
      text: `${cell.flatLevels} sin variantes`,
      className: LADDER_HEALTH_TOKENS.floja.cell,
      title: `${cell.flatLevels} de ${cell.filledCount} niveles tienen un solo peldaño.`,
    });
  }

  if (cell.peldanos > cell.filledCount) {
    flags.push({
      key: "peldanos",
      text: `${cell.peldanos} peldaños`,
      className: "bg-muted text-muted-foreground",
      title: `${cell.peldanos} variantes repartidas por los ${cell.filledCount} niveles con contenido.`,
    });
  }

  if (cell.colgadas > 0) {
    flags.push({
      key: "colgadas",
      text: `${cell.colgadas} colgadas`,
      className: "bg-muted text-muted-foreground",
      title: "Alternativas guardadas sin sitio en la escalera.",
    });
  }

  if (flags.length === 0) return null;

  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((flag) => (
        <span
          key={flag.key}
          title={flag.title}
          className={cn(
            "rounded px-1.5 py-0.5 text-[11px] leading-tight",
            flag.className,
          )}
        >
          {flag.text}
        </span>
      ))}
    </span>
  );
}
