"use client";

/**
 * MAPA DE CALOR de la hoja — las 400 coordenadas (8 zonas × 5 objetivos × 10
 * niveles) coloreadas por la SALUD de su escalera.
 *
 * Es la portada de la hoja, no una pantalla nueva: se activa desde el mismo
 * conmutador que los modos de progresión, comparte la columna de etiquetas y
 * las bandas de zona, y al hacer clic en una celda se vuelve a la rejilla con
 * el editor de ESA celda abierto. Cero navegación duplicada.
 *
 * Lo que colorea NO es el relleno (eso ya lo dice el contador «N/400») sino si
 * la escalera de cada celda progresa de verdad. Es la pregunta que el contador
 * esconde: una zona puede estar «llena» y ser toda relleno plano.
 *
 * Todas las zonas van desplegadas a propósito — el valor de esta vista es ver
 * las 40 filas de golpe; plegar las vacías (lo que sí hace la rejilla, donde
 * estorban) borraría justo la parte del mapa que informa de un hueco.
 */

import * as React from "react";

import { ZoneBadge } from "@/components/domain/zone-badge";
import type { ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import type { CatalogSheetRow } from "@/lib/library/queries";
import {
  classifyLadderHealth,
  countHealth,
  LADDER_HEALTH_ORDER,
  type LadderHealthVerdict,
} from "@/lib/library/ladder-health";
import {
  LADDER_HEALTH_TOKENS,
  ladderHealthCellLabel,
} from "@/components/library/ladder-health-tokens";
import {
  buildScaffoldColumns,
  cellKey,
  SCAFFOLD_ZONE_CODES,
} from "@/lib/library/catalog-scaffold";

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export interface CatalogHeatmapProps {
  rows: CatalogSheetRow[];
  /** Vuelve a la rejilla con esta celda seleccionada y en edición. */
  onSelectCell: (coord: { zone: ZoneCode; objCode: string; level: number }) => void;
}

/** Una celda ya resuelta: coordenada + veredicto. */
interface HeatCell {
  key: string;
  zone: ZoneCode;
  objCode: string;
  objName: string;
  level: number;
  verdict: LadderHealthVerdict;
}

/**
 * Resuelve las 400 celdas UNA vez por cambio de `rows`. Es lógica pura sobre
 * datos ya medidos (`classifyLadderHealth` no recalcula dureza), pero son 400
 * clasificaciones y el componente re-renderiza con cada scroll del contenedor.
 */
function useHeatCells(rows: CatalogSheetRow[]): HeatCell[] {
  return React.useMemo(() => {
    const lookup = new Map<string, CatalogSheetRow>();
    for (const row of rows) {
      lookup.set(cellKey(row.zone_code, row.obj_code, row.level_n), row);
    }
    const cells: HeatCell[] = [];
    for (const col of buildScaffoldColumns()) {
      for (const level of LEVELS) {
        const key = cellKey(col.zone, col.objective.code, level);
        const row = lookup.get(key);
        cells.push({
          key,
          zone: col.zone,
          objCode: col.objective.code,
          objName: col.objective.short,
          level,
          verdict: classifyLadderHealth({
            rungs: row?.peldanos.length ?? 0,
            span: row?.hardness_span ?? null,
            mechanic: row?.progression_mechanic ?? null,
          }),
        });
      }
    }
    return cells;
  }, [rows]);
}

export function CatalogHeatmap({ rows, onSelectCell }: CatalogHeatmapProps) {
  const cells = useHeatCells(rows);

  const counts = React.useMemo(
    () => countHealth(cells.map((c) => c.verdict)),
    [cells],
  );
  const total = cells.length;

  // Filas del mapa = las 40 combinaciones, agrupadas por zona.
  const byRow = React.useMemo(() => {
    const map = new Map<string, HeatCell[]>();
    for (const cell of cells) {
      const rowKey = `${cell.zone}__${cell.objCode}`;
      const list = map.get(rowKey);
      if (list) list.push(cell);
      else map.set(rowKey, [cell]);
    }
    return map;
  }, [cells]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Leyenda + conteo. El % va al lado del número porque «56 planas» no
          dice nada sin saber sobre cuántas. */}
      <ul
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground"
        aria-label="Leyenda del mapa de salud"
      >
        {LADDER_HEALTH_ORDER.map((health) => {
          const token = LADDER_HEALTH_TOKENS[health];
          const n = counts[health];
          return (
            <li key={health} className="inline-flex items-center gap-1.5">
              <span
                className={cn("inline-block size-3 rounded-sm", token.swatch)}
                aria-hidden="true"
              />
              <span className="font-medium text-foreground">{token.label}</span>
              <span className="tabular-nums">
                {n} · {Math.round((n / total) * 100)}%
              </span>
            </li>
          );
        })}
        <li className="ml-auto tabular-nums">
          {total} coordenadas · el número de cada celda es el recorrido de
          dureza de su escalera
        </li>
      </ul>

      <div className="min-h-0 flex-1 overflow-auto rounded-md border">
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-xs"
          data-testid="catalog-heatmap"
        >
          <caption className="sr-only">
            Salud de la escalera de cada coordenada del catálogo: zona y
            objetivo en las filas, nivel N1 a N10 en las columnas.
          </caption>
          <colgroup>
            <col style={{ width: "160px" }} />
            {LEVELS.map((l) => (
              <col key={l} style={{ width: "9%" }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-0 z-40 border-b border-r bg-background px-2 py-1.5 text-left text-[10px] font-medium text-foreground/70"
              >
                Zona / Objetivo
              </th>
              {LEVELS.map((level) => (
                <th
                  key={level}
                  scope="col"
                  className={cn(
                    "sticky top-0 z-20 border-b border-r px-1 py-1.5 text-center text-[10px] font-semibold",
                    level === 10
                      ? "bg-primary/10 text-primary"
                      : "bg-background text-muted-foreground",
                  )}
                >
                  <LevelBadge n={level} size="sm" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SCAFFOLD_ZONE_CODES.map((zone) => {
              const zoneRows = [...byRow.entries()].filter(([k]) =>
                k.startsWith(`${zone}__`),
              );
              return (
                <React.Fragment key={zone}>
                  {zoneRows.map(([rowKey, rowCells], objIdx) => {
                    const isLastObj = objIdx === zoneRows.length - 1;
                    return (
                      <tr key={rowKey} className="group/row">
                        <th
                          scope="row"
                          className={cn(
                            "sticky left-0 z-10 border-r bg-background px-2 py-0 text-left font-normal",
                            isLastObj ? "border-b-2 border-b-border" : "border-b",
                            "transition-colors duration-150 group-hover/row:bg-accent/30",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <ZoneBadge code={zone} size="sm" />
                            <span className="truncate text-[11px] text-foreground/80">
                              {rowCells[0]?.objName ?? ""}
                            </span>
                          </div>
                        </th>
                        {rowCells.map((cell) => (
                          <HeatCellButton
                            key={cell.key}
                            cell={cell}
                            isLastObj={isLastObj}
                            onSelect={onSelectCell}
                          />
                        ))}
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Una celda del mapa. Memoizada: son 400 y el padre re-renderiza al abrir
 * cualquier diálogo de la hoja; sin esto se repintarían las 400 cada vez.
 */
const HeatCellButton = React.memo(function HeatCellButton({
  cell,
  isLastObj,
  onSelect,
}: {
  cell: HeatCell;
  isLastObj: boolean;
  onSelect: CatalogHeatmapProps["onSelectCell"];
}) {
  const token = LADDER_HEALTH_TOKENS[cell.verdict.health];
  const label = ladderHealthCellLabel(cell.verdict, {
    zone: cell.zone,
    objective: cell.objName,
    level: cell.level,
  });

  return (
    <td
      className={cn(
        "border-r border-r-border/40 p-0 align-middle",
        isLastObj ? "border-b-2 border-b-border" : "border-b",
      )}
    >
      <button
        type="button"
        onClick={() =>
          onSelect({ zone: cell.zone, objCode: cell.objCode, level: cell.level })
        }
        title={label}
        aria-label={label}
        data-health={cell.verdict.health}
        data-testid={`heat-${cell.key}`}
        className={cn(
          "flex h-6 w-full min-w-[44px] cursor-pointer items-center justify-center",
          "text-[10px] font-semibold tabular-nums leading-none",
          "transition-[filter] duration-150 hover:brightness-95 dark:hover:brightness-125",
          "focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          token.cell,
        )}
      >
        {/* El recorrido, en número: la información NO depende del color.
            `—` = vacía · `?` = sin escalera medible. */}
        {cell.verdict.chip}
      </button>
    </td>
  );
});
