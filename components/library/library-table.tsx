"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, SearchX } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  WorkoutDetailSheet,
  type WorkoutDetail,
} from "./workout-detail-sheet";

export interface LibraryTableRow {
  id: number;
  variation_index: number;
  description: string;
  block_id: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  disc_code: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
}

interface LibraryTableProps {
  rows: LibraryTableRow[];
  page: number;
  perPage: number;
  total: number;
  hasActiveFilters: boolean;
  clearHref: string;
}

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
const KNOWN_ZONE_CODES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);

function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}
function isZoneCode(value: string): value is ZoneCode {
  return KNOWN_ZONE_CODES.has(value as ZoneCode);
}

export function LibraryTable({
  rows,
  page,
  perPage,
  total,
  hasActiveFilters,
  clearHref,
}: LibraryTableProps) {
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const selected = React.useMemo<WorkoutDetail | null>(() => {
    if (selectedId == null) return null;
    const row = rows.find((r) => r.id === selectedId);
    if (!row) return null;
    return {
      id: row.id,
      variation_index: row.variation_index,
      description: row.description,
      block_id: row.block_id,
      target_duration_seconds: row.target_duration_seconds,
      target_volume_meters: row.target_volume_meters,
      notes: row.notes,
      disc_code: row.disc_code,
      zone_code: row.zone_code,
      obj_code: row.obj_code,
      obj_name: row.obj_name,
      level_n: row.level_n,
    };
  }, [rows, selectedId]);

  const openRow = React.useCallback((id: number) => {
    setSelectedId(id);
    setSheetOpen(true);
  }, []);

  const handleOpenChange = React.useCallback((open: boolean) => {
    setSheetOpen(open);
    if (!open) {
      setSelectedId(null);
    }
  }, []);

  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <SearchX className="size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium text-foreground">
            {hasActiveFilters
              ? "Ningún entrenamiento coincide con los filtros."
              : "No hay entrenamientos en la biblioteca."}
          </p>
          {hasActiveFilters ? (
            <Link
              href={clearHref}
              className="text-xs font-medium text-accent underline-offset-4 hover:underline"
            >
              Limpiar filtros
            </Link>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / perPage));

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[120px]">Disciplina</TableHead>
              <TableHead className="w-[56px]">Zona</TableHead>
              <TableHead className="w-[180px]">Objetivo</TableHead>
              <TableHead className="w-[56px]">Nivel</TableHead>
              <TableHead className="w-[64px]">Var.</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="w-[120px] text-right">Target</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const target =
                formatDuration(row.target_duration_seconds) !== "—"
                  ? formatDuration(row.target_duration_seconds)
                  : formatVolume(row.target_volume_meters);
              return (
                <TableRow
                  key={row.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`Abrir detalle del workout ${row.id}`}
                  onClick={() => openRow(row.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openRow(row.id);
                    }
                  }}
                  className={cn(
                    "cursor-pointer outline-none focus-visible:bg-muted/60",
                    selectedId === row.id && "bg-muted/40",
                  )}
                >
                  <TableCell>
                    {isDisciplineCode(row.disc_code) ? (
                      <DisciplineBadge code={row.disc_code} size="sm" />
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {row.disc_code}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {isZoneCode(row.zone_code) ? (
                      <ZoneBadge code={row.zone_code} size="sm" />
                    ) : (
                      <span className="font-mono text-xs">{row.zone_code}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-foreground">
                    {row.obj_name}
                  </TableCell>
                  <TableCell>
                    <LevelBadge n={row.level_n} size="sm" />
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                    #{row.variation_index}
                  </TableCell>
                  <TableCell className="max-w-0">
                    <p className="line-clamp-2 whitespace-normal font-mono text-[13px] leading-snug text-foreground">
                      {row.description}
                    </p>
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums text-foreground">
                    {target}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Pagination page={page} totalPages={totalPages} total={total} />

      <WorkoutDetailSheet
        workout={selected}
        open={sheetOpen}
        onOpenChange={handleOpenChange}
      />
    </>
  );
}

function Pagination({
  page,
  totalPages,
  total,
}: {
  page: number;
  totalPages: number;
  total: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const hrefFor = (target: number) => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (target <= 1) {
      params.delete("page");
    } else {
      params.set("page", String(target));
    }
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-xs text-muted-foreground">
        Mostrando página{" "}
        <span className="font-mono text-foreground tabular-nums">{page}</span>{" "}
        de{" "}
        <span className="font-mono text-foreground tabular-nums">
          {totalPages}
        </span>{" "}
        ·{" "}
        <span className="font-mono tabular-nums">{total.toLocaleString("es-ES")}</span>{" "}
        resultados
      </span>
      <div className="flex items-center gap-2">
        {page <= 1 ? (
          <Button variant="outline" size="sm" disabled>
            <ChevronLeft aria-hidden="true" />
            Anterior
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            render={<Link href={hrefFor(page - 1)} />}
          >
            <ChevronLeft aria-hidden="true" />
            Anterior
          </Button>
        )}
        {page >= totalPages ? (
          <Button variant="outline" size="sm" disabled>
            Siguiente
            <ChevronRight aria-hidden="true" />
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            render={<Link href={hrefFor(page + 1)} />}
          >
            Siguiente
            <ChevronRight aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
