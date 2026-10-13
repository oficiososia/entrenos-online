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
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ChevronRight,
  CornerDownLeft,
  ExternalLink,
  Layers,
  Lock,
  LockOpen,
  MessagesSquare,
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
import { cellVolumeLabel } from "@/lib/library/catalog-volume";
import { cn } from "@/lib/utils";
import type { CatalogColgada, CatalogPeldano, CatalogSheetRow } from "@/lib/library/queries";
import {
  groupHangingByParent,
  findSiblingLevelByVolume,
  type SiblingCellVolume,
} from "@/lib/library/hanging-alternatives";
import { summarizeLadder, ladderTooltip } from "@/lib/library/ladder-summary";
import { buildLadderBars } from "@/lib/library/ladder-bars";
import type { ProgressionSemantics } from "@/lib/periodization/progression-semantics";
import { ProgressionHeader } from "@/components/library/progression-semantics-view";
import {
  LadderPreview,
  NoLadderBadge,
  LADDER_VIEW_LABELS,
  type LadderViewMode,
} from "@/components/library/ladder-preview";
import { LadderCurve } from "@/components/library/ladder-curve";
import { useLadderMode, LADDER_MODES } from "@/components/library/use-ladder-mode";
import {
  classifyLadderHealth,
  type LadderHealthVerdict,
} from "@/lib/library/ladder-health";
import { LADDER_HEALTH_TOKENS } from "@/components/library/ladder-health-tokens";
import type { LadderDisc } from "@/lib/library/types";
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
// GUARDAR NO DESTRUYE: enseña cuánto se perdería y reintenta solo si él acepta.
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";
import {
  proposeCatalogColumn,
  proposeCatalogLadder,
} from "@/app/(app)/library/catalog-ai-actions";
import {
  promoteAlternative,
  discardAlternative,
  moveAlternativeToLevel,
} from "@/app/(app)/library/alternative-actions";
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

/**
 * El volumen de una celda de la hoja. Era una COPIA LITERAL de `cellVolumeLabel`
 * (`lib/library/catalog-volume.ts`) — la misma cascada de cuatro campos,
 * escrita dos veces — y las copias se separaron: la de aquí escribía `1500m` y
 * la de allí `1500 m`. Ahora llama a la buena, que es lo que ya hace el mapa.
 */
function getCellVolume(row: CatalogSheetRow): string {
  return cellVolumeLabel(row);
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
  activeDisc: LadderDisc;
}

/* El modo de progresión (`useLadderMode`) vivía aquí como barra global de la
   hoja. Se mudó a `use-ladder-mode.ts` y su control a la pantalla de la celda,
   que es donde la pregunta "¿cuánto quiero ver de esta escalera?" significa
   algo. La hoja sigue leyendo la misma preferencia. */

// Keep SCAFFOLD_LEVELS_DISPLAY for fillDown compatibility (N1..N10 descending used in filter)
const SCAFFOLD_LEVELS_DISPLAY = [...SCAFFOLD_LEVELS].reverse() as number[];

