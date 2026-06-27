import { Suspense } from "react";
import { cookies } from "next/headers";

import { requireUser } from "@/lib/auth";
import {
  parseLibraryNav,
  getWarmupOrCooldownTemplates,
  getUserSessions,
  getCatalogSheet,
} from "@/lib/library/queries";
import { LibraryTemplatesGrid } from "@/components/library/library-templates-grid";
import { LibrarySessionsGrid } from "@/components/library/library-sessions-grid";
import { CatalogSheet } from "@/components/library/catalog-sheet";
import { DictatePieceDialog } from "@/components/library/dictate-piece-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Mic } from "lucide-react";
import type { SidebarDisc } from "@/lib/library/types";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface LibraryPageProps {
  searchParams: Promise<RawSearchParams>;
}

export default async function LibraryPage({ searchParams }: LibraryPageProps) {
  const user = await requireUser();
  const raw = await searchParams;

  const nav = parseLibraryNav(raw);

  const qVal = raw.q;
  const q =
    typeof qVal === "string"
      ? qVal.trim()
      : Array.isArray(qVal) && typeof qVal[0] === "string"
        ? qVal[0].trim()
        : "";

  const cookieStore = await cookies();
  const cookieList = cookieStore.getAll();

  const isSheet = nav.type === "block";

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
      {/* Header — título */}
      <div className="mb-4 flex items-start justify-between gap-4 border-b pb-4 shrink-0">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            {isSheet ? "Hoja del catálogo" : "Biblioteca"}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isSheet
              ? "Catálogo completo por zona × objetivo × nivel. Rellena cualquier celda."
              : "Explora y gestiona tus recursos de entrenamiento."}
          </p>
        </div>
        {isSheet && nav.disc === "natacion" ? (
          <DictatePieceDialog
            trigger={
              <Button type="button" variant="outline" size="sm" className="shrink-0">
                <Mic aria-hidden />
                Dictar pieza
              </Button>
            }
          />
        ) : null}
      </div>

      {/* Catalog sheet — vista de bloques (mantiene sus propias pestañas de disciplina) */}
      {isSheet && (
        <Suspense key={`sheet-${nav.disc}`} fallback={<SheetSkeleton />}>
          <SheetPanel
            userId={user.id}
            cookieList={cookieList}
            activeDisc={nav.disc}
          />
        </Suspense>
      )}

      {/* Calentamientos / cooldowns / sesiones — vistas de lista */}
      {!isSheet && (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end shrink-0">
            <form
              method="GET"
              action="/library"
              className="flex w-full items-center gap-2 sm:w-auto"
            >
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
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            <Suspense
              key={`${nav.type}-${nav.disc}-${q}`}
              fallback={<LibraryGridSkeleton />}
            >
              <LibraryContentPanel
                nav={nav}
                q={q}
                userId={user.id}
                cookieList={cookieList}
              />
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Panels                                                                      */
/* -------------------------------------------------------------------------- */

interface SheetPanelProps {
  userId: string;
  cookieList: Array<{ name: string; value: string }>;
  activeDisc: SidebarDisc;
}

async function SheetPanel({ userId, cookieList, activeDisc }: SheetPanelProps) {
  const rows = await getCatalogSheet(userId, activeDisc, cookieList);
  return <CatalogSheet rows={rows} activeDisc={activeDisc} />;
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

  if (nav.type === "warmup" || nav.type === "cooldown") {
    const result = await getWarmupOrCooldownTemplates(
      { segmentKind: nav.type, disciplines: [nav.disc], q },
      userId,
      cookieList,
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
      { disciplines: [nav.disc], q },
      userId,
      cookieList,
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

/* -------------------------------------------------------------------------- */
/* Skeletons                                                                   */
/* -------------------------------------------------------------------------- */

function LibraryGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="space-y-3 rounded-lg border bg-card/50 p-4">
          <div className="flex items-start justify-between gap-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-12 shrink-0" />
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      ))}
    </div>
  );
}

function SheetSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex gap-4 border-b pb-2">
        {["natacion", "ciclismo", "carrera"].map((d) => (
          <Skeleton key={d} className="h-5 w-20" />
        ))}
      </div>
      <div className="overflow-hidden rounded-md border">
        <div className="space-y-2 p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-6 w-full" />
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
