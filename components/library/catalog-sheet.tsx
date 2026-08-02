"use client";

/**
 * CatalogSheet — "Hoja del catálogo" (vista única, full-width, editable).
 *
 * Excel-like scaffold: EVERY (zone × objective × level) coordinate is a cell,
 * rendered whether or not a block exists. The coach fills cells with coach
 * notation; each save upserts the block for that cell.
 *
 *   Columns = Nivel N1..N10 (N10 a la derecha, canónico)
 *   Rows    = Zona (Z1..Z8) › Objetivo (5 por zona) — 40 filas
 *
 * Interaction model (Data-Dense + Drill-Down + Excel primitives):
 *   - Click a cell → inline notation editor (popover) with live parse preview.
 *   - Enter saves and advances to the cell below (fast top-down data entry).
 *   - When NOT editing, the grid is keyboard-driven (Excel-style):
 *       · Arrows move the active cell, Enter/F2 edits it.
 *       · Ctrl/Cmd+D fills the active cell's notation from Nlevel to N1.
 *       · Ctrl/Cmd+C copies, Ctrl/Cmd+V / paste-from-Excel writes a block of
 *         cells starting at the active cell (Tab = next level, newline = next
 *         row). Delete/Backspace clears.
 *   - The editor also has "Rellenar ↓" to apply one notation across the levels.
 *   - Filled cells link to the block detail (escalera/progresión).
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ChevronRight,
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
import type { CatalogPeldano, CatalogSheetRow } from "@/lib/library/queries";
import { summarizeLadder, ladderTooltip } from "@/lib/library/ladder-summary";
import {
  LadderPreview,
  NoLadderBadge,
  LADDER_VIEW_LABELS,
  type LadderViewMode,
} from "@/components/library/ladder-preview";
import { LadderCurve } from "@/components/library/ladder-curve";
import { CatalogHeatmap } from "@/components/library/catalog-heatmap";
import {
  classifyLadderHealth,
  type LadderHealthVerdict,
} from "@/lib/library/ladder-health";
import { LADDER_HEALTH_TOKENS } from "@/components/library/ladder-health-tokens";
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

/**
 * Low-tint zone color band, derived from the zone-badge color family
 * (`bg-zone-z*`). Two intensities per zone so adjacent zone groups stay visually
 * separated even at a glance. Subtle in both light and dark themes.
 */
