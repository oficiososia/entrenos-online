import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { Layers, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import {
  fetchLibraryCatalog,
  fetchTotalWorkoutsCount,
  getGroupedWorkouts,
  getUserSessions,
  getWarmupOrCooldownTemplates,
  parseContentType,
  parseGroupBy,
  parseLibrarySearchParams,
  type ContentType,
  type GroupBy,
} from "@/lib/library/queries";
import { createClient } from "@/lib/supabase/server";
import type { WorkoutTag } from "@/components/library/workout-filters";
import { getSystemTemplates } from "@/lib/sessions/template-queries";

import { LibraryContentTypeToggle } from "@/components/library/library-content-type-toggle";
import { LibraryFilters } from "@/components/library/library-filters";
import { LibraryGroupedGrid } from "@/components/library/library-grouped-grid";
import { LibrarySessionsGrid } from "@/components/library/library-sessions-grid";
import { LibraryTemplatesGrid } from "@/components/library/library-templates-grid";
import { LibraryGroupedGridSkeleton } from "@/components/library/library-table-skeleton";
import { GroupByToggle } from "@/components/library/group-by-toggle";
import {
  NewWorkoutDialog,
  type NewWorkoutTemplate,
} from "@/components/library/new-workout-dialog";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface LibraryPageProps {
  searchParams: Promise<RawSearchParams>;
}

function buildClearHref(content: ContentType, group: GroupBy): string {
  const params = new URLSearchParams();
  if (content !== "main") params.set("content", content);
  if (content === "main" && group !== "zone") params.set("group", group);
  const q = params.toString();
  return q ? `/library?${q}` : "/library";
}

export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  await requireUser();
  const raw = await searchParams;

  const filters = parseLibrarySearchParams(raw);
  const group = parseGroupBy(raw);
  const content = parseContentType(raw);

  const supabase = await createClient();
  const [catalog, totalGlobal, systemTemplates, tagsResult] = await Promise.all([
    fetchLibraryCatalog(),
    fetchTotalWorkoutsCount(),
    getSystemTemplates(),
    supabase
      .from("workout_tags")
      .select("id, code, label, dimension")
      .order("dimension", { ascending: true })
      .order("label", { ascending: true }),
  ]);

  const availableTags: WorkoutTag[] = (tagsResult.data ?? []) as WorkoutTag[];

  // Para el dialog (sólo necesita el subset minimal).
  const dialogTemplates: NewWorkoutTemplate[] = systemTemplates.map((t) => ({
    session_id: t.session_id,
    name: t.name,
    segment_kind: t.segment_kind,
    disc_code: t.disc_code,
    total_duration_estimate_s: t.total_duration_estimate_s,
    custom_description: t.custom_description,
    duration_seconds: t.duration_seconds,
  }));

  const hasActiveFilters =
    filters.disc.length > 0 ||
    filters.zone.length > 0 ||
    filters.obj.length > 0 ||
    filters.lvl.length > 0 ||
    filters.q.length > 0 ||
    filters.tags.length > 0;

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
            group={group}
            content={content}
            totalGlobal={totalGlobal}
          />
        </Suspense>
      </div>

      {/* Content type toggle (sticky) */}
      <LibraryContentTypeToggle active={content} />

      {/* Sticky filters */}
      <LibraryFilters
        content={content}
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
          tags: filters.tags,
        }}
        availableTags={availableTags}
      />

      {/* Body */}
      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-6 py-4">
        <div className="flex items-center justify-between gap-2">
          {content === "main" ? <GroupByToggle active={group} /> : <span />}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/sessions/new" />}
            >
              <Layers aria-hidden="true" />
              Crear sesión
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/library/new" />}
            >
              <Plus aria-hidden="true" />
              Nueva pieza
            </Button>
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
              templates={dialogTemplates}
            />
          </div>
        </div>

        <Suspense
          key={JSON.stringify({ ...filters, group, content })}
          fallback={<LibraryGroupedGridSkeleton groups={3} cardsPerGroup={4} />}
        >
          <LibraryBody
            content={content}
            filters={filters}
            group={group}
            hasActiveFilters={hasActiveFilters}
            clearHref={buildClearHref(content, group)}
          />
        </Suspense>
      </div>
    </div>
  );
}

async function LibraryHeaderCount({
  filters,
  group,
  content,
  totalGlobal,
}: {
  filters: ReturnType<typeof parseLibrarySearchParams>;
  group: GroupBy;
  content: ContentType;
  totalGlobal: number;
}) {
  if (content === "warmup" || content === "cooldown") {
    const result = await getWarmupOrCooldownTemplates({
      segmentKind: content,
      disciplines: filters.disc,
      q: filters.q,
    });
    const label = content === "warmup" ? "calentamientos" : "vueltas a la calma";
    return (
      <p className="text-sm text-muted-foreground">
        <span className="font-mono tabular-nums text-foreground">
          {result.total.toLocaleString("es-ES")}
        </span>{" "}
        {label}
      </p>
    );
  }
  if (content === "sessions") {
    const result = await getUserSessions({
      disciplines: filters.disc,
      q: filters.q,
    });
    return (
      <p className="text-sm text-muted-foreground">
        <span className="font-mono tabular-nums text-foreground">
          {result.total.toLocaleString("es-ES")}
        </span>{" "}
        sesiones
      </p>
    );
  }
  const result = await getGroupedWorkouts({
    group,
    disciplines: filters.disc,
    zones: filters.zone,
    objectives: filters.obj,
    levels: filters.lvl,
    q: filters.q,
    tags: filters.tags,
    perGroupLimit: 1,
  });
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

async function LibraryBody({
  content,
  filters,
  group,
  hasActiveFilters,
  clearHref,
}: {
  content: ContentType;
  filters: ReturnType<typeof parseLibrarySearchParams>;
  group: GroupBy;
  hasActiveFilters: boolean;
  clearHref: string;
}) {
  if (content === "warmup" || content === "cooldown") {
    const result = await getWarmupOrCooldownTemplates({
      segmentKind: content,
      disciplines: filters.disc,
      q: filters.q,
    });
    return (
      <LibraryTemplatesGrid
        kind={content}
        byDiscipline={result.byDiscipline}
        total={result.total}
        hasActiveFilters={hasActiveFilters}
        clearHref={clearHref}
      />
    );
  }
  if (content === "sessions") {
    const result = await getUserSessions({
      disciplines: filters.disc,
      q: filters.q,
    });
    return (
      <LibrarySessionsGrid
        byDiscipline={result.byDiscipline}
        total={result.total}
        hasActiveFilters={hasActiveFilters}
        clearHref={clearHref}
      />
    );
  }
  const result = await getGroupedWorkouts({
    group,
    disciplines: filters.disc,
    zones: filters.zone,
    objectives: filters.obj,
    levels: filters.lvl,
    q: filters.q,
    tags: filters.tags,
  });
  return (
    <LibraryGroupedGrid
      group={result.group}
      byDiscipline={result.byDiscipline}
      total={result.total}
      hasActiveFilters={hasActiveFilters}
      clearHref={clearHref}
    />
  );
}
