"use client";

/**
 * CatalogSheet — "Hoja del catálogo" (vista única, full-width, editable).
 *
 * Excel-like scaffold: EVERY (zone × objective × level) coordinate is a cell,
 * rendered whether or not a block exists. The coach fills cells with coach
 * notation; each save upserts the block for that cell.
 *
 *   Columns = Zona (Z1..Z8) › Objetivo (5 por zona) — 40 columnas
 *   Rows    = Nivel N1..N10
 *
 * Interaction model (Data-Dense + Drill-Down + Excel primitives):
 *   - Click a cell → inline notation editor (popover) with live parse preview.
 *   - Enter saves and advances to the cell below (fast top-down data entry).
 *   - When NOT editing, the grid is keyboard-driven (Excel-style):
 *       · Arrows move the active cell, Enter/F2 edits it.
 *       · Ctrl/Cmd+D fills the active cell's notation down its level column.
 *       · Ctrl/Cmd+C copies, Ctrl/Cmd+V / paste-from-Excel writes a block of
 *         cells starting at the active cell (Tab = next column, newline = next
 *         level). Delete/Backspace clears.
 *   - The editor also has "Rellenar ↓" to apply one notation across the levels.
 *   - Filled cells link to the block detail (escalera/progresión).
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  CornerDownLeft,
  ExternalLink,
  Layers,
  Lock,
  LockOpen,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";

import { ZoneBadge } from "@/components/domain/zone-badge";
import type { ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { NotationInput } from "@/components/library/notation-input";
import type { NotationDisciplineCode } from "@/components/library/notation-input";
import { Textarea } from "@/components/ui/textarea";
import { formatVolume, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CatalogSheetRow } from "@/lib/library/queries";
import type { SidebarDisc } from "@/lib/library/types";
import {
  buildScaffoldColumns,
  cellKey,
  SCAFFOLD_LEVELS,
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
  OBJECTIVES_PER_ZONE,
} from "@/lib/library/catalog-scaffold";
import {
  upsertCatalogCell,
  upsertCatalogCellsBatch,
  clearCatalogCell,
  clearCatalogCellsBatch,
  setCatalogLadder,
  toggleLevelLock,
  togglePeldanoLock,
} from "@/app/(app)/library/catalog-cell-actions";
import {
  proposeCatalogColumn,
  proposeCatalogLadder,
} from "@/app/(app)/library/catalog-ai-actions";
import {
  ColumnFillDialog,
  type ColumnFillProposal,
} from "@/components/library/column-fill-dialog";
import {
  LadderFillDialog,
  type LadderFillProposal,
} from "@/components/library/ladder-fill-dialog";

const DISC_LABELS: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

const ALL_DISCS: SidebarDisc[] = ["natacion", "ciclismo", "carrera"];

/**
 * Low-tint zone color band, derived from the zone-badge color family
 * (`bg-zone-z*`). Two intensities per zone so adjacent zone groups stay visually
 * separated even at a glance. Subtle in both light and dark themes.
 */
const ZONE_BAND_TINT: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1/8 dark:bg-zone-z1/12",
  Z2: "bg-zone-z2/8 dark:bg-zone-z2/12",
  Z3: "bg-zone-z3/8 dark:bg-zone-z3/12",
  Z4: "bg-zone-z4/8 dark:bg-zone-z4/12",
  Z5: "bg-zone-z5/8 dark:bg-zone-z5/12",
  Z6: "bg-zone-z6/8 dark:bg-zone-z6/12",
  Z7: "bg-zone-z7/8 dark:bg-zone-z7/12",
  Z8: "bg-zone-z8/8 dark:bg-zone-z8/12",
};

/* -------------------------------------------------------------------------- */
/* Volume formatting                                                           */
/* -------------------------------------------------------------------------- */

function getCellVolume(row: CatalogSheetRow): string {
  if (row.zone_volume_seconds != null && row.zone_volume_seconds > 0) {
    return `${Math.round(row.zone_volume_seconds / 60)}'`;
  }
  if (row.zone_volume_meters != null && row.zone_volume_meters > 0) {
    return `${row.zone_volume_meters}m`;
  }
  if (row.target_volume_meters != null && row.target_volume_meters > 0) {
    return formatVolume(row.target_volume_meters);
  }
  return formatDuration(row.target_duration_seconds);
}

/* -------------------------------------------------------------------------- */
/* Coordinates                                                                 */
/* -------------------------------------------------------------------------- */

interface CellCoord {
  zone: ZoneCode;
  objCode: string;
  level: number;
}

/** Active cell as grid indices: column index (0..39) + level index (0..9). */
interface CellIndex {
  ci: number;
  ri: number;
}

