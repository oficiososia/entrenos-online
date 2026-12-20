"use client";

import * as React from "react";
import { Transicion } from "@/components/ui/transicion";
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

/** Máximo de chips visibles antes de agrupar el resto en "+N" (encargo:
 * "máximo 2-3 chips visibles... no un árbol de navidad"). */
const MAX_VISIBLE_SIGNAL_CHIPS = 3;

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
  const visible = signals.slice(0, MAX_VISIBLE_SIGNAL_CHIPS);
  const overflow = signals.slice(MAX_VISIBLE_SIGNAL_CHIPS);

  return (
    <div className="flex flex-wrap items-center gap-1 pointer-coarse:gap-2">
      {visible.map((signal) => {
        const Icon = SIGNAL_ICON[signal.kind];
        const href = signalHref(signal.kind, athleteId);
        return (
          <Tooltip key={signal.kind}>
            <TooltipTrigger
              render={
                <Badge
                  render={href ? <Link href={href} /> : <button type="button" />}
                  className={`gap-1 pointer-coarse:min-h-11 pointer-coarse:px-3 ${SIGNAL_BADGE_CLASS[signal.kind]}`}
                >
                  <Icon className="size-3" aria-hidden="true" />
                  {signal.label}
                </Badge>
              }
            />
            <TooltipContent side="top">{signal.detail}</TooltipContent>
          </Tooltip>
        );
      })}
      {overflow.length > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Badge
                render={<button type="button" />}
                variant="outline"
                className="text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:px-3"
              >
                +{overflow.length}
              </Badge>
            }
          />
          <TooltipContent side="top">
            {overflow.map((s) => s.label).join(" · ")}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

function SortIcon({ col, sort }: { col: SortKey; sort: SortState }) {
  if (sort.key !== col)
    return <ArrowUpDown className="ml-1 inline size-3 opacity-40" />;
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
      className={`cursor-pointer select-none whitespace-nowrap ${className ?? ""}`}
      onClick={() => onSort(col)}
    >
      {children}
      <SortIcon col={col} sort={sort} />
    </TableHead>
  );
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
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <Th col="name" sort={sort} onSort={toggleSort}>
                Atleta
              </Th>
              <Th col="riskScore" sort={sort} onSort={toggleSort}>
                Avisos
              </Th>
              <Th col="complianceWeek" sort={sort} onSort={toggleSort} className="text-center">
                Cumplido
              </Th>
              <Th col="tsbNow" sort={sort} onSort={toggleSort} className="text-center">
                TSB
              </Th>
              <Th col="ctlNow" sort={sort} onSort={toggleSort} className="text-center">
                CTL
              </Th>
              <Th col="daysSinceSync" sort={sort} onSort={toggleSort} className="text-center">
                Actividad
              </Th>
              <Th col="missedThisWeek" sort={sort} onSort={toggleSort} className="text-center">
                Sin hacer
              </Th>
              <Th
                col="unreadMessages"
                sort={sort}
                onSort={toggleSort}
                className="text-center"
              >
                Sin leer
              </Th>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((row) => (
              <TableRow key={row.id}>
                {/* Athlete name */}
                <TableCell>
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
                    <span className="flex min-w-0 flex-col">
                      {/* El nombre VIAJA a la cabecera de su ficha (mismo nombre en `athletes/[id]/layout.tsx`). */}
                      <Transicion name={`atleta-${row.id}`} share="viaje" default="none">
                        <span className="self-start font-medium text-foreground">
                          {row.name}
                        </span>
                      </Transicion>
                      {/* «Próximo A» bajo el nombre y no en su columna: la tabla
                          no cabía en el iPad vertical (QA ENT-05). */}
                      {row.nextAEvent ? (
                        <span
                          className="flex max-w-[220px] items-baseline gap-1 text-xs text-muted-foreground"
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
                <TableCell className="text-center">
                  {complianceBadge(row.complianceWeek)}
                </TableCell>

                {/* TSB */}
                <TableCell className="text-center">
                  {tsbBadge(row.tsbNow)}
                </TableCell>

                {/* CTL */}
                <TableCell className="text-center font-mono">
                  {row.ctlNow !== null ? Math.round(row.ctlNow) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>

                {/* Last sync */}
                <TableCell className="text-center">
                  {syncBadge(row.daysSinceSync)}
                </TableCell>

                {/* Missed */}
                <TableCell className="text-center">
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
                  className="text-center"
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
