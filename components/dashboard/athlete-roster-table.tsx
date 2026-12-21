"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  MoreHorizontal,
  BarChart2,
  Calendar,
  TrendingDown,
  TrendingUp,
  Gauge,
  CalendarClock,
  WifiOff,
  AlertTriangle,
  HeartPulse,
} from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import type { RiskSignal, RiskSignalKind } from "@/lib/periodization/risk-signals";
import { classifyTsb } from "@/lib/periodization/coach-metrics";
import { NO_SYNC_DAYS, type RiskCondition } from "./risk-ribbon";
// `unreadLabel` ya existía para que "la tabla del roster y la tarjeta del
// calendario digan LO MISMO" (su docstring), pero la tabla nunca lo importó y
// llevaba dos copias inline — una de ellas sin la rama singular, que hacía
// que el lector de pantalla dijera "1 mensajes sin leer de Ana".
import { unreadLabel } from "@/components/messages/unread-dot";

/* ------------------------------------------------------------------ types */

type RowSortKey = keyof Pick<
  AthleteRosterRow,
  | "name"
  | "riskScore"
  | "complianceWeek"
  | "tsbNow"
  | "ctlNow"
  | "daysSinceSync"
  | "missedThisWeek"
>;

/**
 * "unreadMessages" NO es un campo de `AthleteRosterRow`: llega como mapa
 * aparte (`unreadByAthlete`) para que la feature de mensajería sea puramente
 * aditiva sobre `fetchCoachRoster`. Por eso la clave de orden se amplía aquí
 * y el valor se resuelve con `sortValue` en vez de indexar la fila a ciegas.
 */
type SortKey = RowSortKey | "unreadMessages";

type SortDir = "asc" | "desc";

interface SortState {
  key: SortKey;
  dir: SortDir;
}

interface AthleteRosterTableProps {
  rows: AthleteRosterRow[];
  filterCondition?: RiskCondition | null;
  /** Mensajes del atleta sin leer, por id (F0 de
   *  docs/specs/comunicacion-coach-atleta/spec.md). Vacío = migración sin
   *  aplicar o sin mensajes: la columna muestra 0 y nada más cambia. */
  unreadByAthlete?: Record<string, number>;
  /** Texto del estado vacío (sin filtro). Por defecto «Sin atletas activos». */
  emptyLabel?: string;
}

const EMPTY_UNREAD: Record<string, number> = {};

/* --------------------------------------------------------------- helpers */

function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function complianceBadge(v: number | null) {
  if (v === null) return <span className="text-muted-foreground font-mono">—</span>;
  const tone =
    v >= 75
      ? "text-emerald-700 dark:text-emerald-400"
      : v >= 50
        ? "text-amber-700 dark:text-amber-400"
        : "text-destructive";
  return <span className={`font-mono font-medium tabular-nums ${tone}`}>{v}%</span>;
}

function tsbBadge(v: number | null) {
  if (v === null) return <span className="text-muted-foreground font-mono">—</span>;
  const rounded = Math.round(v);
  if (v > 5)
    return (
      <span className="font-mono text-emerald-600 dark:text-emerald-400">
        {rounded > 0 ? "+" : ""}
        {rounded}
      </span>
    );
  if (v >= -10)
    return (
      <span className="font-mono text-amber-600 dark:text-amber-400">
        {rounded}
      </span>
    );
  return (
    <span className="font-mono text-destructive">
      {rounded}
    </span>
  );
}

function syncBadge(days: number | null) {
  if (days === null) return <span className="text-muted-foreground">—</span>;
  const tone =
    days <= 2
      ? "text-emerald-700 dark:text-emerald-400"
      : days <= 7
        ? "text-amber-700 dark:text-amber-400"
        : "text-destructive";
  const text = days === 0 ? "hoy" : days === 1 ? "ayer" : `${days}d`;
  return <span className={`font-mono font-medium tabular-nums ${tone}`}>{text}</span>;
}

/**
 * Chips de "señales de riesgo" (review-2-backlog.md #2, "escaneo del
 * lunes"). Todas usan tono ámbar/neutro salvo TSB muy bajo (mismo rojo suave
 * — `bg-destructive/10` — que ya usan `tsbBadge` y el pill de fatiga del
 * `RiskRibbon` para el mismo número); el ACWR en particular NUNCA se pinta en
 * rojo/alarmista (brief `docs/metodologias/monitorizacion-carga-dia-a-dia.md`
 * §3.4: guardarraíl blando, patrón correlacional, no bloqueo).
 */