function sameCoord(a: CellCoord | null, b: CellCoord): boolean {
  return (
    a !== null && a.zone === b.zone && a.objCode === b.objCode && a.level === b.level
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

interface CatalogSheetProps {
  rows: CatalogSheetRow[];
  activeDisc: SidebarDisc;
}

/**
 * SCAFFOLD_LEVELS reversed: N10 is the first/top row (canonical source of truth).
 * Row index 0 → N10, row index 9 → N1.
 */
const SCAFFOLD_LEVELS_DISPLAY = [...SCAFFOLD_LEVELS].reverse() as number[];

export function CatalogSheet({ rows, activeDisc }: CatalogSheetProps) {
  const router = useRouter();
  const columns = React.useMemo(() => buildScaffoldColumns(), []);

  const lookup = React.useMemo(() => {
    const m = new Map<string, CatalogSheetRow>();
    for (const row of rows) {
      m.set(cellKey(row.zone_code, row.obj_code, row.level_n), row);
    }
    return m;
  }, [rows]);

  const filledCount = rows.length;
  const totalCells = columns.length * SCAFFOLD_LEVELS_DISPLAY.length;
  const cellsPerZone = OBJECTIVES_PER_ZONE * SCAFFOLD_LEVELS_DISPLAY.length;

  // Filled-cell count per zone — drives the rail coverage indicators and the
  // auto-scroll to the first non-empty zone.
  const zoneFilledCount = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const zone of SCAFFOLD_ZONE_CODES) counts[zone] = 0;
    for (const row of rows) {
      if (row.zone_code in counts) counts[row.zone_code] += 1;
    }
    return counts;
  }, [rows]);

  const zonesWithContent = React.useMemo(
    () => SCAFFOLD_ZONE_CODES.filter((z) => zoneFilledCount[z] > 0),
    [zoneFilledCount],
  );
  const firstZoneWithContent = zonesWithContent[0] ?? null;

  const [editing, setEditing] = React.useState<CellCoord | null>(null);
  const [active, setActive] = React.useState<CellIndex | null>(null);
  // Ancla de selección de rango (selección = rectángulo anchor..active).
  const [anchor, setAnchor] = React.useState<CellIndex | null>(null);
  const [batching, startBatch] = React.useTransition();
  const [generating, startGen] = React.useTransition();
  const [colFill, setColFill] = React.useState<ColumnFillProposal | null>(null);
  const [ladderFill, setLadderFill] = React.useState<LadderFillProposal | null>(null);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const zoneHeaderRefs = React.useRef<Record<string, HTMLTableCellElement | null>>(
    {},
  );
  const cellRefs = React.useRef<Record<string, HTMLTableCellElement | null>>({});

  /* ---- Coordinate helpers ---------------------------------------------- */

  const coordOf = React.useCallback(
    (idx: CellIndex): CellCoord => {
      const col = columns[idx.ci];
      return {
        zone: col.zone,
        objCode: col.objective.code,
        level: SCAFFOLD_LEVELS_DISPLAY[idx.ri],
      };
    },
    [columns],
  );

  const textAt = React.useCallback(
    (coord: CellCoord): string =>
      lookup.get(cellKey(coord.zone, coord.objCode, coord.level))?.description?.trim() ??
      "",
    [lookup],
  );

  /* ---- Selección de rango ---------------------------------------------- */

  const selRect = React.useMemo(() => {
    if (!active) return null;
    const a = anchor ?? active;
    return {
      minCi: Math.min(a.ci, active.ci),
      maxCi: Math.max(a.ci, active.ci),
      minRi: Math.min(a.ri, active.ri),
      maxRi: Math.max(a.ri, active.ri),
    };
  }, [active, anchor]);

  const selCount = selRect
    ? (selRect.maxCi - selRect.minCi + 1) * (selRect.maxRi - selRect.minRi + 1)
    : 0;

  const inSelection = React.useCallback(
    (ci: number, ri: number) =>
      selRect != null &&
      ci >= selRect.minCi &&
      ci <= selRect.maxCi &&
      ri >= selRect.minRi &&
      ri <= selRect.maxRi,
    [selRect],
  );

  const selectedCoords = React.useCallback((): CellCoord[] => {
    if (!selRect) return [];
    const out: CellCoord[] = [];
    for (let ci = selRect.minCi; ci <= selRect.maxCi; ci++) {
      for (let ri = selRect.minRi; ri <= selRect.maxRi; ri++) {
        out.push(coordOf({ ci, ri }));
      }
    }
    return out;
  }, [selRect, coordOf]);

  const selectSingle = React.useCallback((idx: CellIndex) => {
    setActive(idx);
    setAnchor(idx);
  }, []);

  /* ---- Zone navigation -------------------------------------------------- */

  function jumpToZone(zone: ZoneCode) {
    const el = zoneHeaderRefs.current[zone];
    el?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  }

  // The catalog is concentrated in high zones (Z5–Z8); Z1–Z4 are mostly empty,
  // so an unscrolled grid "opens empty". On mount, jump (without animation) to
  // the first zone that actually has blocks. Runs once per discipline.
  const didAutoScroll = React.useRef(false);
  React.useEffect(() => {
    didAutoScroll.current = false;
  }, [activeDisc]);
  React.useEffect(() => {
    if (didAutoScroll.current) return;
    if (!firstZoneWithContent) return;
    if (firstZoneWithContent === SCAFFOLD_ZONE_CODES[0]) {
      didAutoScroll.current = true;
      return;
    }
    const el = zoneHeaderRefs.current[firstZoneWithContent];
    const container = scrollRef.current;
    if (el && container) {
      container.scrollLeft = Math.max(0, el.offsetLeft - container.offsetLeft - 56);
      didAutoScroll.current = true;
    }
  }, [firstZoneWithContent, activeDisc]);

  // Keep the active cell scrolled into view as it moves via the keyboard.
  React.useEffect(() => {
    if (!active) return;
    cellRefs.current[`${active.ci}_${active.ri}`]?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [active]);

  /* ---- Batch runner ----------------------------------------------------- */

  const runBatch = React.useCallback(
    (
      cells: Array<{ zone_code: string; objective_code: string; level_n: number; text: string }>,
      successMsg: string,
    ) => {
      if (cells.length === 0) return;
      startBatch(async () => {
        const res = await upsertCatalogCellsBatch({
          discipline_code: activeDisc,
          cells,
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(successMsg);
        router.refresh();
      });
    },
    [activeDisc, router],
  );

  /* ---- AI column fill (#5) --------------------------------------------- */

  const generateColumn = React.useCallback(
    (coord: CellCoord, maxText: string) => {
      const t = maxText.trim();
      if (!t) {
        toast.error("Escribe el entreno máximo (N10) primero.");
        return;
      }
      setEditing(null);
      const toastId = toast.loading("Generando columna con IA…");
      startGen(async () => {
        const res = await proposeCatalogColumn({
          discipline_code: activeDisc,
          zone_code: coord.zone,
          objective_code: coord.objCode,
          max_text: t,
        });
        toast.dismiss(toastId);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setColFill({
          zone: coord.zone,
          objCode: coord.objCode,
          objName: OBJ_NAME_BY_CODE[coord.objCode] ?? coord.objCode,
          maxText: t,
          rationale: res.data.rationale,
          examplesUsed: res.data.examples_used,
          levels: res.data.levels,
        });
      });
    },
    [activeDisc],
  );

  const applyColumn = React.useCallback(
    (levels: Array<{ level_n: number; text: string }>) => {
      if (!colFill) return;
      const cells = [
        ...levels.map((l) => ({
          zone_code: colFill.zone,
          objective_code: colFill.objCode,
          level_n: l.level_n,
          text: l.text,
        })),
        {
          zone_code: colFill.zone,
          objective_code: colFill.objCode,
          level_n: 10,
          text: colFill.maxText,
        },
      ];
      startBatch(async () => {
        const res = await upsertCatalogCellsBatch({
          discipline_code: activeDisc,
          cells,
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(`Columna ${colFill.zone} rellenada · ${cells.length} niveles`);
        setColFill(null);
        router.refresh();
      });
    },
    [activeDisc, colFill, router],
  );

  /* ---- AI ladder fill (peldaños dentro de una celda) ------------------- */

  const generateLadder = React.useCallback(
    (coord: CellCoord, targetText: string) => {
      const t = targetText.trim();
      if (!t) {
        toast.error("Escribe primero el entreno de referencia.");
        return;
      }
      setEditing(null);
      const toastId = toast.loading("Generando peldaños con IA…");
      startGen(async () => {
        const res = await proposeCatalogLadder({
          discipline_code: activeDisc,
          zone_code: coord.zone,
          objective_code: coord.objCode,
          level_n: coord.level,
          target_text: t,
        });
        toast.dismiss(toastId);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setLadderFill({
          zone: coord.zone,
          objCode: coord.objCode,
          objName: OBJ_NAME_BY_CODE[coord.objCode] ?? coord.objCode,
          level: coord.level,
          targetText: t,
          rationale: res.data.rationale,
          examplesUsed: res.data.examples_used,
          peldanos: res.data.peldanos,
        });
      });
    },
    [activeDisc],
  );

  const applyLadder = React.useCallback(
    (peldanos: Array<{ peldano: number; text: string }>) => {
      if (!ladderFill) return;
      startBatch(async () => {
        const res = await setCatalogLadder({
          discipline_code: activeDisc,
          zone_code: ladderFill.zone,
          objective_code: ladderFill.objCode,
          level_n: ladderFill.level,
          peldanos,
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(
          `Escalera ${ladderFill.zone} N${ladderFill.level} · ${res.data?.count ?? peldanos.length} peldaños`,
        );
        setLadderFill(null);
        router.refresh();
      });
    },
    [activeDisc, ladderFill, router],
  );

  /* ---- Excel-style operations ------------------------------------------ */

  const fillDown = React.useCallback(
    (from: CellCoord, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        toast.error("La celda no tiene notación que copiar.");
        return;
      }
      // In the new display order (N10 on top), "fill down" goes from the current
      // level towards N1 (visually downward), i.e. decreasing level numbers.
      const cells = [];
      for (const lvl of SCAFFOLD_LEVELS_DISPLAY) {
        if (lvl > from.level) continue;
        cells.push({
          zone_code: from.zone,
          objective_code: from.objCode,
          level_n: lvl,
          text: trimmed,
        });
      }
      runBatch(cells, `Rellenado ${from.zone} N${from.level}–N1`);
    },
    [runBatch],
  );

  // Copiar la selección como TSV (tab=columna, salto=fila) → pegable en Excel
  // o en otra parte de la hoja.
  const copySelection = React.useCallback(() => {
    if (!selRect) return;
    const lines: string[] = [];
    for (let ri = selRect.minRi; ri <= selRect.maxRi; ri++) {
      const row: string[] = [];
      for (let ci = selRect.minCi; ci <= selRect.maxCi; ci++) {
        row.push(textAt(coordOf({ ci, ri })));
      }
      lines.push(row.join("\t"));
    }
    const tsv = lines.join("\n");
    if (!tsv.replace(/\s/g, "")) {
      toast.error("Selección vacía.");
      return;
    }
    navigator.clipboard?.writeText(tsv).catch(() => {});
    toast.success(selCount > 1 ? `${selCount} celdas copiadas` : "Celda copiada");
  }, [selRect, selCount, coordOf, textAt]);

  // Vaciar las celdas con contenido de la selección (con confirmación).
  const clearSelection = React.useCallback(() => {
    const coords = selectedCoords().filter((c) => textAt(c));
    if (coords.length === 0) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        coords.length === 1
          ? `¿Vaciar ${coords[0].zone} N${coords[0].level}?`
          : `¿Vaciar ${coords.length} celdas con contenido?`,
      )
    ) {
      return;
    }
    startBatch(async () => {
      const res = await clearCatalogCellsBatch({
        discipline_code: activeDisc,
        cells: coords.map((c) => ({
          zone_code: c.zone,
          objective_code: c.objCode,
          level_n: c.level,
        })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${res.data?.count ?? coords.length} celdas vaciadas`);
      router.refresh();
    });
  }, [selectedCoords, textAt, activeDisc, router]);

  // Ctrl+D sobre una selección: rellena cada columna desde su celda superior.
  const fillSelectionDown = React.useCallback(() => {
    if (!selRect) return;
    const cells: Array<{ zone_code: string; objective_code: string; level_n: number; text: string }> = [];
    for (let ci = selRect.minCi; ci <= selRect.maxCi; ci++) {
      const srcText = textAt(coordOf({ ci, ri: selRect.minRi }));
      if (!srcText) continue;
      for (let ri = selRect.minRi; ri <= selRect.maxRi; ri++) {
        const c = coordOf({ ci, ri });
        cells.push({
          zone_code: c.zone,
          objective_code: c.objCode,
          level_n: c.level,
          text: srcText,
        });
      }
    }
    if (cells.length === 0) {
      toast.error("La fila superior de la selección está vacía.");
      return;
    }
    runBatch(cells, `Rellenadas ${cells.length} celdas`);
  }, [selRect, coordOf, textAt, runBatch]);

  const move = React.useCallback(
    (dx: number, dy: number, extend = false) => {
      const base = active ?? { ci: 0, ri: 0 };
      const next = {
        ci: Math.min(columns.length - 1, Math.max(0, base.ci + dx)),
        ri: Math.min(SCAFFOLD_LEVELS_DISPLAY.length - 1, Math.max(0, base.ri + dy)),
      };
      setActive(next);
      if (extend) {
        if (!anchor) setAnchor(base);
      } else {
        setAnchor(next);
      }
    },
    [active, anchor, columns.length],
  );

  /* ---- Grid keyboard + paste handlers ---------------------------------- */

  function handleGridKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (editing) return; // editor owns the keyboard while open
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;

    const ext = e.shiftKey;
    if (k === "ArrowUp") {
      e.preventDefault();
      move(0, -1, ext);
      return;
    }
    if (k === "ArrowDown") {
      e.preventDefault();
      move(0, 1, ext);
      return;
    }
    if (k === "ArrowLeft") {
      e.preventDefault();
      move(-1, 0, ext);
      return;
    }
    if (k === "ArrowRight") {
      e.preventDefault();
      move(1, 0, ext);
      return;
    }

    if (!active) return;
    const coord = coordOf(active);

    if (k === "Enter" || k === "F2") {
      e.preventDefault();
      setEditing(coord);
      return;
    }
    if (mod && (k === "d" || k === "D")) {
      e.preventDefault();
      if (selCount > 1) fillSelectionDown();
      else fillDown(coord, textAt(coord));
      return;
    }
    if (mod && (k === "c" || k === "C")) {
      e.preventDefault();
      copySelection();
      return;
    }
    if (k === "Delete" || k === "Backspace") {
      e.preventDefault();
      clearSelection();
      return;
    }
    // Ctrl/Cmd+V is delivered as a `paste` event → handleGridPaste.
  }

  function handleGridPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    if (editing || !active) return;
    const text = e.clipboardData.getData("text");
    if (!text) return;
    e.preventDefault();

    const lines = text.replace(/\r/g, "").split("\n");
    while (lines.length && lines[lines.length - 1] === "") lines.pop();

    const originCi = selRect ? selRect.minCi : active.ci;
    const originRi = selRect ? selRect.minRi : active.ri;
    const cells: Array<{ zone_code: string; objective_code: string; level_n: number; text: string }> = [];
    lines.forEach((line, r) => {
      line.split("\t").forEach((val, c) => {
        const t = val.trim();
        if (!t) return;
        const ci = originCi + c;
        const ri = originRi + r;
        if (ci >= columns.length || ri >= SCAFFOLD_LEVELS_DISPLAY.length) return;
        const col = columns[ci];
        cells.push({
          zone_code: col.zone,
          objective_code: col.objective.code,
          level_n: SCAFFOLD_LEVELS_DISPLAY[ri],
          text: t,
        });
      });
    });

    if (cells.length === 0) {
      toast.error("No hay nada que pegar.");
      return;
    }
    runBatch(cells, `Pegadas ${cells.length} celda${cells.length === 1 ? "" : "s"}`);
  }

  function focusGrid() {
    // Return keyboard focus to the grid so arrows/shortcuts work after editing.
    requestAnimationFrame(() => scrollRef.current?.focus());
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Discipline tabs + coverage summary */}
      <div className="flex items-center gap-0 border-b">
        {ALL_DISCS.map((disc) => (
          <Link
            key={disc}
            href={`/library?type=block&disc=${disc}`}
            className={cn(
              "px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              disc === activeDisc
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground",
            )}
            aria-current={disc === activeDisc ? "page" : undefined}
          >
            {DISC_LABELS[disc] ?? disc}
          </Link>
        ))}
        <span className="ml-auto self-center rounded-md bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
          <span className="font-bold text-foreground">{filledCount}</span>
          {" / "}
          {totalCells} celdas
        </span>
      </div>

      {/* Zone jump rail — each zone shows its coverage so the coach can see
          at a glance where the catalog has content (vs the empty low zones). */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">Ir a zona:</span>
        {SCAFFOLD_ZONE_CODES.map((zone) => {
          const count = zoneFilledCount[zone] ?? 0;
          const hasContent = count > 0;
          return (
            <button
              key={zone}
              type="button"
              onClick={() => jumpToZone(zone)}
              className={cn(
                "group/rail inline-flex cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 ring-1 transition-colors duration-150",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                hasContent
                  ? "ring-border hover:bg-accent"
                  : "opacity-55 ring-dashed ring-border/60 hover:opacity-100",
              )}
              aria-label={
                hasContent
                  ? `Saltar a zona ${zone} — ${count} de ${cellsPerZone} celdas con contenido`
                  : `Saltar a zona ${zone} — vacía`
              }
            >
              <ZoneBadge code={zone} size="sm" />
              {hasContent ? (
                <span className="pr-0.5 text-[10px] font-semibold tabular-nums text-foreground">
                  {count}
                </span>
              ) : (
                <span
                  className="pr-0.5 text-[10px] text-muted-foreground/60"
                  aria-hidden="true"
                >
                  ·
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Grid */}
      <div
        ref={scrollRef}
        tabIndex={0}
        role="grid"
        aria-label={`Hoja del catálogo — ${DISC_LABELS[activeDisc] ?? activeDisc}`}
        onKeyDown={handleGridKeyDown}
        onPaste={handleGridPaste}
        className={cn(
          "relative overflow-auto rounded-md border max-h-[calc(100vh-13rem)]",
          "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          (batching || generating) && "opacity-70",
        )}
      >
        <table className="border-separate border-spacing-0 text-xs">
          <thead>
            {/* Row 1: Zona color band */}
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-0 z-40 w-14 min-w-14 border-b border-r bg-background"
              />
              {SCAFFOLD_ZONE_CODES.map((zone) => {
                const count = zoneFilledCount[zone] ?? 0;
                return (
                  <th
                    key={zone}
                    ref={(el) => {
                      zoneHeaderRefs.current[zone] = el;
                    }}
                    scope="colgroup"
                    colSpan={OBJECTIVES_PER_ZONE}
                    className={cn(
                      "sticky top-0 z-20 border-b border-r-2 border-r-border px-1 py-1.5 text-center font-semibold",
                      "bg-background/95 backdrop-blur-sm",
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ZoneBadge code={zone} size="sm" />
                      <span
                        className={cn(
                          "text-[10px] tabular-nums",
                          count > 0
                            ? "font-semibold text-foreground"
                            : "text-muted-foreground/50",
                        )}
                      >
                        {count > 0 ? count : "—"}
                      </span>
                    </span>
                  </th>
                );
              })}
            </tr>

            {/* Row 2: Objetivo short labels */}
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-7 z-40 w-14 min-w-14 border-b border-r bg-background px-1 py-1 text-center text-[10px] font-medium text-muted-foreground"
              >
                Nivel
              </th>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    "sticky top-7 z-20 min-w-[84px] border-b px-1 py-1 text-center text-[10px] font-medium whitespace-nowrap",
                    col.objective.parent === "mantenimiento"
                      ? "border-l-2 border-l-border bg-amber-50/40 text-amber-700 dark:bg-amber-950/20 dark:text-amber-400"
                      : "bg-background text-muted-foreground",
                    col.objective.code === "desarrollo_generico" &&
                      "border-r-2 border-r-border",
                  )}
                  title={`${col.zone} · ${col.objective.name} (${col.objective.code})`}
                >
                  {col.objective.short}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {SCAFFOLD_LEVELS_DISPLAY.map((level, ri) => (
              <tr key={level} className="group/row">
                {/* Sticky level column */}
                <th
                  scope="row"
                  className="sticky left-0 z-10 w-14 min-w-14 border-b border-r bg-background px-1 py-1 text-center"
                >
                  <LevelBadge n={level} size="sm" />
                </th>

                {columns.map((col, ci) => {
                  const row = lookup.get(cellKey(col.zone, col.objective.code, level));
                  const coord: CellCoord = {
                    zone: col.zone,
                    objCode: col.objective.code,
                    level,
                  };
                  const isEditing = sameCoord(editing, coord);
                  const isActive =
                    active !== null && active.ci === ci && active.ri === ri;
                  const isSelected = selCount > 1 && inSelection(ci, ri);
                  const isZoneEnd =
                    (ci + 1) % OBJECTIVES_PER_ZONE === 0 &&
                    ci !== columns.length - 1;

                  return (
                    <CatalogCell
                      key={col.key}
                      coord={coord}
                      disc={activeDisc}
                      row={row}
                      isEditing={isEditing}
                      isActive={isActive}
                      isSelected={isSelected}
                      bandTint={ZONE_BAND_TINT[col.zone]}
                      isZoneEnd={isZoneEnd}
                      registerRef={(el) => {
                        cellRefs.current[`${ci}_${ri}`] = el;
                      }}
                      onCellClick={(shiftKey) => {
                        if (shiftKey && active) {
                          if (!anchor) setAnchor(active);
                          setActive({ ci, ri });
                        } else {
                          selectSingle({ ci, ri });
                          setEditing(coord);
                        }
                      }}
                      onClose={() => {
                        setEditing(null);
                        focusGrid();
                      }}
                      onSavedAdvance={() => {
                        // N10 is row 0; going "down" increases ri (decreases level number).
                        if (ri + 1 < SCAFFOLD_LEVELS_DISPLAY.length) {
                          selectSingle({ ci, ri: ri + 1 });
                          setEditing({ ...coord, level: SCAFFOLD_LEVELS_DISPLAY[ri + 1] });
                        } else {
                          setEditing(null);
                          focusGrid();
                        }
                      }}
                      onFillDown={(text) => {
                        fillDown(coord, text);
                        setEditing(null);
                        focusGrid();
                      }}
                      onGenerateColumn={(text) => generateColumn(coord, text)}
                      onGenerateLadder={(text) => generateLadder(coord, text)}
                      onRefresh={() => router.refresh()}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {colFill ? (
        <ColumnFillDialog
          proposal={colFill}
          pending={batching}
          onApply={applyColumn}
          onCancel={() => setColFill(null)}
        />
      ) : null}

      {ladderFill ? (
        <LadderFillDialog
          proposal={ladderFill}
          pending={batching}
          onApply={applyLadder}
          onCancel={() => setLadderFill(null)}
        />
      ) : null}

      {/* Help / shortcut legend */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          Click escribe en notación
          <span className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
            4×400 Z4 r=1&apos;
          </span>
        </span>
        <span aria-hidden="true">·</span>
        <ShortcutHint k="Enter" label="guarda y baja" icon={<CornerDownLeft className="size-3" />} />
        <ShortcutHint k="↑↓←→" label="moverse" />
        <ShortcutHint k="Shift+click/flechas" label="seleccionar rango" />
        <ShortcutHint k="Ctrl/⌘+D" label="rellenar selección" />
        <ShortcutHint k="Ctrl/⌘+C·V" label="copiar / pegar" />
        <ShortcutHint k="Supr" label="vaciar selección" />
        {selCount > 1 ? (
          <span className="rounded bg-primary/15 px-1.5 py-0.5 font-medium tabular-nums text-foreground">
            {selCount} celdas seleccionadas
          </span>
        ) : null}
      </div>
    </div>
  );
}

function ShortcutHint({
  k,
  label,
  icon,
}: {
  k: string;
  label: string;
  icon?: React.ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <kbd className="rounded border bg-muted px-1 font-sans text-[10px] font-medium text-foreground">
        {k}
      </kbd>
      {icon}
      {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Cell                                                                        */
/* -------------------------------------------------------------------------- */

interface CatalogCellProps {
  coord: CellCoord;
  disc: SidebarDisc;
  row: CatalogSheetRow | undefined;
  isEditing: boolean;
  isActive: boolean;
  isSelected: boolean;
  /** Tailwind classes for the zone color band tint of this cell. */
  bandTint: string;
  isZoneEnd: boolean;
  registerRef: (el: HTMLTableCellElement | null) => void;
  onCellClick: (shiftKey: boolean) => void;
  onClose: () => void;
  onSavedAdvance: () => void;
  onFillDown: (text: string) => void;
  onGenerateColumn: (text: string) => void;
  onGenerateLadder: (text: string) => void;
  /** Called after a lock/unlock toggle to trigger a data refresh. */
  onRefresh: () => void;
}

/**
 * Determina el estado derivado de una celda para la presentación F4.
 *
 * - `canonical`  → N10 (fuente de verdad); siempre editable.
 * - `locked`     → N1–N9 con `level_locked = true`; override manual ("fijado").
 * - `auto`       → N1–N9 derivados, no locked; estado atenuado (sigue a N10).
 * - `standalone` → celda sin familia (pre-F3, no tiene family_id).
 */
function cellDerivationState(
  coord: CellCoord,
  row: CatalogSheetRow | undefined,
): "canonical" | "locked" | "auto" | "standalone" | "empty" {
  if (!row) return "empty";
  if (coord.level === 10) return "canonical";
  if (!row.family_id) return "standalone";
  return row.level_locked ? "locked" : "auto";
}

function CatalogCell({
  coord,
  disc,
  row,
  isEditing,
  isActive,
  isSelected,
  bandTint,
  isZoneEnd,
  registerRef,
  onCellClick,
  onClose,
  onSavedAdvance,
  onFillDown,
  onGenerateColumn,
  onGenerateLadder,
  onRefresh,
}: CatalogCellProps) {
  const state = cellDerivationState(coord, row);

  const tdClass = cn(
    "p-0 border-b align-middle",
    isZoneEnd ? "border-r-2 border-r-border" : "border-r border-r-border/40",
    // Derived "auto" cells get a subtle opacity to signal they're generated
    state === "auto" && !isEditing && "opacity-60",
    bandTint,
    isSelected && !isEditing && "bg-primary/10",
    isActive && !isEditing && "relative z-10 ring-2 ring-inset ring-primary/70",
  );

  const inner = row ? (
    <button
      type="button"
      onClick={(e) => onCellClick(e.shiftKey)}
      tabIndex={-1}
      className={cn(
        "flex h-12 w-full min-w-[84px] cursor-pointer flex-col items-center justify-center gap-0.5 px-1",
        "transition-colors duration-150 hover:bg-accent",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
      aria-label={`Editar ${coord.zone} ${coord.objCode} N${coord.level} — ${getCellVolume(row)}`}
    >
      <span className="text-sm font-bold tabular-nums leading-none text-foreground">
        {getCellVolume(row) || "—"}
      </span>
      <div className="flex items-center gap-0.5">
        <span className="text-[10px] tabular-nums leading-none text-muted-foreground">
          {row.ladder_count} pelda{row.ladder_count === 1 ? "ño" : "ños"}
        </span>
        {/* F4 derivation badges */}
        {state === "auto" && (
          <span className="rounded bg-muted px-0.5 py-px text-[9px] font-medium leading-none text-muted-foreground">
            auto
          </span>
        )}
        {state === "locked" && (
          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-0.5 py-px text-[9px] font-medium leading-none text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
            <Lock className="size-2.5" />
            fijado
          </span>
        )}
        {state === "canonical" && (
          <span className="rounded bg-primary/10 px-0.5 py-px text-[9px] font-medium leading-none text-primary">
            N10
          </span>
        )}
      </div>
    </button>
  ) : (
    <button
      type="button"
      onClick={(e) => onCellClick(e.shiftKey)}
      tabIndex={-1}
      className={cn(
        "group/cell flex h-12 w-full min-w-[84px] cursor-pointer items-center justify-center px-1",
        "text-muted-foreground/30 transition-colors duration-150",
        "hover:bg-accent hover:text-primary",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:text-primary",
      )}
      aria-label={`Añadir entreno en ${coord.zone} ${coord.objCode} N${coord.level}`}
    >
      <Plus className="size-4 opacity-40 transition-opacity duration-150 group-hover/cell:opacity-100" />
    </button>
  );

  if (!isEditing) {
    return (
      <td ref={registerRef} className={tdClass}>
        {inner}
      </td>
    );
  }

  return (
    <td
      ref={registerRef}
      className={cn(
        tdClass,
        "relative z-10 ring-2 ring-inset ring-primary bg-primary/5",
      )}
    >
      <Popover
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <PopoverTrigger
          render={
            <button
              type="button"
              className="flex h-12 w-full min-w-[84px] cursor-pointer items-center justify-center px-1 text-[10px] font-semibold text-primary"
            >
              {row ? getCellVolume(row) || "editar" : "editar"}
            </button>
          }
        />
        <PopoverContent align="center" side="bottom" className="w-96">
          <CellEditor
            coord={coord}
            disc={disc}
            initialText={row?.description ?? ""}
            initialPeldanos={row?.peldanos ?? []}
            blockId={row?.id ?? null}
            derivationState={state}
            onClose={onClose}
            onSavedAdvance={onSavedAdvance}
            onFillDown={onFillDown}
            onGenerateColumn={onGenerateColumn}
            onGenerateLadder={onGenerateLadder}
            onRefresh={onRefresh}
          />
        </PopoverContent>
      </Popover>
    </td>
  );
}

/* -------------------------------------------------------------------------- */
/* Cell editor                                                                 */
/* -------------------------------------------------------------------------- */

const DISC_TO_NOTATION: Record<SidebarDisc, NotationDisciplineCode> = {
  natacion: "natacion",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

const OBJ_NAME_BY_CODE: Record<string, string> = Object.fromEntries(
  SCAFFOLD_OBJECTIVES.map((o) => [o.code, o.name]),
);

type CellDerivationState = "canonical" | "locked" | "auto" | "standalone" | "empty";

interface CellEditorProps {
  coord: CellCoord;
  disc: SidebarDisc;
  initialText: string;
  initialPeldanos: Array<{ id: number; idx: number; text: string; peldano_locked: boolean }>;
  blockId: number | null;
  /** F4: derivation state for badge / override UX. */
  derivationState: CellDerivationState;
  onClose: () => void;
  onSavedAdvance: () => void;
  onFillDown: (text: string) => void;
  onGenerateColumn: (text: string) => void;
  onGenerateLadder: (text: string) => void;
  onRefresh: () => void;
}

function CellEditor(props: CellEditorProps) {
  // Celda con varios peldaños → editor de lista (ver/editar TODO lo que hay).
  if (props.initialPeldanos.length >= 2) {
    return <PeldanosEditor {...props} />;
  }
  return <SingleCellEditor {...props} />;
}

/* -------------------------------------------------------------------------- */
/* Lock toggle banner — shown at the top of editors for derived levels         */
/* -------------------------------------------------------------------------- */

function LockToggleBanner({
  blockId,
  derivationState,
  onRefresh,
}: {
  blockId: number | null;
  derivationState: CellDerivationState;
  onRefresh: () => void;
}) {
  const [pending, startTransition] = React.useTransition();

  if (derivationState !== "auto" && derivationState !== "locked") return null;
  if (blockId == null) return null;

  const isLocked = derivationState === "locked";

  function handleToggle() {
    if (blockId == null) return;
    startTransition(async () => {
      const res = await toggleLevelLock({ block_id: blockId, locked: !isLocked });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        isLocked
          ? "Nivel desvinculado · seguirá a N10 en la próxima propagación"
          : "Nivel fijado · ya no sigue a N10 automáticamente",
      );
      onRefresh();
    });
  }

  return (
    <div
      className={cn(
        "mb-2 flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-[11px]",
        isLocked
          ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
          : "border-muted bg-muted/40 text-muted-foreground",
      )}
    >
      <span className="flex items-center gap-1">
        {isLocked ? (
          <>
            <Lock className="size-3 shrink-0" />
            Nivel fijado (override manual)
          </>
        ) : (
          <>
            <span className="size-3 shrink-0 rounded-sm bg-muted-foreground/20 text-center text-[8px] font-bold leading-3 text-muted-foreground">
              A
            </span>
            Nivel automático (sigue a N10)
          </>
        )}
      </span>
      <button
        type="button"
        onClick={handleToggle}
        disabled={pending}
        className={cn(
          "inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium transition-colors",
          "focus-visible:outline-2 focus-visible:outline-ring",
          isLocked
            ? "hover:bg-amber-100 dark:hover:bg-amber-900/40"
            : "hover:bg-accent",
        )}
      >
        {isLocked ? (
          <>
            <LockOpen className="size-3" /> Desvincular
          </>
        ) : (
          <>
            <Lock className="size-3" /> Fijar
          </>
        )}
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Editor simple (celda vacía o de 1 peldaño) — entrada rápida                 */
/* -------------------------------------------------------------------------- */

function SingleCellEditor({
  coord,
  disc,
  initialText,
  blockId,
  derivationState,
  onClose,
  onSavedAdvance,
  onFillDown,
  onGenerateColumn,
  onGenerateLadder,
  onRefresh,
}: CellEditorProps) {
  const router = useRouter();
  const [text, setText] = React.useState(initialText);
  const [pending, startTransition] = React.useTransition();

  function save(advance: boolean) {
    const trimmed = text.trim();
    if (!trimmed) {
      toast.error("Escribe el contenido de la celda.");
      return;
    }
    startTransition(async () => {
      const res = await upsertCatalogCell({
        discipline_code: disc,
        zone_code: coord.zone,
        objective_code: coord.objCode,
        level_n: coord.level,
        text: trimmed,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      // F4: propagation feedback when N10 was saved and a family was synced.
      if (res.data?.family) {
        const { levels_written, levels_skipped } = res.data.family;
        const msg = levels_skipped > 0
          ? `Familia re-sincronizada · ${levels_written} nivel${levels_written !== 1 ? "es" : ""} · ${levels_skipped} fijado${levels_skipped !== 1 ? "s" : ""}`
          : `Familia re-sincronizada · ${levels_written} nivel${levels_written !== 1 ? "es" : ""}`;
        toast.success(msg);
      } else {
        toast.success(`Guardado · ${coord.zone} N${coord.level}`);
      }
      router.refresh();
      if (advance) onSavedAdvance();
      else onClose();
    });
  }

  function handleFillDown() {
    const trimmed = text.trim();
    if (!trimmed) {
      toast.error("Escribe la notación antes de rellenar.");
      return;
    }
    onFillDown(trimmed);
  }

  function handleClear() {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `¿Vaciar la celda ${coord.zone} N${coord.level}? Se eliminará el bloque y sus variaciones.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await clearCatalogCell({
        discipline_code: disc,
        zone_code: coord.zone,
        objective_code: coord.objCode,
        level_n: coord.level,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Celda vaciada");
      router.refresh();
      onClose();
    });
  }

  return (
    <div
      className="flex flex-col gap-2"
      onKeyDown={(e) => {
        // Enter (sin shift) guarda y avanza; Shift+Enter = salto de línea.
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          save(true);
        }
      }}
    >
      <div className="flex items-start justify-between gap-2 border-b pb-2">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <ZoneBadge code={coord.zone} size="sm" />
            <LevelBadge n={coord.level} size="sm" />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground">
            {OBJ_NAME_BY_CODE[coord.objCode] ?? coord.objCode}
          </p>
        </div>
        {blockId != null ? (
          <Link
            href={`/library/blocks/${blockId}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            Detalle <ExternalLink className="size-3" />
          </Link>
        ) : null}
      </div>

      {/* F4: lock/override toggle banner for derived levels */}
      <LockToggleBanner
        blockId={blockId}
        derivationState={derivationState}
        onRefresh={onRefresh}
      />

      <NotationInput
        value={text}
        onChange={setText}
        disciplineCode={DISC_TO_NOTATION[disc]}
        rows={3}
      />

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="flex-1"
          onClick={() => save(false)}
          disabled={pending}
        >
          {pending ? "Guardando…" : "Guardar"}
        </Button>
        {/* Fill-down: from N10 fills to N1 (downward in new display order) */}
        {coord.level > 1 ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleFillDown}
            disabled={pending}
            aria-label={`Rellenar este entreno desde N${coord.level} hasta N1`}
            title={`Rellenar N${coord.level}–N1 con esta notación`}
          >
            <ArrowDownToLine className="size-4" />
          </Button>
        ) : null}
        {blockId != null ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={handleClear}
            disabled={pending}
            aria-label="Vaciar celda"
          >
            <Trash2 className="size-4" />
          </Button>
        ) : null}
      </div>

      {/* En N10 (máximo) → generar el resto de la columna con IA. */}
      {coord.level === 10 ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="w-full"
          onClick={() => onGenerateColumn(text)}
          disabled={pending}
        >
          <Sparkles className="mr-1 size-4" /> Generar N1–N9 con IA
        </Button>
      ) : null}

      {/* Generar la escalera de peldaños (fraccionado→continuo) de esta celda. */}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="w-full"
        onClick={() => onGenerateLadder(text)}
        disabled={pending || !text.trim()}
      >
        <Layers className="mr-1 size-4" /> Generar peldaños con IA
      </Button>
      <p className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border bg-muted px-1 font-sans text-[9px] font-medium">
            Enter
          </kbd>
          guardar y bajar
        </span>
        {coord.level > 1 ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <ArrowDownToLine className="size-3" /> rellenar N{coord.level}–N1
            </span>
          </>
        ) : null}
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border bg-muted px-1 font-sans text-[9px] font-medium">
            Esc
          </kbd>
          cerrar
        </span>
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Editor de PELDAÑOS (celda con varios) — ver/editar TODO lo que hay          */
/* -------------------------------------------------------------------------- */

function PeldanosEditor({
  coord,
  disc,
  initialPeldanos,
  blockId,
  derivationState,
  onClose,
  onGenerateLadder,
  onRefresh,
}: CellEditorProps) {
  const router = useRouter();
  const [rows, setRows] = React.useState(() =>
    initialPeldanos.map((p) => ({ id: p.id, peldano: p.idx, text: p.text, peldano_locked: p.peldano_locked })),
  );
  const [pending, startTransition] = React.useTransition();
  const [lockPending, startLockTransition] = React.useTransition();

  function updateRow(i: number, text: string) {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, text } : row)));
  }
  function addRow() {
    setRows((r) => [
      ...r,
      { id: 0, peldano: (r.length ? Math.max(...r.map((x) => x.peldano)) : 0) + 1, text: "", peldano_locked: false },
    ]);
  }

  function save() {
    const peldanos = rows
      .map((r) => ({ peldano: r.peldano, text: r.text.trim() }))
      .filter((p) => p.text.length > 0);
    if (peldanos.length === 0) {
      toast.error("No hay peldaños que guardar.");
      return;
    }
    startTransition(async () => {
      const res = await setCatalogLadder({
        discipline_code: disc,
        zone_code: coord.zone,
        objective_code: coord.objCode,
        level_n: coord.level,
        peldanos,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      // F4: propagation feedback when N10 peldaños trigger a family sync.
      if (res.data?.family) {
        const { levels_written, levels_skipped } = res.data.family;
        const msg = levels_skipped > 0
          ? `Familia re-sincronizada · ${levels_written} nivel${levels_written !== 1 ? "es" : ""} · ${levels_skipped} fijado${levels_skipped !== 1 ? "s" : ""}`
          : `Familia re-sincronizada · ${levels_written} nivel${levels_written !== 1 ? "es" : ""}`;
        toast.success(msg);
      } else {
        toast.success(`Guardados ${peldanos.length} peldaños · ${coord.zone} N${coord.level}`);
      }
      router.refresh();
      onClose();
    });
  }

  function handleTogglePeldanoLock(workoutId: number, idx: number, currentLocked: boolean) {
    if (workoutId === 0) {
      // New row not yet saved — nothing to lock.
      toast.error("Guarda los peldaños antes de fijar este elemento.");
      return;
    }
    startLockTransition(async () => {
      // Optimistic local update.
      setRows((r) =>
        r.map((row) =>
          row.peldano === idx ? { ...row, peldano_locked: !currentLocked } : row,
        ),
      );
      const res = await togglePeldanoLock({ workout_id: workoutId, locked: !currentLocked });
      if (!res.ok) {
        // Revert optimistic update on error.
        setRows((r) =>
          r.map((row) =>
            row.peldano === idx ? { ...row, peldano_locked: currentLocked } : row,
          ),
        );
        toast.error(res.error);
        return;
      }
      toast.success(
        !currentLocked
          ? `Peldaño ${idx} fijado · ya no sigue a N10 automáticamente`
          : `Peldaño ${idx} desvinculado · seguirá a N10 en la próxima propagación`,
      );
      onRefresh();
    });
  }

  function handleClear() {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `¿Vaciar la celda ${coord.zone} N${coord.level}? Se eliminarán el bloque y sus ${rows.length} peldaños.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await clearCatalogCell({
        discipline_code: disc,
        zone_code: coord.zone,
        objective_code: coord.objCode,
        level_n: coord.level,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Celda vaciada");
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2 border-b pb-2">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <ZoneBadge code={coord.zone} size="sm" />
            <LevelBadge n={coord.level} size="sm" />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground">
            {OBJ_NAME_BY_CODE[coord.objCode] ?? coord.objCode} ·{" "}
            <span className="tabular-nums">{rows.length}</span> peldaños
          </p>
        </div>
        {blockId != null ? (
          <Link
            href={`/library/blocks/${blockId}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            Detalle <ExternalLink className="size-3" />
          </Link>
        ) : null}
      </div>

      {/* F4: lock/override toggle banner for derived levels */}
      <LockToggleBanner
        blockId={blockId}
        derivationState={derivationState}
        onRefresh={onRefresh}
      />

      <p className="-mt-1 text-[10px] text-muted-foreground">
        Peldaño 1 = más fraccionado · {rows.length} = más continuo. Edita lo que haya.
      </p>

      <div className="flex max-h-[48vh] flex-col gap-1.5 overflow-y-auto pr-1">
        {rows.map((row, i) => (
          <div key={i} className="flex items-start gap-1.5">
            <div className="flex w-7 shrink-0 flex-col items-center gap-0.5 pt-1.5">
              <span className="text-center text-[11px] font-semibold tabular-nums text-muted-foreground">
                {row.peldano}
              </span>
              {/* F4: per-peldaño lock indicator (visible for derived levels in families) */}
              {(derivationState === "auto" || derivationState === "locked") && (
                <button
                  type="button"
                  onClick={() => handleTogglePeldanoLock(row.id, row.peldano, row.peldano_locked)}
                  disabled={lockPending}
                  className={cn(
                    "rounded p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                    row.peldano_locked
                      ? "text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                      : "text-muted-foreground/40 hover:text-muted-foreground hover:bg-accent",
                  )}
                  aria-label={row.peldano_locked ? `Desbloquear peldaño ${row.peldano}` : `Fijar peldaño ${row.peldano}`}
                  title={row.peldano_locked ? "Fijado — click para desvincular" : "Auto — click para fijar"}
                >
                  {row.peldano_locked ? (
                    <Lock className="size-2.5" />
                  ) : (
                    <LockOpen className="size-2.5" />
                  )}
                </button>
              )}
            </div>
            <Textarea
              value={row.text}
              onChange={(e) => updateRow(i, e.target.value)}
              rows={1}
              className="min-h-8 resize-y font-mono text-[12px] leading-snug"
              aria-label={`Peldaño ${row.peldano}`}
            />
          </div>
        ))}
      </div>

      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 justify-start text-[11px] text-muted-foreground"
        onClick={addRow}
        disabled={pending}
      >
        <Plus className="mr-1 size-3.5" /> Añadir peldaño
      </Button>

      <div className="flex items-center gap-2 border-t pt-2">
        <Button
          type="button"
          size="sm"
          className="flex-1"
          onClick={save}
          disabled={pending}
        >
          {pending ? "Guardando…" : "Guardar peldaños"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => onGenerateLadder(rows[0]?.text ?? "")}
          disabled={pending}
          aria-label="Regenerar peldaños con IA"
          title="Regenerar la escalera con IA"
        >
          <Layers className="size-4" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={handleClear}
          disabled={pending}
          aria-label="Vaciar celda"
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    </div>
  );
}
