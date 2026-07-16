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
  PlusCircle,
  UserCircle2,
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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import type { RiskCondition } from "./risk-ribbon";

/* ------------------------------------------------------------------ types */

type SortKey = keyof Pick<
  AthleteRosterRow,
  "name" | "complianceWeek" | "tsbNow" | "ctlNow" | "daysSinceSync" | "missedThisWeek"
>;

type SortDir = "asc" | "desc";

interface SortState {
  key: SortKey;
  dir: SortDir;
}

interface AthleteRosterTableProps {
  rows: AthleteRosterRow[];
  filterCondition?: RiskCondition | null;
}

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
  if (v === null)
    return (
      <Badge variant="outline" className="text-muted-foreground">
        —
      </Badge>
    );
  if (v >= 75)
    return (
      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
        {v}%
      </Badge>
    );
  if (v >= 50)
    return (
      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">
        {v}%
      </Badge>
    );
  return (
    <Badge variant="destructive">
      {v}%
    </Badge>
  );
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
  if (days === null)
    return (
      <Badge variant="outline" className="text-muted-foreground">
        —
      </Badge>
    );
  if (days <= 2)
    return (
      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
        {days === 0 ? "hoy" : days === 1 ? "ayer" : `${days}d`}
      </Badge>
    );
  if (days <= 7)
    return (
      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">
        {days}d
      </Badge>
    );
  return <Badge variant="destructive">{days}d</Badge>;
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

function sortRows(rows: AthleteRosterRow[], sort: SortState): AthleteRosterRow[] {
  return [...rows].sort((a, b) => {
    const av = a[sort.key];
    const bv = b[sort.key];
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
): AthleteRosterRow[] {
  if (!condition) return rows;
  if (condition === "fatigue") return rows.filter((r) => r.tsbNow !== null && r.tsbNow < -25);
  if (condition === "no-sync") return rows.filter((r) => r.daysSinceSync !== null && r.daysSinceSync > 7);
  if (condition === "missed") return rows.filter((r) => r.missedThisWeek > 0);
  return rows;
}

/* --------------------------------------------------------------- component */

export function AthleteRosterTable({
  rows,
  filterCondition,
}: AthleteRosterTableProps) {
  const [sort, setSort] = React.useState<SortState>({
    key: "name",
    dir: "asc",
  });

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );
  }

  const filtered = applyFilter(rows, filterCondition);
  const sorted = sortRows(filtered, sort);

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
        <UserCircle2 className="size-10 opacity-40" />
        <p className="text-sm">
          {filterCondition ? "Sin atletas en esta categoría" : "Sin atletas activos"}
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Desktop table */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <Th col="name" sort={sort} onSort={toggleSort}>
                Atleta
              </Th>
              <Th col="complianceWeek" sort={sort} onSort={toggleSort} className="text-center">
                Compliance sem.
              </Th>
              <Th col="tsbNow" sort={sort} onSort={toggleSort} className="text-center">
                TSB
              </Th>
              <Th col="ctlNow" sort={sort} onSort={toggleSort} className="text-center">
                CTL
              </Th>
              <Th col="daysSinceSync" sort={sort} onSort={toggleSort} className="text-center">
                Último sync
              </Th>
              <TableHead>Próximo A</TableHead>
              <Th col="missedThisWeek" sort={sort} onSort={toggleSort} className="text-center">
                Perdidas
              </Th>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((row) => (
              <TableRow
                key={row.id}
                className="transition-colors hover:bg-muted/40"
              >
                {/* Athlete name */}
                <TableCell>
                  <Link
                    href={`/athletes/${row.id}`}
                    className="flex items-center gap-2 hover:underline"
                  >
                    <Avatar size="sm">
                      {row.avatar_url ? (
                        <AvatarImage src={row.avatar_url} alt={row.name} />
                      ) : null}
                      <AvatarFallback>{initials(row.name)}</AvatarFallback>
                    </Avatar>
                    <span className="font-medium text-foreground">
                      {row.name}
                    </span>
                  </Link>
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

                {/* Next A event */}
                <TableCell>
                  {row.nextAEvent ? (
                    <span
                      className="inline-flex max-w-[140px] items-center gap-1 truncate rounded-full bg-accent/50 px-2 py-0.5 text-xs"
                      title={row.nextAEvent.name}
                    >
                      <span className="truncate">{row.nextAEvent.name}</span>
                      <span className="shrink-0 opacity-70">
                        {row.nextAEvent.weeksUntil}sem
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-xs">—</span>
                  )}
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
                      <DropdownMenuItem render={<Link href={`/athletes/${row.id}/analysis`} />}>
                        <BarChart2 className="size-4" />
                        Ver análisis
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/periodization?athlete=${row.id}`} />}>
                        <Calendar className="size-4" />
                        Ver periodización
                      </DropdownMenuItem>
                      <DropdownMenuItem render={<Link href={`/periodization?athlete=${row.id}&addToday=1`} />}>
                        <PlusCircle className="size-4" />
                        Añadir entreno hoy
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
      <div className="flex flex-col gap-3 md:hidden">
        {sorted.map((row) => (
          <Card
            key={row.id}
            size="sm"
            className="transition-colors hover:border-primary/40"
          >
            <CardContent className="flex flex-col gap-3">
              {/* Header row */}
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/athletes/${row.id}`}
                  className="flex items-center gap-2 hover:underline"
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
                    <DropdownMenuItem render={<Link href={`/athletes/${row.id}/analysis`} />}>
                      <BarChart2 className="size-4" />
                      Ver análisis
                    </DropdownMenuItem>
                    <DropdownMenuItem render={<Link href={`/periodization?athlete=${row.id}`} />}>
                      <Calendar className="size-4" />
                      Ver periodización
                    </DropdownMenuItem>
                    <DropdownMenuItem render={<Link href={`/periodization?athlete=${row.id}&addToday=1`} />}>
                      <PlusCircle className="size-4" />
                      Añadir entreno hoy
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Metrics grid */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">Compliance</span>
                  {complianceBadge(row.complianceWeek)}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">TSB</span>
                  {tsbBadge(row.tsbNow)}
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">Sync</span>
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
                  {row.missedThisWeek > 1 ? "es" : ""} perdida
                  {row.missedThisWeek > 1 ? "s" : ""} esta semana
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