const SIGNAL_ICON: Record<RiskSignalKind, React.ComponentType<{ className?: string }>> = {
  lectura_fallida: AlertTriangle,
  tsb_very_negative: TrendingDown,
  ramp_high: TrendingUp,
  acwr_out_of_range: Gauge,
  carga_sube_con_lesion: TrendingUp,
  dice_recuperado: HeartPulse,
  thresholds_stale: CalendarClock,
  no_sync: WifiOff,
};

const SIGNAL_BADGE_CLASS: Record<RiskSignalKind, string> = {
  lectura_fallida: "bg-muted text-muted-foreground",
  tsb_very_negative: "bg-destructive/10 text-destructive dark:bg-destructive/20",
  ramp_high: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  acwr_out_of_range: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  carga_sube_con_lesion: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  dice_recuperado: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  thresholds_stale: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  no_sync: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
};

/** Máximo de chips visibles antes de agrupar el resto en "+N". Eran 3 y
 * apilados: la fila medía 160 px. Ahora 2 en UNA línea; el resto, en el «+N»
 * (al pasar el ratón o al tocarlo). */
const MAX_VISIBLE_SIGNAL_CHIPS = 2;

/** Un chip de señal: icono, texto corto y su tooltip con el detalle. */
function SignalChip({ signal, athleteId }: { signal: RiskSignal; athleteId: string }) {
  const Icon = SIGNAL_ICON[signal.kind];
  const href = signalHref(signal.kind, athleteId);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            render={href ? <Link href={href} /> : <button type="button" />}
            className={`gap-1 max-xl:px-1.5 max-xl:text-[11px] pointer-coarse:min-h-8 pointer-coarse:px-2 ${SIGNAL_BADGE_CLASS[signal.kind]}`}
          >
            <Icon className="size-3" aria-hidden="true" />
            {signal.label}
          </Badge>
        }
      />
      <TooltipContent side="top">{signal.detail}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Resuelve el href de navegación de un chip de señal de riesgo.
 *
 * - thresholds_stale → pestaña Zonas del perfil del atleta (donde viven los
 *   umbrales de CSS / FTP / ritmo).
 * - tsb_very_negative / ramp_high / acwr_out_of_range → pestaña PMC de la
 *   ficha del atleta (gráficas PMC/CTL/TSB).
 * - no_sync → no hay destino claro dentro del perfil del atleta (depende de
 *   si usa Strava, intervals.icu…); se deja decorativo por ahora.
 *   TODO: navegar a /athletes/[id]?tab=overview (ajustes de conexión) cuando
 *   exista un panel de integraciones en el perfil del atleta.
 */
function signalHref(kind: RiskSignalKind, athleteId: string): string | null {
  switch (kind) {
    case "thresholds_stale":
      return `/athletes/${athleteId}?tab=zones`;
    case "dice_recuperado":
      // La ficha: su banner de lesión tiene «Confirmar alta» y «Aún no».
      return `/athletes/${athleteId}`;
    case "lectura_fallida":
    case "tsb_very_negative":
    case "ramp_high":
    case "acwr_out_of_range":
      return `/athletes/${athleteId}/pmc`;
    case "no_sync":
      // TODO: navegar a /athletes/[id]?tab=overview (ajustes de conexión)
      // cuando exista un panel de integraciones en el perfil del atleta.
      return null;
    default:
      return null;
  }
}

/**
 * Chips de señales para UNA fila. `signals` ya viene ordenado por prioridad
 * (`computeAthleteRiskSignals`, más urgente primero). Cada chip lleva un
 * tooltip con el número exacto y la fuente (real/planeado) — nunca solo el
 * icono. Cuando hay un destino claro, el chip navega al hacer clic; si no,
 * sigue siendo un botón decorativo. Devuelve `null` si no hay señales (el
 * caller decide qué mostrar en ese caso: "—" en la tabla desktop, nada en la
 * card mobile).
 */
