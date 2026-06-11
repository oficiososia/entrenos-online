import * as React from "react";
import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";

import { requireUser } from "@/lib/auth";
import {
  parseLibraryNav,
  getLibraryBlocks,
  getWarmupOrCooldownTemplates,
  getUserSessions,
} from "@/lib/library/queries";
import { LibrarySidebar } from "@/components/library/library-sidebar";
import { LibraryNewCta } from "@/components/library/library-new-cta";
import { LibraryMyBlocksGrid } from "@/components/library/library-my-blocks-grid";
import { LibraryTemplatesGrid } from "@/components/library/library-templates-grid";
import { LibrarySessionsGrid } from "@/components/library/library-sessions-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface LibraryPageProps {
  searchParams: Promise<RawSearchParams>;
}

export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  const user = await requireUser();
  const raw = await searchParams;

  const nav = parseLibraryNav(raw);
  
  // Extract search query q
  const qVal = raw.q;
  const q = typeof qVal === "string" ? qVal.trim() : Array.isArray(qVal) && typeof qVal[0] === "string" ? qVal[0].trim() : "";

  // Get cookieList for caching strategy
  const cookieStore = await cookies();
  const cookieList = cookieStore.getAll();

  return (
    <div className="mx-auto w-full max-w-screen-2xl px-6 py-6">
      <div className="flex flex-col md:flex-row gap-8 items-start">
        {/* Left Sticky Sidebar */}
        <aside className="w-full md:w-64 shrink-0 md:sticky md:top-[calc(var(--header-height)+1.5rem)] self-start">
          <LibrarySidebar activeType={nav.type} activeDisc={nav.disc} />
        </aside>

        {/* Right Scrollable Content Panel */}
        <main className="flex-1 w-full min-w-0">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-6 mb-6">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
                Biblioteca
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Explora y gestiona tus recursos de entrenamiento.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <LibraryNewCta />
            </div>
          </div>

          {/* Search bar row */}
          <div className="flex items-center flex-wrap gap-3 mb-6">
            <form method="GET" action="/library" className="flex items-center gap-2 w-full sm:w-auto">
              <input type="hidden" name="type" value={nav.type} />
              <input type="hidden" name="disc" value={nav.disc} />
              <Input
                type="search"
                name="q"
                placeholder="Buscar por nombre o descripción..."
                defaultValue={q}
                className="w-full sm:w-80"
              />
              <Button type="submit" variant="secondary" size="sm">
                Buscar
              </Button>
            </form>
            {q && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground"
                render={
                  <Link href={`/library?type=${nav.type}&disc=${nav.disc}`} replace />
                }
              >
                Limpiar filtros
              </Button>
            )}
          </div>

          {/* Grid display with Suspense */}
          <Suspense
            key={`${nav.type}-${nav.disc}-${q}`}
            fallback={<LibraryGridSkeleton />}
          >
            <LibraryContentPanel nav={nav} q={q} userId={user.id} cookieList={cookieList} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function LibraryGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="border rounded-lg p-4 space-y-3 bg-card/50">
          <div className="flex justify-between items-start gap-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-12 shrink-0" />
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <div className="flex justify-between pt-2 border-t mt-auto">
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="h-4 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface LibraryContentPanelProps {
  nav: ReturnType<typeof parseLibraryNav>;
  q: string;
  userId: string;
  cookieList: Array<{ name: string; value: string }>;
}

async function LibraryContentPanel({
  nav,
  q,
  userId,
  cookieList,
}: LibraryContentPanelProps) {
  const hasActiveFilters = q.length > 0;
  const clearHref = `/library?type=${nav.type}&disc=${nav.disc}`;

  if (nav.type === "block") {
    // getLibraryBlocks only takes userId and disc, caches internally
    const blocks = await getLibraryBlocks(userId, nav.disc, cookieList);
    
    // Client-side text search filtering of the returned blocks
    const filteredBlocks = q
      ? blocks.filter((b) =>
          (b.notes ?? "").toLowerCase().includes(q.toLowerCase()) ||
          (b.workouts ?? []).some((w) => (w.description ?? "").toLowerCase().includes(q.toLowerCase()))
        )
      : blocks;

    return (
      <LibraryMyBlocksGrid
        blocks={filteredBlocks}
        hasActiveFilters={hasActiveFilters}
        clearHref={clearHref}
      />
    );
  }

  if (nav.type === "warmup" || nav.type === "cooldown") {
    const result = await getWarmupOrCooldownTemplates(
      {
        segmentKind: nav.type,
        disciplines: [nav.disc],
        q,
      },
      userId,
      cookieList
    );

    return (
      <LibraryTemplatesGrid
        kind={nav.type}
        byDiscipline={result.byDiscipline}
        total={result.total}
        hasActiveFilters={hasActiveFilters}
        clearHref={clearHref}
      />
    );
  }

  if (nav.type === "session") {
    const result = await getUserSessions(
      {
        disciplines: [nav.disc],
        q,
      },
      userId,
      cookieList
    );

    return (
      <LibrarySessionsGrid
        byDiscipline={result.byDiscipline}
        total={result.total}
        hasActiveFilters={hasActiveFilters}
        clearHref={clearHref}
      />
    );
  }

  return null;
}