export function CatalogSheet({ rows, activeDisc }: CatalogSheetProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // columns = buildScaffoldColumns() → 40 elementos, ahora son las FILAS
  const columns = React.useMemo(() => buildScaffoldColumns(), []);

  const lookup = React.useMemo(() => {
    const m = new Map<string, CatalogSheetRow>();
    for (const row of rows) {
      m.set(cellKey(row.zone_code, row.obj_code, row.level_n), row);
    }
    return m;
  }, [rows]);

  // Volúmenes canónicos por familia — lo que permite avisar "esto es Nx"
  // cuando una alternativa colgada cuadra (±5%) con la celda de otro nivel.
  // La hoja YA tiene todas las celdas de la disciplina: cero queries extra.
  const familyVolumeIndex = React.useMemo(() => {
    const m = new Map<string, SiblingCellVolume[]>();
    for (const row of rows) {
      if (!row.family_id) continue;
      const list = m.get(row.family_id) ?? [];
      list.push({
        block_id: row.id,
        level_n: row.level_n,
        zone_volume_seconds: row.zone_volume_seconds,
        zone_volume_meters: row.zone_volume_meters,
      });
      m.set(row.family_id, list);
    }
    return m;
  }, [rows]);

  const [ladderMode, setLadderMode] = useLadderMode();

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
        // GUARDAR NO DESTRUYE: el lote no aborta por una celda, la OMITE — y
        // aquí se dice cuál y cuánto, con el aviso separado del éxito para que
        // no se lea como parte de él.
        if (res.data?.aviso) toast.warning(res.data.aviso, { duration: 12000 });
        router.refresh();
      });
    },
    [activeDisc, router],
  );

  /* ---- Hablar de un entreno con el copiloto ----------------------------- */

  /**
   * Lleva un peldaño concreto (workouts.id) a la conversación del copiloto vía
   * `?about=<workoutId>`: el panel resuelve en servidor su texto, coordenada y
   * métricas, los enseña en un chip y se los manda al agente. Así el coach pide
   * "hazme una variación más suave" sin pegar nada.
   *
   * Quita `improve` al hacerlo: son dos intenciones distintas sobre un entreno
   * (variarlo vs hablar de él) y tenerlas a la vez dejaría el panel con dos
   * banners y al agente con dos instrucciones. El flujo "Mejorar con IA" sigue
   * intacto — simplemente no conviven en la misma URL.
   */
  const talkAbout = React.useCallback(
    (workoutId: number) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("about", String(workoutId));
      params.delete("improve");
      const base = pathname ?? "/library";
      router.push(`${base}?${params.toString()}`, { scroll: false });
      setEditing(null);
    },
    [router, pathname, searchParams],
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
        if (res.data?.aviso) toast.warning(res.data.aviso, { duration: 12000 });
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
        const res = await guardarAunquePierda((confirmar_perdida) =>
          setCatalogLadder({
            discipline_code: activeDisc,
            zone_code: ladderFill.zone,
            objective_code: ladderFill.objCode,
            level_n: ladderFill.level,
            peldanos,
            confirmar_perdida,
          }),
        );
        if (!res) return; // el entrenador ha dicho que no quiere perderlo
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
          {LADDER_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setLadderMode(m)}
              aria-pressed={ladderMode === m}
              className={cn(
                "rounded px-2 py-0.5 text-xs font-medium transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3",
                ladderMode === m
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              {LADDER_VIEW_LABELS[m]}
            </button>
          ))}
        </div>
        <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium tabular-nums text-muted-foreground">
          <span className="font-bold text-foreground">{filledCount}</span>
          {" / "}
          {totalCells} celdas
        </span>
      </div>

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
                <p className="text-xs leading-snug text-muted-foreground">
                  Abre una zona (clic en su banda), define el entreno máximo en
                  la columna N10 —la de la derecha— y deja que la IA genere la
                  escalera N1–N9.
                </p>
              </div>
            </div>
          </div>
        )}
        {/* `table-fixed` SOLO sin progresiones: reparte el ancho a partes
            iguales e IGNORA el min-width de las celdas, así que en los modos
            compacto/completo el texto de la escalera desbordaba pisando la
            columna vecina (visto en pantalla con el catálogo real). Con las
            progresiones visibles, layout automático: cada columna crece con
            su contenido y la rejilla scrollea en horizontal, que para eso
            está el contenedor. */}
        {/* `min-w-[720px]` es la clave del arreglo móvil: con `table-fixed
            w-full` (modo "off") y sin mínimo, el navegador metía las 10
            columnas de nivel + la etiqueta dentro de los ~390px del móvil,
            colapsando cada celda a ~20px y RECORTANDO su contenido (volumen +
            badges quedaban invisibles). El mínimo obliga a la tabla a ser más
            ancha que el viewport y deja que el contenedor haga scroll
            horizontal (ya tiene `overflow-auto`). En desktop `w-full` manda
            porque supera de sobra el mínimo, así que nada cambia. */}
        <table
          className={cn(
            "w-full min-w-[720px] border-separate border-spacing-0 text-xs",
            ladderMode === "off" && "table-fixed",
          )}
        >
          <colgroup>
            {/* Columna etiqueta — ancho fijo (más estrecha en móvil para dejar
                sitio a las celdas de nivel). */}
            <col className="w-[120px] sm:w-40" />
            {/* 10 columnas de nivel — se reparten el resto (solo table-fixed) */}
            {SCAFFOLD_LEVELS_COLS.map((l) => (
              <col key={l} style={ladderMode === "off" ? { width: "9%" } : undefined} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {/* Esquina superior izquierda */}
              <th
                scope="col"
                className="sticky left-0 top-0 z-40 border-b border-r bg-background px-2 py-1.5 text-left text-xs font-medium text-foreground/70"
              >
                Zona / Objetivo
              </th>
              {SCAFFOLD_LEVELS_COLS.map((level, ci) => (
                <th
                  key={level}
                  scope="col"
                  className={cn(
                    "sticky top-0 z-20 border-b border-r px-1 py-1.5 text-center text-xs font-semibold",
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
                        "border-b px-2 py-1 text-xs font-semibold",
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
                            "tabular-nums text-xs",
                            zoneCount > 0
                              ? "font-semibold text-foreground"
                              : "text-muted-foreground",
                          )}
                        >
                          {zoneCount > 0 ? zoneCount : "·"}
                        </span>
                        {zoneCount > 0 && (
                          <span className="text-muted-foreground">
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
                                  "truncate text-xs",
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
                                onTalkAbout={talkAbout}
                                onRefresh={() => router.refresh()}
                                familySiblings={
                                  rowData?.family_id
                                    ? familyVolumeIndex.get(rowData.family_id) ?? []
                                    : []
                                }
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

      {/* Help / shortcut legend — teclado, solo se muestra en pantallas md+
          En móvil las teclas de acceso directo no aplican (pantalla táctil). */}
      <div className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground md:flex">
        <span className="inline-flex items-center gap-1">
          Click escribe en notación
          <span className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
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
      <kbd className="rounded border bg-muted px-1 font-sans text-xs font-medium text-foreground">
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
  disc: LadderDisc;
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
  /** Lleva ESE peldaño (workouts.id) a la conversación del copiloto. */
  onTalkAbout: (workoutId: number) => void;
  /** Called after a lock/unlock toggle to trigger a data refresh. */
  onRefresh: () => void;
  /**
   * Volúmenes canónicos de TODAS las celdas de la familia de esta celda
   * (para el aviso "esto es Nx" de las alternativas colgadas). Vacío si la
   * celda no tiene familia o no hay colgadas que avisar.
   */
  familySiblings: SiblingCellVolume[];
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
  onTalkAbout,
  onRefresh,
  familySiblings,
}: CatalogCellProps) {
  const state = cellDerivationState(coord, row);
  const colgadasCount = row?.colgadas?.length ?? 0;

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
  /** Textos en orden — el respaldo del modo `full` cuando no hay barras. */
  const ladderStepTexts = React.useMemo(
    () =>
      (row?.peldanos ?? [])
        .map((p) => (p.text ?? "").trim())
        .filter((t) => t.length > 0),
    [row],
  );
  /**
   * QUÉ ES esta progresión (esqueleto + perilla + flags de honestidad). Llega
   * ya parseada de la query; `null` en las 140 celdas sin semántica, y ahí no
   * se pinta nada extra.
   */
  const semantics: ProgressionSemantics | null = row?.progression_semantics ?? null;
  /**
   * Las filas del Boceto B. Memoizado como el resto: son 400 celdas y esto
   * trocea 10 textos por celda en cada render de la rejilla.
   */
  const ladderBars = React.useMemo(
    () =>
      row && row.peldanos.length > 0
        ? buildLadderBars(
            row.peldanos.map((p) => ({
              idx: p.idx,
              text: p.text,
              hardness: p.hardness,
              zoneAmount: p.zone_amount ?? null,
            })),
            semantics,
          )
        : null,
    [row, semantics],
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
          bars={ladderBars}
          semantics={semantics}
        />
      )}
      {/* `flex-wrap`: con la progresión visible caben conteo + 2 badges y sin
          esto se salían de la celda pisando a la vecina. */}
      <div className="flex max-w-full flex-wrap items-center justify-center gap-0.5">
        <span className="text-xs tabular-nums leading-none text-muted-foreground">
          {row.ladder_count} pelda{row.ladder_count === 1 ? "ño" : "ños"}
        </span>
        {/* Chivato de escalera falsa: un único peldaño, o N peldaños con el
            MISMO texto. Es lo que delata el relleno autogenerado sin salir de
            la rejilla (hoy ~106 bloques del catálogo están así). */}
        {ladder?.isDegenerate && <NoLadderBadge />}
        {/* Alternativas COLGADAS: la celda no cambia, solo avisa (mock
            aprobado). Cero ruido cuando no hay ninguna. */}
        {colgadasCount > 0 && (
          <span className="rounded-full bg-violet-100 px-1.5 py-px text-xs font-semibold leading-none text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
            +{colgadasCount} alternativa{colgadasCount === 1 ? "" : "s"}
          </span>
        )}
        {/* F4 derivation badges */}
        {state === "auto" && (
          <span className="rounded bg-muted px-0.5 py-px text-xs font-medium leading-none text-muted-foreground">
            auto
          </span>
        )}
        {state === "locked" && (
          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-0.5 py-px text-xs font-medium leading-none text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
            <Lock className="size-2.5" />
            fijado
          </span>
        )}
        {state === "canonical" && (
          <span className="rounded bg-primary/10 px-0.5 py-px text-xs font-medium leading-none text-primary">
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
        "text-muted-foreground transition-colors duration-150",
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
              className="flex h-12 w-full min-w-[56px] cursor-pointer items-center justify-center px-1 text-xs font-semibold text-primary"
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
          // El editor con escalera + curva supera los 980px de alto: sin tope
          // propio se sale del viewport por arriba (la curva quedaba cortada o
          // fuera en monitores de 900px). --available-height la pone el
          // Positioner de Base UI según el hueco real de colisión.
          className={cn(
            "w-96 max-h-[min(85svh,var(--available-height))] overflow-y-auto",
            (row?.peldanos.length ?? 0) >= 2 && "w-[34rem]",
          )}
        >
          <CellEditor
            coord={coord}
            disc={disc}
            initialText={row?.description ?? ""}
            initialPeldanos={row?.peldanos ?? []}
            colgadas={row?.colgadas ?? []}
            familySiblings={familySiblings}
            blockId={row?.id ?? null}
            derivationState={state}
            ladderHealth={ladderHealth}
            semantics={semantics}
            onClose={onClose}
            onSavedAdvance={onSavedAdvance}
            onFillDown={onFillDown}
            onGenerateColumn={onGenerateColumn}
            onGenerateLadder={onGenerateLadder}
            onTalkAbout={onTalkAbout}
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

const DISC_TO_NOTATION: Record<LadderDisc, NotationDisciplineCode> = {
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
  disc: LadderDisc;
  initialText: string;
  /** Los peldaños guardados, CON sus métricas de dureza — las pinta LadderCurve. */
  initialPeldanos: CatalogPeldano[];
  /** Alternativas COLGADAS de la celda (variation_index NULL) — no son peldaños. */
  colgadas: CatalogColgada[];
  /** Volúmenes de la familia para el aviso "esto es Nx" de cada colgada. */
  familySiblings: SiblingCellVolume[];
  blockId: number | null;
  /** F4: derivation state for badge / override UX. */
  derivationState: CellDerivationState;
  /** Veredicto de salud de la escalera — YA calculado con lo medido en BD. */
  ladderHealth: LadderHealthVerdict | null;
  /** Esqueleto + perilla de la celda (jsonb ya parseado). null = sin semántica. */
  semantics: ProgressionSemantics | null;
  onClose: () => void;
  onSavedAdvance: () => void;
  onFillDown: (text: string) => void;
  onGenerateColumn: (text: string) => void;
  onGenerateLadder: (text: string) => void;
  /** Lleva ESE peldaño (workouts.id) a la conversación del copiloto. */
  onTalkAbout: (workoutId: number) => void;
  onRefresh: () => void;
}

function CellEditor(props: CellEditorProps) {
  // Celda con varios peldaños → editor de lista (ver/editar TODO lo que hay).
  // También con UNA sola fila si hay colgadas: el editor simple no sabe
  // pintarlas y quedarían invisibles pese al chip "+N alternativas".
  if (props.initialPeldanos.length >= 2 || props.colgadas.length > 0) {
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
        "mb-2 flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs",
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
            <span className="size-4 shrink-0 rounded-sm bg-muted-foreground/20 text-center text-xs font-bold leading-4 text-muted-foreground">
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
          "inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-xs font-medium transition-colors",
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
  initialPeldanos,
  blockId,
  derivationState,
  onClose,
  onSavedAdvance,
  onFillDown,
  onGenerateColumn,
  onGenerateLadder,
  onTalkAbout,
  onRefresh,
}: CellEditorProps) {
  const router = useRouter();
  const [text, setText] = React.useState(initialText);
  // El peldaño de esta celda (celda de 1) — es lo que se lleva al copiloto.
  const talkableWorkoutId = initialPeldanos[0]?.id || null;
  const [pending, startTransition] = React.useTransition();

  function save(advance: boolean) {
    const trimmed = text.trim();
    if (!trimmed) {
      toast.error("Escribe el contenido de la celda.");
      return;
    }
    startTransition(async () => {
      const res = await guardarAunquePierda((confirmar_perdida) =>
        upsertCatalogCell({
          discipline_code: disc,
          zone_code: coord.zone,
          objective_code: coord.objCode,
          level_n: coord.level,
          text: trimmed,
          confirmar_perdida,
        }),
      );
      if (!res) return; // el entrenador ha dicho que no quiere perderlo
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
      // SI EL TEXTO NO CAMBIA, MANDA LA GUARDADA: cuando eso pasa hay que
      // decirlo. Separado del éxito para que no se lea como parte de él, igual
      // que el aviso de las celdas omitidas del lote.
      if (res.data?.aviso) toast.warning(res.data.aviso, { duration: 12000 });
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
          <p className="text-xs font-medium text-muted-foreground">
            {OBJ_NAME_BY_CODE[coord.objCode] ?? coord.objCode}
          </p>
        </div>
        {blockId != null ? (
          <Link
            href={`/library/blocks/${blockId}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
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

      {/* Llevar ESTE entreno al copiloto (no lo toca: abre la conversación con
          su texto y coordenada delante). Solo con un peldaño ya guardado. */}
      {talkableWorkoutId != null ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => onTalkAbout(talkableWorkoutId)}
          disabled={pending}
          title="Abrir el copiloto con este entreno como contexto"
        >
          <MessagesSquare className="mr-1 size-4" /> Hablar de este entreno
        </Button>
      ) : null}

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
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border bg-muted px-1 font-sans text-xs font-medium">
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
          <kbd className="rounded border bg-muted px-1 font-sans text-xs font-medium">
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
  colgadas,
  familySiblings,
  blockId,
  derivationState,
  ladderHealth,
  semantics,
  onClose,
  onGenerateLadder,
  onTalkAbout,
  onRefresh,
}: CellEditorProps) {
  const router = useRouter();
  const [rows, setRows] = React.useState(() =>
    initialPeldanos.map((p) => ({ id: p.id, peldano: p.idx, text: p.text, peldano_locked: p.peldano_locked })),
  );
  const [pending, startTransition] = React.useTransition();
  const [lockPending, startLockTransition] = React.useTransition();
  const [altPending, startAltTransition] = React.useTransition();

  // Alternativas COLGADAS agrupadas por su peldaño semilla. Empiezan
  // expandidas (el coach suele venir del chip "+N alternativas"); el "+N ▾"
  // de cada peldaño las pliega.
  const colgadasByParent = React.useMemo(
    () => groupHangingByParent(colgadas),
    [colgadas],
  );
  const [collapsedParents, setCollapsedParents] = React.useState<Set<number>>(
    () => new Set<number>(),
  );
  function toggleParent(parentId: number) {
    setCollapsedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  }

  function handlePromote(colgadaId: number) {
    // TODO(ui): sustituir este `window.prompt` nativo por un diálogo in-app con
    // un input numérico (rompe el estilo y no es accesible). Requiere un modal
    // con estado propio; se deja anotado a propósito por alcance (QA opcional).
    const raw =
      typeof window !== "undefined"
        ? window.prompt("¿A qué peldaño la promociono? (1-10). Si está ocupado, el actual pasa a colgada de la promovida.")
        : null;
    if (raw == null) return;
    const targetIndex = Number.parseInt(raw.trim(), 10);
    if (!Number.isInteger(targetIndex) || targetIndex < 1 || targetIndex > 10) {
      toast.error("El peldaño destino debe ser un número entre 1 y 10.");
      return;
    }
    startAltTransition(async () => {
      const res = await promoteAlternative({ workout_id: colgadaId, target_index: targetIndex });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        res.data?.displaced_workout_id != null
          ? `Promocionada al peldaño ${targetIndex} · el anterior pasa a colgada de la nueva`
          : `Promocionada al peldaño ${targetIndex}`,
      );
      router.refresh();
      onClose();
    });
  }

  function handleDiscard(colgadaId: number) {
    if (
      typeof window !== "undefined" &&
      !window.confirm("¿Descartar esta alternativa? Se borra (la escalera no se toca).")
    ) {
      return;
    }
    startAltTransition(async () => {
      const res = await discardAlternative({ workout_id: colgadaId });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Alternativa descartada");
      router.refresh();
      onRefresh();
    });
  }

  function handleMove(colgadaId: number, targetBlockId: number, targetLevel: number) {
    startAltTransition(async () => {
      const res = await moveAlternativeToLevel({
        workout_id: colgadaId,
        target_block_id: targetBlockId,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Llevada a N${targetLevel} · colgada del peldaño más cercano en dureza`);
      router.refresh();
      onClose();
    });
  }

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
      const res = await guardarAunquePierda((confirmar_perdida) =>
        setCatalogLadder({
          discipline_code: disc,
          zone_code: coord.zone,
          objective_code: coord.objCode,
          level_n: coord.level,
          peldanos,
          confirmar_perdida,
        }),
      );
      if (!res) return; // el entrenador ha dicho que no quiere perderlo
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
          <p className="text-xs font-medium text-muted-foreground">
            {OBJ_NAME_BY_CODE[coord.objCode] ?? coord.objCode} ·{" "}
            <span className="tabular-nums">{rows.length}</span> peldaños
          </p>
        </div>
        {blockId != null ? (
          <Link
            href={`/library/blocks/${blockId}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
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

      {/* QUÉ ES esta progresión, antes que CÓMO de dura es. El esqueleto y la
          perilla son la frase con la que el coach piensa la celda; la curva de
          abajo es la comprobación. Puestos al revés, se lee un gráfico sin
          saber qué se está mirando. */}
      {semantics && <ProgressionHeader semantics={semantics} variant="popover" />}

      {/* LA CURVA. Los textos de abajo dicen qué hay en cada peldaño; esto
          dice si de verdad suben, dónde está el salto y quién se sale. */}
      <section
        aria-label="Curva de dureza de los peldaños"
        className="rounded-md border bg-muted/20 p-2"
      >
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h4 className="text-xs font-semibold text-foreground">
            Dureza de los peldaños
          </h4>
          {/* Muestra el veredicto solo cuando hay ≥2 peldaños para comparar.
              Con un único peldaño (ej. "1500m continuo Z1") classifyLadderHealth
              devuelve health:"plana" reason:"sin-escalera" aunque la celda no
              tenga nada malo — simplemente no hay escalera que evaluar, y el
              badge rojo sería un falso positivo de parseo. */}
          {ladderHealth && ladderHealth.rungs >= 2 && (
            <span
              className={cn(
                "rounded px-1 py-px text-xs font-medium leading-none",
                LADDER_HEALTH_TOKENS[ladderHealth.health].cell,
              )}
              title={ladderHealth.label}
            >
              {LADDER_HEALTH_TOKENS[ladderHealth.health].label}
            </span>
          )}
        </div>
        <LadderCurve rungs={initialPeldanos} />
        <p className="mt-1 text-xs leading-tight text-muted-foreground">
          Medida en el último guardado — al editar el texto, la curva se
          actualiza cuando guardas.
        </p>
      </section>

      {/* Hablar de la celda con el copiloto. Por defecto lleva el peldaño base
          (el 1); cada fila tiene además su propio botón para hablar de ESE. */}
      {rows[0]?.id ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => onTalkAbout(rows[0].id)}
          disabled={pending}
          title="Abrir el copiloto con el peldaño 1 de esta celda como contexto"
        >
          <MessagesSquare className="mr-1 size-4" /> Hablar de este entreno
        </Button>
      ) : null}

      <p className="-mt-1 text-xs text-muted-foreground">
        Peldaño 1 = más fraccionado · {rows.length} = más continuo. Edita lo que
        haya, o habla de un peldaño concreto con{" "}
        <MessagesSquare className="inline size-3 align-text-bottom" aria-hidden />.
      </p>

      <div className="flex max-h-[48vh] flex-col gap-1.5 overflow-y-auto pr-1">
        {rows.map((row, i) => {
          const rowColgadas = colgadasByParent.get(row.id) ?? [];
          const rowCollapsed = collapsedParents.has(row.id);
          return (
          <React.Fragment key={i}>
          <div className="flex items-start gap-1.5">
            <div className="flex w-7 shrink-0 flex-col items-center gap-0.5 pt-1.5 pointer-coarse:w-11">
              <span className="text-center text-xs font-semibold tabular-nums text-muted-foreground">
                {row.peldano}
              </span>
              {/* F4: per-peldaño lock indicator (visible for derived levels in families) */}
              {(derivationState === "auto" || derivationState === "locked") && (
                <button
                  type="button"
                  onClick={() => handleTogglePeldanoLock(row.id, row.peldano, row.peldano_locked)}
                  disabled={lockPending}
                  className={cn(
                    "inline-flex items-center justify-center rounded p-0.5 transition-colors pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-ring",
                    row.peldano_locked
                      ? "text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                      : "text-muted-foreground hover:text-muted-foreground hover:bg-accent",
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
              {/* Hablar de ESTE peldaño con el copiloto (cada peldaño es un
                  entreno distinto: su texto y sus métricas son suyos). */}
              {row.id ? (
                <button
                  type="button"
                  onClick={() => onTalkAbout(row.id)}
                  className="inline-flex items-center justify-center rounded p-0.5 text-muted-foreground transition-colors pointer-coarse:size-11 hover:bg-accent hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label={`Hablar del peldaño ${row.peldano} con el copiloto`}
                  title="Hablar de este peldaño con el copiloto"
                >
                  <MessagesSquare className="size-2.5" />
                </button>
              ) : null}
            </div>
            <Textarea
              value={row.text}
              onChange={(e) => updateRow(i, e.target.value)}
              rows={1}
              className="min-h-8 resize-y font-mono text-xs leading-snug"
              aria-label={`Peldaño ${row.peldano}`}
            />
            {/* "+N ▾" — las alternativas COLGADAS de este peldaño (mock). */}
            {rowColgadas.length > 0 && (
              <button
                type="button"
                data-testid={`colgadas-toggle-${row.id}`}
                onClick={() => toggleParent(row.id)}
                className="shrink-0 rounded px-1 pt-1.5 text-xs font-bold text-violet-600 transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-ring dark:text-violet-400 dark:hover:bg-violet-950/40"
                aria-expanded={!rowCollapsed}
                aria-label={`${rowColgadas.length} alternativa${rowColgadas.length === 1 ? "" : "s"} del peldaño ${row.peldano}`}
                title={`${rowColgadas.length} alternativa${rowColgadas.length === 1 ? "" : "s"} colgada${rowColgadas.length === 1 ? "" : "s"} de este peldaño`}
              >
                +{rowColgadas.length} {rowCollapsed ? "▸" : "▾"}
              </button>
            )}
          </div>
          {!rowCollapsed &&
            rowColgadas.map((c) => (
              <ColgadaRow
                key={c.id}
                colgada={c}
                currentLevel={coord.level}
                familySiblings={familySiblings}
                disabled={altPending || pending}
                onPromote={() => handlePromote(c.id)}
                onDiscard={() => handleDiscard(c.id)}
                onMove={handleMove}
              />
            ))}
          </React.Fragment>
          );
        })}
      </div>

      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 justify-start text-xs text-muted-foreground"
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

/* -------------------------------------------------------------------------- */
/* Alternativa colgada — la fila violeta bajo su peldaño semilla               */
/* -------------------------------------------------------------------------- */

/**
 * Una alternativa COLGADA, indentada bajo su peldaño semilla (estilo del mock
 * aprobado): borde violeta, tag de origen ("generada"), su dureza en la
 * barrita, y las acciones [Promocionar] / [Descartar]. Si su volumen cuadra
 * (±5%) con la celda de OTRO nivel de la familia, avisa "esto es Nx" y ofrece
 * [Llevar a Nx].
 */
function ColgadaRow({
  colgada,
  currentLevel,
  familySiblings,
  disabled,
  onPromote,
  onDiscard,
  onMove,
}: {
  colgada: CatalogColgada;
  currentLevel: number;
  familySiblings: SiblingCellVolume[];
  disabled: boolean;
  onPromote: () => void;
  onDiscard: () => void;
  onMove: (colgadaId: number, targetBlockId: number, targetLevel: number) => void;
}) {
  // "Esto es Nx": el volumen MEDIDO de la colgada contra los volúmenes
  // canónicos de la familia (mismo criterio ±5% que raise_workout_volume).
  const fit = React.useMemo(() => {
    if (colgada.zone_amount == null || colgada.measure_unit == null) return null;
    return findSiblingLevelByVolume(
      { amount: colgada.zone_amount, unit: colgada.measure_unit },
      familySiblings,
      currentLevel,
    );
  }, [colgada.zone_amount, colgada.measure_unit, familySiblings, currentLevel]);

  const sourceTag =
    colgada.source === "llm_variation"
      ? "generada"
      : colgada.source === "voice"
        ? "voz"
        : "del coach";

  const volumeLabel =
    colgada.zone_amount == null
      ? null
      : colgada.measure_unit === "m"
        ? formatVolume(colgada.zone_amount)
        : formatDuration(colgada.zone_amount);

  return (
    <div
      data-testid={`colgada-row-${colgada.id}`}
      className="ml-7 flex items-start gap-1.5 border-l-2 border-violet-200 bg-gradient-to-r from-violet-50/60 to-transparent py-1 pl-2.5 dark:border-violet-900 dark:from-violet-950/20"
    >
      {/* La barrita: dureza medida (0–1) de la alternativa. */}
      <div
        className="mt-2 h-1.5 w-9 shrink-0 overflow-hidden rounded-full bg-muted"
        title={colgada.hardness != null ? `Dureza ${colgada.hardness.toFixed(2)}` : "Sin dureza medida"}
      >
        {colgada.hardness != null && (
          <div
            className="h-full rounded-full bg-violet-500/70"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, colgada.hardness)) * 100)}%` }}
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="break-words font-mono text-xs leading-snug">{colgada.text}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          <span className="rounded bg-violet-100 px-1 py-px text-xs font-bold leading-none text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
            {sourceTag}
          </span>
          {fit && (
            <span className="rounded bg-amber-100 px-1 py-px text-xs font-bold leading-none text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              {volumeLabel ? `${volumeLabel} → ` : ""}esto es N{fit.level_n}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 pt-0.5">
        {fit ? (
          <button
            type="button"
            onClick={() => onMove(colgada.id, fit.block_id, fit.level_n)}
            disabled={disabled}
            className="rounded-md border border-violet-300 px-1.5 py-0.5 text-xs font-semibold text-violet-700 transition-colors hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 dark:border-violet-800 dark:text-violet-300 dark:hover:bg-violet-950/40"
            title={`Su volumen cuadra con la celda N${fit.level_n} de la familia: llevarla allí`}
          >
            Llevar a N{fit.level_n}
          </button>
        ) : (
          <button
            type="button"
            onClick={onPromote}
            disabled={disabled}
            className="rounded-md border border-violet-300 px-1.5 py-0.5 text-xs font-semibold text-violet-700 transition-colors hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 dark:border-violet-800 dark:text-violet-300 dark:hover:bg-violet-950/40"
            title="Meterla en la escalera (pide el peldaño destino; si está ocupado, intercambio)"
          >
            ↑ Promocionar
          </button>
        )}
        <button
          type="button"
          onClick={onDiscard}
          disabled={disabled}
          className="rounded-md border px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          title="Borrar esta alternativa (la escalera no se toca)"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}
