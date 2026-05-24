import * as React from "react";
import { Suspense } from "react";

import { requireUser } from "@/lib/auth";
import {
  fetchCellAggregates,
  fetchLibraryCatalog,
  fetchTotalWorkoutsCount,
  parseLibrarySearchParams,
  queryLibrary,
  type CellAggregate,
} from "@/lib/library/queries";

import { LibraryFilters } from "@/components/library/library-filters";
import { LibraryTable } from "@/components/library/library-table";
import { LibraryTableSkeleton } from "@/components/library/library-table-skeleton";
import { LibraryCellsView } from "@/components/library/library-cells-view";
import { LibraryViewTabs } from "@/components/library/library-view-tabs";
import { NewWorkoutDialog } from "@/components/library/new-workout-dialog";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface LibraryPageProps {
  searchParams: Promise<RawSearchParams>;
}

function buildClearHref(view: "list" | "cells", cellLvl: number): string {
  const params = new URLSearchParams();
  if (view === "cells") params.set("view", "cells");
  if (cellLvl && cellLvl !== 5) params.set("cellLvl", String(cellLvl));
  const q = params.toString();
  return q ? `/library?${q}` : "/library";
}

export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  await requireUser();
  const raw = await searchParams;

  const filters = parseLibrarySearchParams(raw);
  const viewParam = Array.isArray(raw.view) ? raw.view[0] : raw.view;
  const view: "list" | "cells" = viewParam === "cells" ? "cells" : "list";
  const cellLvlRaw = Array.isArray(raw.cellLvl) ? raw.cellLvl[0] : raw.cellLvl;
  const parsedCellLvl = Number.parseInt(cellLvlRaw ?? "", 10);
  const cellLvl =
    Number.isFinite(parsedCellLvl) && parsedCellLvl >= 1 && parsedCellLvl <= 10
      ? parsedCellLvl
      : 5;

  // Catalog + totals can be fetched up-front (small).
  const [catalog, totalGlobal] = await Promise.all([
    fetchLibraryCatalog(),
    fetchTotalWorkoutsCount(),
  ]);

  const hasActiveFilters =
    filters.disc.length > 0 ||
    filters.zone.length > 0 ||
    filters.obj.length > 0 ||
    filters.lvl.length > 0 ||
    filters.q.length > 0;

  return (
    <div className="flex flex-col">
      {/* Heading */}
      <div className="mx-auto w-full max-w-screen-2xl px-6 py-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Biblioteca
        </h1>
        <Suspense
          fallback={
            <p className="text-sm text-muted-foreground">
              Cargando entrenamientos…
            </p>
          }
        >
          <LibraryHeaderCount
            filters={filters}
            totalGlobal={totalGlobal}
            view={view}
          />
        </Suspense>
      </div>

      {/* Sticky filters */}
      <LibraryFilters
        catalog={{
          disciplines: catalog.disciplines,
          allZoneCodes: catalog.allZoneCodes,
          objectives: catalog.objectives,
          levels: catalog.levels,
        }}
        initial={{
          disc: filters.disc,
          zone: filters.zone,
          obj: filters.obj,
          lvl: filters.lvl,
          q: filters.q,
          view,
          cellLvl,
        }}
      />

      {/* Body */}
      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-6 py-4">
        <div className="flex items-center justify-between gap-2">
          <LibraryViewTabs active={view} />
          <NewWorkoutDialog
            catalog={{
              disciplines: catalog.disciplines.map((d) => ({
                id: d.id,
                code: d.code,
                name: d.name,
              })),
              zonesByDiscipline: catalog.zonesByDiscipline,
              objectives: catalog.objectives.map((o) => ({
                id: o.id,
                code: o.code,
                name: o.name,
              })),
              levels: catalog.levelRows,
            }}
          />
        </div>

        {view === "list" ? (
          <Suspense
            key={JSON.stringify({ ...filters, view })}
            fallback={<LibraryTableSkeleton rows={10} />}
          >
            <LibraryListSection
              filters={filters}
              hasActiveFilters={hasActiveFilters}
              clearHref={buildClearHref(view, cellLvl)}
            />
          </Suspense>
        ) : (
          <Suspense
            key={`cells-${cellLvl}`}
            fallback={<LibraryTableSkeleton rows={8} />}
          >
            <LibraryCellsSection
              catalog={catalog}
              cellLvl={cellLvl}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}

async function LibraryHeaderCount({
  filters,
  totalGlobal,
  view,
}: {
  filters: ReturnType<typeof parseLibrarySearchParams>;
  totalGlobal: number;
  view: "list" | "cells";
}) {
  if (view === "cells") {
    return (
      <p className="text-sm text-muted-foreground">
        Vista de cobertura del catálogo —{" "}
        <span className="font-mono tabular-nums">
          {totalGlobal.toLocaleString("es-ES")}
        </span>{" "}
        entrenamientos totales.
      </p>
    );
  }
  const result = await queryLibrary(filters);
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-mono tabular-nums text-foreground">
        {result.total.toLocaleString("es-ES")}
      </span>{" "}
      de{" "}
      <span className="font-mono tabular-nums">
        {totalGlobal.toLocaleString("es-ES")}
      </span>{" "}
      entrenamientos
    </p>
  );
}

async function LibraryListSection({
  filters,
  hasActiveFilters,
  clearHref,
}: {
  filters: ReturnType<typeof parseLibrarySearchParams>;
  hasActiveFilters: boolean;
  clearHref: string;
}) {
  const result = await queryLibrary(filters);
  return (
    <LibraryTable
      rows={result.rows.map((r) => ({
        id: r.id,
        variation_index: r.variation_index,
        description: r.description,
        block_id: r.block_id,
        target_duration_seconds: r.target_duration_seconds,
        target_volume_meters: r.target_volume_meters,
        notes: r.notes,
        disc_code: r.disc_code,
        zone_code: r.zone_code,
        obj_code: r.obj_code,
        obj_name: r.obj_name,
        level_n: r.level_n,
      }))}
      page={filters.page}
      perPage={filters.perPage}
      total={result.total}
      hasActiveFilters={hasActiveFilters}
      clearHref={clearHref}
    />
  );
}

async function LibraryCellsSection({
  catalog,
  cellLvl,
}: {
  catalog: Awaited<ReturnType<typeof fetchLibraryCatalog>>;
  cellLvl: number;
}) {
  const aggregatesEntries = await Promise.all(
    catalog.disciplines.map(async (d) => {
      const aggregates: CellAggregate[] = await fetchCellAggregates({
        disciplineCode: d.code,
        levelN: cellLvl,
      });
      return [d.code, aggregates] as const;
    }),
  );
  const aggregatesByDiscipline: Record<string, CellAggregate[]> = {};
  for (const [code, aggs] of aggregatesEntries) {
    aggregatesByDiscipline[code] = aggs;
  }
  const zoneCodesByDiscipline: Record<string, string[]> = {};
  for (const [code, zones] of Object.entries(catalog.zonesByDiscipline)) {
    zoneCodesByDiscipline[code] = zones.map((z) => z.code);
  }
  const initialDiscipline =
    catalog.disciplines[0]?.code ?? "natacion";

  return (
    <LibraryCellsView
      aggregatesByDiscipline={aggregatesByDiscipline}
      zoneCodesByDiscipline={zoneCodesByDiscipline}
      objectives={catalog.objectives}
      disciplines={catalog.disciplines.map((d) => ({
        code: d.code,
        name: d.name,
      }))}
      cellLevel={cellLvl}
      initialDiscipline={initialDiscipline}
    />
  );
}