const ZONE_BAND_TINT: Record<ZoneCode, string> = {
  Z1: "bg-zone-z1/15 dark:bg-zone-z1/20",
  Z2: "bg-zone-z2/15 dark:bg-zone-z2/20",
  Z3: "bg-zone-z3/15 dark:bg-zone-z3/20",
  Z4: "bg-zone-z4/15 dark:bg-zone-z4/20",
  Z5: "bg-zone-z5/15 dark:bg-zone-z5/20",
  Z6: "bg-zone-z6/15 dark:bg-zone-z6/20",
  Z7: "bg-zone-z7/15 dark:bg-zone-z7/20",
  Z8: "bg-zone-z8/15 dark:bg-zone-z8/20",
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

/**
 * Active cell as grid indices.
 * ci = column index = nivel index (0 = N1, 9 = N10)
 * ri = row index = zona × objetivo index (0..39)
 */
interface CellIndex {
  ci: number;
  ri: number;
}

function sameCoord(a: CellCoord | null, b: CellCoord): boolean {
  return (
    a !== null && a.zone === b.zone && a.objCode === b.objCode && a.level === b.level
  );
}

/**
 * SCAFFOLD_LEVELS_COLS: N1 en ci=0 (izquierda), N10 en ci=9 (derecha).
 * Progresión natural izquierda → derecha.
 */
const SCAFFOLD_LEVELS_COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

interface CatalogSheetProps {
  rows: CatalogSheetRow[];
  activeDisc: SidebarDisc;
}

/** Clave de la preferencia "ver progresiones" en la rejilla (localStorage). */
const SHOW_LADDERS_KEY = "catalog-sheet:show-ladders";
/** Clave del mapa de salud. Va APARTE del modo de texto a propósito: así al
 *  salir del mapa se vuelve exactamente al modo que el coach tenía, incluso
 *  entre recargas. Si compartieran clave, entrar al mapa la pisaría. */
const HEALTH_MAP_KEY = "catalog-sheet:health-map";

/** Suscriptores del toggle: permiten que varias instancias no se desincronicen. */
const showLaddersListeners = new Set<() => void>();

function subscribeShowLadders(onChange: () => void) {
  showLaddersListeners.add(onChange);
  return () => showLaddersListeners.delete(onChange);
}

/**
 * Los modos de la hoja. Los tres primeros son «cuánta escalera se enseña en la
 * celda» (ver LadderPreview); `salud` cambia la hoja entera por el MAPA DE
 * CALOR. Van en el mismo conmutador porque son excluyentes entre sí: dos
 * controles competirían por el mismo hueco y obligarían al coach a razonar qué
 * combinación es válida.
 */
export type SheetViewMode = LadderViewMode | "salud";

const LADDER_MODES: readonly LadderViewMode[] = ["off", "compact", "full"];

const SHEET_MODES: readonly SheetViewMode[] = [...LADDER_MODES, "salud"];

const SHEET_MODE_LABELS: Record<SheetViewMode, string> = {
  ...LADDER_VIEW_LABELS,
  salud: "Salud de la escalera",
};

function readLadderMode(): LadderViewMode {
  const saved = window.localStorage.getItem(SHOW_LADDERS_KEY);
  return LADDER_MODES.includes(saved as LadderViewMode)
    ? (saved as LadderViewMode)
    : "compact";
}

function readHealthMap(): boolean {
  return window.localStorage.getItem(HEALTH_MAP_KEY) === "1";
}

/**
 * Modo de la hoja, recordado entre visitas y leído sin romper la hidratación:
 * el servidor no tiene localStorage, así que su snapshot es SIEMPRE el valor
 * por defecto y React reconcilia en el cliente. `useSyncExternalStore` es el
 * mecanismo previsto para esto — evita el `setState` dentro de un efecto (que
 * además parpadea al primer pintado).
 */
function useSheetView(): {
  /** Modo efectivo de la hoja (lo que se pinta y lo que va `aria-pressed`). */
  sheetMode: SheetViewMode;
  /** Modo de TEXTO vigente — el que se recupera al salir del mapa. */
  ladderMode: LadderViewMode;
  setSheetMode: (next: SheetViewMode) => void;
} {
  const ladderMode = React.useSyncExternalStore(
    subscribeShowLadders,
    readLadderMode,
    () => "compact" as LadderViewMode,
  );
  const healthMap = React.useSyncExternalStore(
    subscribeShowLadders,
    readHealthMap,
    () => false,
  );
  const setSheetMode = React.useCallback((next: SheetViewMode) => {
    if (next === "salud") {
      window.localStorage.setItem(HEALTH_MAP_KEY, "1");
    } else {
      window.localStorage.setItem(HEALTH_MAP_KEY, "0");
      window.localStorage.setItem(SHOW_LADDERS_KEY, next);
    }
    for (const listener of showLaddersListeners) listener();
  }, []);
  return {
    sheetMode: healthMap ? "salud" : ladderMode,
    ladderMode,
    setSheetMode,
  };
}

// Keep SCAFFOLD_LEVELS_DISPLAY for fillDown compatibility (N1..N10 descending used in filter)
const SCAFFOLD_LEVELS_DISPLAY = [...SCAFFOLD_LEVELS].reverse() as number[];

export function CatalogSheet({ rows, activeDisc }: CatalogSheetProps) {
  const router = useRouter();
  // columns = buildScaffoldColumns() → 40 elementos, ahora son las FILAS
  const columns = React.useMemo(() => buildScaffoldColumns(), []);

  const lookup = React.useMemo(() => {
    const m = new Map<string, CatalogSheetRow>();
    for (const row of rows) {
      m.set(cellKey(row.zone_code, row.obj_code, row.level_n), row);
    }
    return m;
  }, [rows]);

  // `ladderMode` es lo que entienden las celdas (off/compact/full); `sheetMode`
  // añade `salud`, que sustituye a la rejilla entera por el mapa de calor.
  const { sheetMode, ladderMode, setSheetMode } = useSheetView();

  const filledCount = rows.length;
  // totalCells = 40 filas × 10 niveles = 400
  const totalCells = columns.length * SCAFFOLD_LEVELS_COLS.length;
  // cellsPerZone = 5 objetivos × 10 niveles = 50
  const cellsPerZone = OBJECTIVES_PER_ZONE * SCAFFOLD_LEVELS_COLS.length;

  // Filled-cell count per zone — drives the collapse defaults and auto-scroll.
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

  // collapsedZones: zonas sin contenido plegadas por defecto.
  // Se computa como derived state — las zonas vacías están plegadas
  // a menos que el usuario las haya expandido manualmente (toggledZones).
  const [toggledZones, setToggledZones] = React.useState<Set<ZoneCode>>(
    () => new Set<ZoneCode>(),
  );

  // Una zona está plegada si: vacía Y no toggled, o llena Y toggled.
  function isZoneCollapsed(zone: ZoneCode): boolean {
    const hasContent = (zoneFilledCount[zone] ?? 0) > 0;
    const toggled = toggledZones.has(zone);
    // Por defecto: vacía→plegada, llena→expandida. Toggle invierte.
    return hasContent ? toggled : !toggled;
  }

  function toggleZone(zone: ZoneCode) {
    setToggledZones((prev) => {
      const next = new Set(prev);
      if (next.has(zone)) next.delete(zone);
      else next.add(zone);
      return next;
    });
  }

  const scrollRef = React.useRef<HTMLDivElement>(null);
  // zoneHeaderRefs ahora almacena HTMLTableRowElement (bandas de zona)
  const zoneHeaderRefs = React.useRef<Record<string, HTMLTableRowElement | null>>({});
  const cellRefs = React.useRef<Record<string, HTMLTableCellElement | null>>({});

  /* ---- Mapa de calor → rejilla ------------------------------------------ */

  /**
   * Clic en una celda del mapa de salud: vuelve a la rejilla (al modo de texto
   * que el coach tenía), despliega su zona si hacía falta y abre SU editor.
   * Es lo que evita que el mapa sea una pantalla aparte: se diagnostica ahí y
   * se arregla en el mismo sitio de siempre.
   *
   * `useCallback` no es adorno: el mapa memoiza sus 400 celdas y esta función
   * es su única prop cambiante. Sin identidad estable, `React.memo` no evita
   * ni un repintado.
   */
  const openCellFromHeatmap = React.useCallback(
    (target: { zone: ZoneCode; objCode: string; level: number }) => {
      const ri = columns.findIndex(
        (c) => c.zone === target.zone && c.objective.code === target.objCode,
      );
      if (ri < 0) return;
      const ci = SCAFFOLD_LEVELS_COLS.indexOf(
        target.level as (typeof SCAFFOLD_LEVELS_COLS)[number],
      );
      if (ci < 0) return;

      // Asegura la zona DESPLEGADA (la regla de plegado es derivada, así que
      // "expandir" significa cosas distintas según si la zona tiene contenido).
      const hasContent = (zoneFilledCount[target.zone] ?? 0) > 0;
      setToggledZones((prev) => {
        const next = new Set(prev);
        if (hasContent) next.delete(target.zone);
        else next.add(target.zone);
        return next;
      });

      // Salir del mapa devuelve EXACTAMENTE el modo de texto que había.
      setSheetMode(ladderMode);
      setAnchor(null);
      // Mover la celda activa basta para que el scroll la traiga a la vista: de
      // eso ya se encarga el efecto de `[active]` que sigue al cursor con el
      // teclado. No hace falta un segundo mecanismo de scroll.
      setActive({ ci, ri });
      setEditing({ zone: target.zone, objCode: target.objCode, level: target.level });
    },
    [columns, zoneFilledCount, ladderMode, setSheetMode],
  );

  /* ---- Coordinate helpers ---------------------------------------------- */

  // ci = índice de nivel (0=N1, 9=N10), ri = índice de fila en columns
  const coordOf = React.useCallback(
    (idx: CellIndex): CellCoord => {
      const col = columns[idx.ri]; // columns[ri] = la fila (zona × objetivo)
      return {
        zone: col.zone,
        objCode: col.objective.code,
        level: SCAFFOLD_LEVELS_COLS[idx.ci],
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
    for (let ri = selRect.minRi; ri <= selRect.maxRi; ri++) {
      for (let ci = selRect.minCi; ci <= selRect.maxCi; ci++) {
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

  // On mount, jump (without animation) to the first zone that has blocks.
  // Now scroll is vertical (scrollTop).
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
    const el = zoneHeaderRefs.current[firstZoneWithContent] as HTMLTableRowElement | null;
    const container = scrollRef.current;
    if (el && container) {
      container.scrollTop = Math.max(0, el.offsetTop - container.offsetTop - 32);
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
      // "Fill down" = rellenar N1..Nlevel (todos los niveles ≤ level actual).
      // Visualmente en la nueva orientación va de la columna actual hacia la izquierda (niveles menores).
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
      runBatch(cells, `Rellenado N1–N${from.level}`);
    },
    [runBatch],
  );

  // Copiar la selección como TSV (tab=nivel, salto=fila zona×objetivo) → pegable en Excel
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
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      toast.error("El portapapeles no está disponible en este navegador.");
      return;
    }
    // Marca éxito SOLO tras el await real de la escritura; si falla, avisa
    // (antes se cantaba "copiada" aunque el clipboard rechazara — P2).
    clipboard.writeText(tsv).then(
      () =>
        toast.success(
          selCount > 1 ? `${selCount} celdas copiadas` : "Celda copiada",
        ),
      () => toast.error("No se pudo copiar al portapapeles."),
    );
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

  // Ctrl+D sobre una selección: rellena cada fila (zona×objetivo) desde su celda de nivel más bajo (ci mínimo).
  const fillSelectionDown = React.useCallback(() => {
    if (!selRect) return;
    const cells: Array<{ zone_code: string; objective_code: string; level_n: number; text: string }> = [];
    for (let ri = selRect.minRi; ri <= selRect.maxRi; ri++) {
      const srcText = textAt(coordOf({ ci: selRect.minCi, ri }));
      if (!srcText) continue;
      for (let ci = selRect.minCi; ci <= selRect.maxCi; ci++) {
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
      toast.error("La columna izquierda de la selección está vacía.");
      return;
    }
    runBatch(cells, `Rellenadas ${cells.length} celdas`);
  }, [selRect, coordOf, textAt, runBatch]);

  // dx mueve entre niveles (ci), dy mueve entre filas zona×objetivo (ri)
  const move = React.useCallback(
    (dx: number, dy: number, extend = false) => {
      const base = active ?? { ci: 0, ri: 0 };
      const next = {
        ci: Math.min(SCAFFOLD_LEVELS_COLS.length - 1, Math.max(0, base.ci + dx)),
        ri: Math.min(columns.length - 1, Math.max(0, base.ri + dy)),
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

  // Tab avanza ci (nivel), newline avanza ri (fila zona×objetivo)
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
        if (ci >= SCAFFOLD_LEVELS_COLS.length || ri >= columns.length) return;
        const col = columns[ri];
        cells.push({
          zone_code: col.zone,
          objective_code: col.objective.code,
          level_n: SCAFFOLD_LEVELS_COLS[ci],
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
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      {/* Coverage summary */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Ver la PROGRESIÓN de cada celda sin abrirla: por defecto encendido
            (petición del coach — "que cuando entren se vean las progresiones").
            La preferencia se recuerda por disciplina-agnóstica en localStorage. */}
        <div
          role="group"
          aria-label="Modo de la hoja"
          className="ml-auto flex flex-wrap items-center gap-1 rounded-md border bg-background p-0.5"
        >
          {SHEET_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setSheetMode(m)}
              aria-pressed={sheetMode === m}
              className={cn(
                "rounded px-2 py-0.5 text-xs font-medium transition-colors",
                sheetMode === m
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent",
                // El mapa mira otra cosa (si la escalera progresa, no qué
                // dice); un separador lo dice sin necesidad de explicarlo.
                m === "salud" && "ml-1 border-l pl-2.5",
              )}
            >
              {SHEET_MODE_LABELS[m]}
            </button>
          ))}
        </div>
        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
          <span className="font-bold text-foreground">{filledCount}</span>
          {" / "}
          {totalCells} celdas
        </span>
      </div>

      {/* La hoja tiene DOS caras y comparten contenedor: la rejilla
          editable y el mapa de salud. El mapa no se monta encima de la
          rejilla escondida — se desmonta: son 400 celdas cada una.  */}
      {sheetMode === "salud" ? (
        <CatalogHeatmap rows={rows} onSelectCell={openCellFromHeatmap} />
      ) : (
        <div
          ref={scrollRef}
          tabIndex={0}
          role="grid"
          aria-label={`Hoja del catálogo — ${DISC_LABELS[activeDisc] ?? activeDisc}`}
          onKeyDown={handleGridKeyDown}
          onPaste={handleGridPaste}
          className={cn(
            "relative flex-1 overflow-auto rounded-md border min-h-0",
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            (batching || generating) && "opacity-70",
          )}
        >
          {/* Empty-state guiado (P2.3): con la disciplina totalmente vacía, antepone
              orientación en vez de dejar que el coach adivine por dónde empezar.
              Las zonas vacías ya se pliegan por defecto (isZoneCollapsed), así que
              esto NO compite con una rejilla de 400 "+" — solo faltaba el mensaje.
              No sustituye la rejilla: sigue accesible justo debajo. */}
          {filledCount === 0 && (
            <div className="flex justify-center border-b bg-muted/30 px-3 py-3">
              <div className="flex max-w-md items-start gap-2.5 text-left">
                <Sparkles
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">
                    Empieza por el nivel N10 de una zona
                  </p>
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    Abre una zona (clic en su banda), define el entreno máximo en
                    la columna N10 —la de la derecha— y deja que la IA genere la
                    escalera N1–N9.
                  </p>
                </div>
              </div>
            </div>
          )}
          <table className="table-fixed w-full border-separate border-spacing-0 text-xs">
            <colgroup>
              {/* Columna etiqueta — ancho fijo */}
              <col style={{ width: "160px" }} />
              {/* 10 columnas de nivel — se reparten el resto */}
              {SCAFFOLD_LEVELS_COLS.map((l) => (
                <col key={l} style={{ width: "9%" }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {/* Esquina superior izquierda */}
                <th
                  scope="col"
                  className="sticky left-0 top-0 z-40 border-b border-r bg-background px-2 py-1.5 text-left text-[10px] font-medium text-foreground/70"
                >
                  Zona / Objetivo
                </th>
                {SCAFFOLD_LEVELS_COLS.map((level, ci) => (
                  <th
                    key={level}
                    scope="col"
                    className={cn(
                      "sticky top-0 z-20 border-b border-r px-1 py-1.5 text-center text-[10px] font-semibold",
                      level === 10
                        ? "bg-primary/10 text-primary"
                        : "bg-background text-muted-foreground",
                    )}
                    data-ci={ci}
                  >
                    <LevelBadge n={level} size="sm" />
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {SCAFFOLD_ZONE_CODES.map((zone) => {
                const zoneCount = zoneFilledCount[zone] ?? 0;
                const zoneStartRi = columns.findIndex((c) => c.zone === zone);
                const zoneColumns = columns.filter((c) => c.zone === zone); // 5 filas para esta zona
                const isCollapsed = isZoneCollapsed(zone);

                return (
                  <React.Fragment key={zone}>
                    {/* Banda de zona — colSpan=11 (etiqueta + 10 niveles) */}
                    <tr
                      ref={(el) => {
                        zoneHeaderRefs.current[zone] = el;
                      }}
                      className="cursor-pointer select-none"
                      onClick={() => toggleZone(zone)}
                    >
                      <td
                        colSpan={11}
                        className={cn(
                          "border-b px-2 py-1 text-[10px] font-semibold",
                          "bg-background/95 backdrop-blur-sm transition-colors duration-150 hover:bg-accent",
                        )}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <ChevronRight
                            className={cn(
                              "size-3 text-muted-foreground motion-safe:transition-transform motion-safe:duration-150",
                              !isCollapsed && "rotate-90",
                            )}
                          />
                          <ZoneBadge code={zone} size="sm" />
                          <span
                            className={cn(
                              "tabular-nums text-[10px]",
                              zoneCount > 0
                                ? "font-semibold text-foreground"
                                : "text-muted-foreground/25",
                            )}
                          >
                            {zoneCount > 0 ? zoneCount : "·"}
                          </span>
                          {zoneCount > 0 && (
                            <span className="text-muted-foreground/50">
                              / {cellsPerZone}
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>

                    {/* Filas de objetivo (solo si no plegada) */}
                    {!isCollapsed &&
                      zoneColumns.map((col, objIdx) => {
                        const ri = zoneStartRi + objIdx;
                        const isLastObj = objIdx === zoneColumns.length - 1;

                        return (
                          <tr
                            key={col.key}
                            className={cn("group/row", ZONE_BAND_TINT[zone])}
                          >
                            {/* Etiqueta de objetivo — sticky izquierda. Ancla un ZoneBadge
                                sólido por fila (P1.2): la banda de zona ya no es la única
                                señal de color al hacer scroll vertical dentro del grupo. */}
                            <td
                              className={cn(
                                "sticky left-0 z-10 border-r px-2 py-0",
                                isLastObj ? "border-b-2 border-b-border" : "border-b",
                                "bg-background transition-colors duration-150 group-hover/row:bg-accent/30",
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-1.5">
                                <ZoneBadge code={zone} size="sm" />
                                <span
                                  className={cn(
                                    "truncate text-[11px]",
                                    col.objective.parent === "mantenimiento"
                                      ? "text-amber-700 dark:text-amber-400"
                                      : "text-foreground/80",
                                  )}
                                >
                                  {col.objective.short}
                                </span>
                              </div>
                            </td>

                            {/* 10 celdas de nivel */}
                            {SCAFFOLD_LEVELS_COLS.map((level, ci) => {
                              const rowData = lookup.get(
                                cellKey(col.zone, col.objective.code, level),
                              );
                              const coord: CellCoord = {
                                zone: col.zone,
                                objCode: col.objective.code,
                                level,
                              };
                              const isEditing = sameCoord(editing, coord);
                              const isActive =
                                active !== null &&
                                active.ci === ci &&
                                active.ri === ri;
                              const isSelected = selCount > 1 && inSelection(ci, ri);
                              // isZoneEnd marca N10 (columna canónica) con borde derecho grueso
                              const isZoneEnd = level === 10;
                              const isN10 = level === 10;

                              return (
                                <CatalogCell
                                  key={col.key + "__" + level}
                                  coord={coord}
                                  disc={activeDisc}
                                  row={rowData}
                                  isEditing={isEditing}
                                  isActive={isActive}
                                  isSelected={isSelected}
                                  ladderMode={ladderMode}
                                  bandTint={cn(
                                    ZONE_BAND_TINT[zone],
                                    isN10 && "bg-primary/5",
                                    isLastObj && "border-b-2 border-b-border",
                                  )}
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
                                    // Avanza al siguiente objetivo (ri+1), mismo nivel (ci)
                                    if (ri + 1 < columns.length) {
                                      selectSingle({ ci, ri: ri + 1 });
                                      const nextCol = columns[ri + 1];
                                      setEditing({
                                        zone: nextCol.zone,
                                        objCode: nextCol.objective.code,
                                        level: SCAFFOLD_LEVELS_COLS[ci],
                                      });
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
                                  onGenerateColumn={(text) =>
                                    generateColumn(coord, text)
                                  }
                                  onGenerateLadder={(text) =>
                                    generateLadder(coord, text)
                                  }
                                  onRefresh={() => router.refresh()}
                                />
                              );
                            })}
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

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

      {/* Help / shortcut legend. En el mapa los atajos de la rejilla no
          aplican (no hay celda activa ni pegado): anunciarlos ahí sería
          prometer teclas que no hacen nada. */}
      {sheetMode === "salud" ? (
        <p className="text-xs text-muted-foreground">
          Cada celda es una coordenada del catálogo; el número es el recorrido
          de dureza de su escalera (del peldaño 1 al último). Clic en cualquiera
          para abrir sus peldaños en la rejilla.
        </p>
      ) : (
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
      )}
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
  /** Pinta la escalera dentro de la celda (toggle "Ver progresiones"). */
  ladderMode: LadderViewMode;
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
  ladderMode,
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

  // Resumen de la escalera para pintarla EN la celda. Memoizado por celda: la
  // rejilla tiene cientos y se recalcularía en cada render de scroll.
  const ladder = React.useMemo(
    () => (row ? summarizeLadder(row.peldanos) : null),
    [row],
  );
  const ladderTitle = React.useMemo(
    () => (row ? ladderTooltip(row.peldanos) : ""),
    [row],
  );
  /** Textos en orden — solo los consume el modo `full` de LadderPreview. */
  const ladderStepTexts = React.useMemo(
    () =>
      (row?.peldanos ?? [])
        .map((p) => (p.text ?? "").trim())
        .filter((t) => t.length > 0),
    [row],
  );
  // Salud de la escalera con lo YA medido en BD (no recalcula dureza). Se
  // memoiza como el resto: son 400 celdas y esto corre en cada render.
  const ladderHealth = React.useMemo(
    () =>
      row
        ? classifyLadderHealth({
            rungs: row.peldanos.length,
            span: row.hardness_span,
            mechanic: row.progression_mechanic,
          })
        : null,
    [row],
  );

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
        "flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 overflow-hidden px-1",
        // Con la progresión visible la celda necesita ancho REAL o el texto
        // se recorta a nada; la rejilla ya scrollea en horizontal.
        ladderMode !== "off" ? "min-h-12 min-w-[132px] py-1" : "h-12 min-w-[56px]",
        "transition-colors duration-150 hover:bg-accent",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
      title={ladderMode !== "off" ? ladderTitle : undefined}
      aria-label={`Editar ${coord.zone} ${coord.objCode} N${coord.level} — ${getCellVolume(row)}`}
    >
      <span className="text-sm font-bold tabular-nums leading-none text-foreground">
        {getCellVolume(row) || "·"}
      </span>
      {/* LA PROGRESIÓN, legible sin abrir la celda (ver LadderPreview). */}
      {ladder && (
        <LadderPreview
          summary={ladder}
          mode={ladderMode}
          steps={ladderStepTexts}
        />
      )}
      {/* `flex-wrap`: con la progresión visible caben conteo + 2 badges y sin
          esto se salían de la celda pisando a la vecina. */}
      <div className="flex max-w-full flex-wrap items-center justify-center gap-0.5">
        <span className="text-[11px] tabular-nums leading-none text-muted-foreground">
          {row.ladder_count} pelda{row.ladder_count === 1 ? "ño" : "ños"}
        </span>
        {/* Chivato de escalera falsa: un único peldaño, o N peldaños con el
            MISMO texto. Es lo que delata el relleno autogenerado sin salir de
            la rejilla (hoy ~106 bloques del catálogo están así). */}
        {ladder?.isDegenerate && <NoLadderBadge />}
        {/* F4 derivation badges */}
        {state === "auto" && (
          <span className="rounded bg-muted px-0.5 py-px text-[10px] font-medium leading-none text-muted-foreground">
            auto
          </span>
        )}
        {state === "locked" && (
          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-0.5 py-px text-[10px] font-medium leading-none text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
            <Lock className="size-2.5" />
            fijado
          </span>
        )}
        {state === "canonical" && (
          <span className="rounded bg-primary/10 px-0.5 py-px text-[10px] font-medium leading-none text-primary">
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
        "group/cell flex h-12 w-full min-w-[56px] cursor-pointer items-center justify-center px-1",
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
              className="flex h-12 w-full min-w-[56px] cursor-pointer items-center justify-center px-1 text-[10px] font-semibold text-primary"
            >
              {row ? getCellVolume(row) || "editar" : "editar"}
            </button>
          }
        />
        <PopoverContent
          align="center"
          side="bottom"
          // Celda con escalera -> PeldanosEditor pinta una tabla de 4
          // columnas (Semana 1-3 + FINAL); w-96 la deja apretadísima. Un
          // popover más ancho SOLO para ese caso evita imponerle el mismo
          // ensanche a SingleCellEditor (celda vacía / 1 peldaño), que no lo
          // necesita.
          className={cn("w-96", (row?.peldanos.length ?? 0) >= 2 && "w-[34rem]")}
        >
          <CellEditor
            coord={coord}
            disc={disc}
            initialText={row?.description ?? ""}
            initialPeldanos={row?.peldanos ?? []}
            blockId={row?.id ?? null}
            derivationState={state}
            ladderHealth={ladderHealth}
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
  /** Los peldaños guardados, CON sus métricas de dureza — las pinta LadderCurve. */
  initialPeldanos: CatalogPeldano[];
  blockId: number | null;
  /** F4: derivation state for badge / override UX. */
  derivationState: CellDerivationState;
  /** Veredicto de salud de la escalera — YA calculado con lo medido en BD. */
  ladderHealth: LadderHealthVerdict | null;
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
        {/* Fill-down: desde el nivel actual hacia N1 */}
        {coord.level > 1 ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleFillDown}
            disabled={pending}
            aria-label={`Rellenar N1–N${coord.level} con esta notación`}
            title={`Rellenar N1–N${coord.level} con esta notación`}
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
              <ArrowDownToLine className="size-3" /> rellenar N1–N{coord.level}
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
/* Editor de PELDAÑOS (celda con varios) — tabla 4 columnas × N peldaños      */
/* -------------------------------------------------------------------------- */

/* `WeekColumnField` / `WEEK_COLUMNS` vivían aquí para una tabla de 4 columnas
   (Semana 1-3 + FINAL) que ya no existe: el editor es una lista de peldaños
   desde que el eje "semana" se retiró del catálogo. Eran código muerto que
   eslint marcaba en cada pasada. */

function PeldanosEditor({
  coord,
  disc,
  initialPeldanos,
  blockId,
  derivationState,
  ladderHealth,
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

      {/* LA CURVA. Los textos de abajo dicen qué hay en cada peldaño; esto
          dice si de verdad suben, dónde está el salto y quién se sale. */}
      <section
        aria-label="Curva de dureza de los peldaños"
        className="rounded-md border bg-muted/20 p-2"
      >
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h4 className="text-[11px] font-semibold text-foreground">
            Dureza de los peldaños
          </h4>
          {ladderHealth && (
            <span
              className={cn(
                "rounded px-1 py-px text-[10px] font-medium leading-none",
                LADDER_HEALTH_TOKENS[ladderHealth.health].cell,
              )}
              title={ladderHealth.label}
            >
              {LADDER_HEALTH_TOKENS[ladderHealth.health].label}
            </span>
          )}
        </div>
        <LadderCurve rungs={initialPeldanos} />
        <p className="mt-1 text-[10px] leading-tight text-muted-foreground">
          Medida en el último guardado — al editar el texto, la curva se
          actualiza cuando guardas.
        </p>
      </section>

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