function SignalChips({
  signals,
  athleteId,
}: {
  signals: RiskSignal[];
  athleteId: string;
}) {
  if (signals.length === 0) return null;
  // Dos chips desde xl; por debajo (iPad horizontal con el lateral abierto)
  // uno solo, para que la tabla quepa entera. Se pintan los dos «+N» y cada
  // ancho enseña el suyo.
  const visible = signals.slice(0, MAX_VISIBLE_SIGNAL_CHIPS);

  return (
    <div className="flex flex-nowrap items-center gap-1 pointer-coarse:gap-1.5">
      {visible.map((signal, i) => (
        <span key={signal.kind} className={i > 0 ? "contents max-xl:hidden" : "contents"}>
          <SignalChip signal={signal} athleteId={athleteId} />
        </span>
      ))}
      <MasAvisos resto={signals.slice(1)} athleteId={athleteId} className="xl:hidden" />
      <MasAvisos resto={signals.slice(MAX_VISIBLE_SIGNAL_CHIPS)} athleteId={athleteId} className="max-xl:hidden" />
    </div>
  );
}

/**
 * El «+N»: el resto de avisos en un popover, que se abre al pasar el ratón
 * (`openOnHover`) y al tocar. Dentro van los mismos chips, con su detalle.
 */
function MasAvisos({
  resto,
  athleteId,
  className,
}: {
  resto: RiskSignal[];
  athleteId: string;
  className?: string;
}) {
  if (resto.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={120}
        render={
          <Badge
            render={<button type="button" />}
            variant="outline"
            aria-label={`${resto.length} avisos más: ${resto.map((s) => s.label).join(", ")}`}
            className={cn("text-muted-foreground max-xl:px-1.5 pointer-coarse:min-h-8 pointer-coarse:px-2", className)}
          />
        }
      >
        +{resto.length}
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-auto max-w-80 gap-2 p-3">
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {resto.map((signal) => (
            <li key={signal.kind} className="flex flex-col items-start gap-1">
              <SignalChip signal={signal} athleteId={athleteId} />
              <span className="text-[13px] leading-snug text-muted-foreground">{signal.detail}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function SortIcon({ col, sort }: { col: SortKey; sort: SortState }) {
  // La flecha gris de «se puede ordenar» ocupa 16 px por columna: por debajo
  // de 2xl (iPad, portátil con lateral) solo se ve la de la columna activa.
  if (sort.key !== col)
    return <ArrowUpDown className="ml-1 inline size-3 opacity-40 max-2xl:hidden" />;
  return sort.dir === "asc" ? (
    <ArrowUp className="ml-1 inline size-3" />
  ) : (
    <ArrowDown className="ml-1 inline size-3" />
  );
}

/**
 * Sortable column header. Defined at module scope (not inside
 * AthleteRosterTable's render) so its function identity is stable across
 * re-renders — otherwise React remounts every <Th> on each sort click
 * (losing keyboard focus and preventing the sort icon from animating).
 * `sort`/`onSort` are threaded in as props instead of closed over.
 */
function Th({
  col,
  sort,
  onSort,
  children,
  className,
}: {
  col: SortKey;
  sort: SortState;
  onSort: (col: SortKey) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <TableHead
      className={cn("cursor-pointer select-none whitespace-nowrap", CABECERA_FIJA, className)}
      onClick={() => onSort(col)}
    >
      {children}
      <SortIcon col={col} sort={sort} />
    </TableHead>
  );
}

/**
 * La tabla desplaza POR DENTRO (alto hasta el final de la ventana) y su
 * cabecera se queda arriba: `sticky` con el fondo opaco de la tarjeta y su
 * filete dibujado con sombra (el borde del `tr` se iría con el scroll). La
 * columna del atleta también es `sticky` por si hay scroll horizontal.
 */
/** Columnas de cifras: estrechas por debajo de xl para que la tabla quepa
 *  entera en el iPad horizontal con el lateral abierto (unos 690 px) y en un
 *  portátil de 1366 (unos 1030). */
const COLUMNA_NUMERICA = "text-center tabular-nums max-2xl:px-1.5";
/** «Sin hacer», «Sin leer»: por debajo de 2xl, en dos líneas. */
const CABECERA_EN_DOS_LINEAS = "max-2xl:whitespace-normal max-2xl:leading-tight";
const CABECERA_FIJA = "sticky top-0 z-20 bg-card shadow-[inset_0_-1px_0_var(--border)]";
const COLUMNA_FIJA =
  "sticky left-0 z-10 bg-card shadow-[inset_-1px_0_0_var(--border)] group-hover/fila:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]";

/** Lo que queda debajo de la tabla hasta el borde de la ventana: la nota de
 *  procedencia del PMC y el relleno de la tarjeta y de la página. */
const RESERVA_BAJO_LA_TABLA = 76;
/** Por debajo de esto la tabla no encoge: mejor que desplace la página. */
const ALTO_MINIMO_DE_LA_TABLA = 300;

/** Alto máximo para que la caja termine en el borde inferior de la ventana. */
function useAltoHastaElFinal(ref: React.RefObject<HTMLElement | null>): number | undefined {
  const [alto, setAlto] = React.useState<number | undefined>(undefined);
  React.useLayoutEffect(() => {
    const medir = () => {
      const el = ref.current;
      if (!el || el.offsetParent === null) return; // oculta (móvil): nada que medir
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      const siguiente = Math.max(
        ALTO_MINIMO_DE_LA_TABLA,
        Math.round(window.innerHeight - arriba - RESERVA_BAJO_LA_TABLA),
      );
      setAlto((prev) => (prev === siguiente ? prev : siguiente));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [ref]);
  return alto;
}

/** Valor por el que se ordena una fila: los campos vienen de la fila; los
 *  no-leídos, del mapa lateral (ausente = 0, nunca `null`). */
function sortValue(
  row: AthleteRosterRow,
  key: SortKey,
  unreadByAthlete: Record<string, number>,
): string | number | null {
  if (key === "unreadMessages") return unreadByAthlete[row.id] ?? 0;
  return row[key];
}

function sortRows(
  rows: AthleteRosterRow[],
  sort: SortState,
  unreadByAthlete: Record<string, number>,
): AthleteRosterRow[] {
  return [...rows].sort((a, b) => {
    const av = sortValue(a, sort.key, unreadByAthlete);
    const bv = sortValue(b, sort.key, unreadByAthlete);
    // nulls last
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp =
      typeof av === "string" && typeof bv === "string"
        ? av.localeCompare(bv)
        : (av as number) - (bv as number);
    return sort.dir === "asc" ? cmp : -cmp;
  });
}

function applyFilter(
  rows: AthleteRosterRow[],
  condition: RiskCondition | null | undefined,
  unreadByAthlete: Record<string, number>,
): AthleteRosterRow[] {
  if (!condition) return rows;
  // MISMA regla que el pill que dispara este filtro (`risk-ribbon.tsx`) y que
  // el chip de la propia fila: `classifyTsb`. Antes eran `-25` y `7` sueltos
  // aquí, y el filtro escondía justo a los atletas que el chip marcaba en rojo.
  if (condition === "fatigue")
    return rows.filter((r) => r.tsbNow !== null && classifyTsb(r.tsbNow) === "fatiga");
  if (condition === "no-sync")
    return rows.filter((r) => r.daysSinceSync !== null && r.daysSinceSync > NO_SYNC_DAYS);
  if (condition === "missed") return rows.filter((r) => r.missedThisWeek > 0);
  if (condition === "unread-messages")
    return rows.filter((r) => (unreadByAthlete[r.id] ?? 0) > 0);
  return rows;
}

/** «Mensajes sin leer» — ámbar, como el punto de la tarjeta del calendario y
 *  como el pill del ribbon: el mismo estado se dice del mismo color en las
 *  tres superficies. */
function unreadBadge(count: number) {
  if (count <= 0) return <span className="font-mono text-muted-foreground">0</span>;
  return (
    <span className="font-mono font-medium tabular-nums text-amber-700 dark:text-amber-400">
      {count}
    </span>
  );
}

/* --------------------------------------------------------------- component */

export function AthleteRosterTable({
  rows,
  filterCondition,
  unreadByAthlete = EMPTY_UNREAD,
  emptyLabel,
}: AthleteRosterTableProps) {
  // Orden por defecto: más señales/más graves primero (review-2-backlog.md
  // #2 — "que se vea en 5 segundos quién necesita atención"), no alfabético.
  // El coach puede reordenar clicando cualquier columna, como siempre.
  const [sort, setSort] = React.useState<SortState>({
    key: "riskScore",
    dir: "desc",
  });

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );
  }

  const cajaDeLaTabla = React.useRef<HTMLDivElement>(null);
  const altoMaximo = useAltoHastaElFinal(cajaDeLaTabla);

  const filtered = applyFilter(rows, filterCondition, unreadByAthlete);
  const sorted = sortRows(filtered, sort, unreadByAthlete);

  if (sorted.length === 0) {
    return (
      <p className="py-8 text-sm text-muted-foreground">
        {filterCondition
          ? "Ningún atleta cumple ese filtro."
          : (emptyLabel ?? "Sin atletas activos")}
      </p>
    );
  }

  return (
    <TooltipProvider>
      {/* Desktop table */}
      <div ref={cajaDeLaTabla} className="hidden md:block">
        <Table
          primeraColumnaFija
          claseContenedor="overflow-y-auto overscroll-contain"
          estiloContenedor={altoMaximo ? { maxHeight: altoMaximo } : undefined}
        >
          <TableHeader className="[&_tr]:border-b-0">
            <TableRow>
              <Th col="name" sort={sort} onSort={toggleSort} className="left-0 z-30">
                Atleta
              </Th>
              <Th col="riskScore" sort={sort} onSort={toggleSort}>
                Avisos
              </Th>
              <Th col="complianceWeek" sort={sort} onSort={toggleSort} className={COLUMNA_NUMERICA}>
                Cumplido
              </Th>
              <Th col="tsbNow" sort={sort} onSort={toggleSort} className={COLUMNA_NUMERICA}>
                TSB
              </Th>
              <Th col="ctlNow" sort={sort} onSort={toggleSort} className={COLUMNA_NUMERICA}>
                CTL
              </Th>
              <Th col="daysSinceSync" sort={sort} onSort={toggleSort} className={COLUMNA_NUMERICA}>
                Actividad
              </Th>
              <Th col="missedThisWeek" sort={sort} onSort={toggleSort} className={cn(COLUMNA_NUMERICA, CABECERA_EN_DOS_LINEAS)}>
                Sin hacer
              </Th>
              <Th
                col="unreadMessages"
                sort={sort}
                onSort={toggleSort}
                className={cn(COLUMNA_NUMERICA, CABECERA_EN_DOS_LINEAS)}
              >
                Sin leer
              </Th>
              <TableHead className={`w-10 ${CABECERA_FIJA}`} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((row) => (
              <TableRow key={row.id} className="group/fila">
                {/* Athlete name */}
                <TableCell className={COLUMNA_FIJA}>
                  <Link
                    href={`/athletes/${row.id}`}
                    className="flex min-h-10 items-center gap-2 pr-2 pointer-coarse:min-h-11 hover:underline"
                  >
                    <Avatar size="sm">
                      {row.avatar_url ? (
                        <AvatarImage src={row.avatar_url} alt={row.name} />
                      ) : null}
                      <AvatarFallback>{initials(row.name)}</AvatarFallback>
                    </Avatar>
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span
                        className="max-w-[116px] truncate font-medium text-foreground xl:max-w-[220px]"
                        title={row.name}
                      >
                        {row.name}
                      </span>
                      {/* «Próximo A» bajo el nombre y no en su columna: la tabla
                          no cabía en el iPad vertical (QA ENT-05). */}
                      {row.nextAEvent ? (
                        <span
                          className="flex max-w-[116px] items-baseline gap-1 text-xs text-muted-foreground xl:max-w-[220px]"
                          title={row.nextAEvent.name}
                        >
                          <span className="truncate">A: {row.nextAEvent.name}</span>
                          <span className="shrink-0 tabular-nums">
                            · {row.nextAEvent.weeksUntil} sem
                          </span>
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </TableCell>

                {/* Señales de riesgo */}
                <TableCell>
                  {row.riskSignals.length > 0 ? (
                    <SignalChips signals={row.riskSignals} athleteId={row.id} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>

                {/* Compliance */}
                <TableCell className={COLUMNA_NUMERICA}>
                  {complianceBadge(row.complianceWeek)}
                </TableCell>

                {/* TSB */}
                <TableCell className={COLUMNA_NUMERICA}>
                  {tsbBadge(row.tsbNow)}
                </TableCell>

                {/* CTL */}
                <TableCell className={cn(COLUMNA_NUMERICA, "font-mono")}>
                  {row.ctlNow !== null ? Math.round(row.ctlNow) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>

                {/* Last sync */}
                <TableCell className={COLUMNA_NUMERICA}>
                  {syncBadge(row.daysSinceSync)}
                </TableCell>

                {/* Missed */}
                <TableCell className={COLUMNA_NUMERICA}>
                  {row.missedThisWeek > 0 ? (
                    <span className="font-mono font-semibold text-destructive">
                      {row.missedThisWeek}
                    </span>
                  ) : (
                    <span className="font-mono text-muted-foreground">0</span>
                  )}
                </TableCell>

                {/* Mensajes sin leer */}
                <TableCell
                  className={COLUMNA_NUMERICA}
                  aria-label={
                    (unreadByAthlete[row.id] ?? 0) > 0
                      ? `${unreadLabel(unreadByAthlete[row.id] ?? 0)} de ${row.name}`
                      : undefined
                  }
                >
                  {unreadBadge(unreadByAthlete[row.id] ?? 0)}
                </TableCell>

                {/* Actions */}
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Acciones para ${row.name}`}
                        >
                          <MoreHorizontal className="size-4" />
                        </Button>
                      }
                    />
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem render={<Link href={`/athletes/${row.id}/pmc`} />}>
                        <BarChart2 className="size-4" />
                        PMC
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/temporada/atleta/${row.id}`} />}>
                        <Calendar className="size-4" />
                        Temporada
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <div className="flex flex-col md:hidden">
        {sorted.map((row) => (
          <div
            key={row.id}
            className="flex flex-col gap-3 border-b border-border py-4 first:pt-0"
          >
            <div className="flex flex-col gap-3">
              {/* Header row */}
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/athletes/${row.id}`}
                  className="flex items-center gap-2 pointer-coarse:min-h-11 hover:underline"
                >
                  <Avatar size="sm">
                    {row.avatar_url ? (
                      <AvatarImage src={row.avatar_url} alt={row.name} />
                    ) : null}
                    <AvatarFallback>{initials(row.name)}</AvatarFallback>
                  </Avatar>
                  <span className="font-medium text-foreground">{row.name}</span>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Acciones para ${row.name}`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem render={<Link href={`/athletes/${row.id}/pmc`} />}>
                      <BarChart2 className="size-4" />
                      PMC
                    </DropdownMenuItem>
                    <DropdownMenuItem render={<Link href={`/temporada/atleta/${row.id}`} />}>
                      <Calendar className="size-4" />
                      Temporada
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Señales de riesgo */}
              {row.riskSignals.length > 0 && (
                <SignalChips signals={row.riskSignals} athleteId={row.id} />
              )}

              {/* Metrics grid */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">Cumplido</span>
                  {complianceBadge(row.complianceWeek)}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">TSB</span>
                  {tsbBadge(row.tsbNow)}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">Última actividad</span>
                  {syncBadge(row.daysSinceSync)}
                </div>
              </div>

              {/* Next A event */}
              {row.nextAEvent && (
                <div className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    Próximo A:
                  </span>{" "}
                  <span className="truncate">{row.nextAEvent.name}</span>{" "}
                  <span className="opacity-70">
                    ({row.nextAEvent.weeksUntil}sem)
                  </span>
                </div>
              )}

              {row.missedThisWeek > 0 && (
                <div className="text-xs text-destructive">
                  {row.missedThisWeek} sesión
                  {row.missedThisWeek > 1 ? "es" : ""} sin hacer esta semana
                </div>
              )}

              {/* En móvil el estado solo aparece cuando EXISTE (igual que las
                  perdidas): una fila "0 sin leer" en cada card sería ruido. */}
              {(unreadByAthlete[row.id] ?? 0) > 0 && (
                <div className="text-xs text-amber-700 dark:text-amber-400">
                  {unreadLabel(unreadByAthlete[row.id] ?? 0)}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </TooltipProvider>
  );
}
