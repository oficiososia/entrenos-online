"use client";

import * as React from "react";
import { Bike, Footprints, Loader2, Plus, Search, Waves } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import type { SuggestedWorkout } from "@/lib/periodization/queries";
import { assignWorkout } from "@/app/(app)/periodization/actions";
import { useTimeline } from "./timeline-context";

/**
 * quick-add-popover.tsx — Fase 2 de "autoría directa del entrenador"
 * (docs/specs/autoria-directa-entrenador/diagnostico.md, fricción #5): añadir
 * un entreno SIEMPRE abría el <AddAssignmentSheet> completo (Sheet lateral +
 * fetch async), un mínimo de 2 clics + 1 fetch pesado para el caso más común
 * ("pon este workout de siempre en este hueco"). Este popover compacto vive
 * anclado al "+" de la celda del día (day-cell.tsx) y resuelve ese caso en
 * UN click sobre un resultado.
 *
 * Reusa, sin inventar nada nuevo:
 *  - la MISMA fuente de datos que WorkoutsSidePanel/AddAssignmentSheet para
 *    la búsqueda: GET /api/library/workouts (app/api/library/workouts/route.ts),
 *    ahora aprovechando su parámetro `q` (ya soportado por la ruta, pero
 *    ningún caller lo usaba todavía — ambos otros consumidores filtran en
 *    cliente tras traer todo el catálogo de la disciplina).
 *  - la MISMA server action de asignar: `assignWorkout`
 *    (app/(app)/periodization/actions.ts), la que ya usan tanto
 *    <AddAssignmentSheet> como el drop del panel lateral
 *    (periodization-timeline.tsx:handleDragEnd).
 *  - el MISMO `openAddSheet` de <TimelineProvider> para el enlace "Más
 *    opciones…", que abre el <AddAssignmentSheet> clásico sin duplicar su
 *    lógica (modo "Sesión completa", "Libre", etc. quedan solo ahí).
 *
 * La sección "Recientes" SÍ es una fuente nueva pero deliberadamente
 * acotada: GET /api/library/recent-workouts, que envuelve
 * lib/periodization/queries.ts:fetchRecentAssignedWorkouts (nunca trae el
 * catálogo entero, solo <= 6 ids ya resueltos).
 */

interface QuickAddPopoverProps {
  microcycleId: string;
  date: string; // YYYY-MM-DD
  periodizationId: string;
  /**
   * Niveles del atleta por disciplina — misma forma que consumen
   * AddAssignmentSheet/WorkoutsSidePanel para acotar la búsqueda de catálogo
   * al nivel real del atleta.
   */
  athleteLevels: Record<string, number>;
}

type DiscFilter = DisciplineCode | "all";

const DISCIPLINE_CHIPS: Array<{
  code: DiscFilter;
  label: string;
  icon: React.ReactNode;
}> = [
  { code: "all", label: "Todas", icon: null },
  {
    code: "natacion",
    label: "Nat",
    icon: <Waves className="size-3" aria-hidden="true" />,
  },
  {
    code: "ciclismo",
    label: "Cic",
    icon: <Bike className="size-3" aria-hidden="true" />,
  },
  {
    code: "carrera",
    label: "Car",
    icon: <Footprints className="size-3" aria-hidden="true" />,
  },
];

const RESULTS_LIMIT = 20;
const RECENT_LIMIT = 6;
const SEARCH_DEBOUNCE_MS = 300;

function isDisciplineCode(s: string): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}

function isZoneCode(s: string): s is ZoneCode {
  return ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"].includes(s);
}

/** Mismo origen que WorkoutsSidePanel/AddAssignmentSheet — añade `q` (ya soportado por la ruta, sin usar hasta ahora). */
function buildSearchUrl(
  discipline: DiscFilter,
  athleteLevels: Record<string, number>,
  q: string,
): string {
  const params = new URLSearchParams({ limit: String(RESULTS_LIMIT) });
  if (discipline !== "all") {
    params.set("discipline", discipline);
    const lvl = athleteLevels[discipline];
    if (typeof lvl === "number") params.set("level", String(lvl));
  } else {
    params.set("discipline", "all");
  }
  if (q.trim()) params.set("q", q.trim());
  return `/api/library/workouts?${params.toString()}`;
}

function buildRecentUrl(periodizationId: string): string {
  const params = new URLSearchParams({
    periodizationId,
    limit: String(RECENT_LIMIT),
  });
  return `/api/library/recent-workouts?${params.toString()}`;
}

export function QuickAddPopover({
  microcycleId,
  date,
  periodizationId,
  athleteLevels,
}: QuickAddPopoverProps) {
  const router = useRouter();
  const { openAddSheet } = useTimeline();

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [debouncedQuery, setDebouncedQuery] = React.useState("");
  const [selectedDisc, setSelectedDisc] = React.useState<DiscFilter>("all");
  const [pendingId, setPendingId] = React.useState<number | null>(null);

  const [recent, setRecent] = React.useState<SuggestedWorkout[]>([]);
  const [recentLoading, setRecentLoading] = React.useState(false);

  const [results, setResults] = React.useState<SuggestedWorkout[]>([]);
  const [resultsLoading, setResultsLoading] = React.useState(false);
  const [resultsError, setResultsError] = React.useState(false);

  // Reset transient state on close (durante el render, sin useEffect en cascada)
  // para que la próxima apertura arranque limpia — mismo patrón que
  // AddAssignmentSheet.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setDebouncedQuery("");
      setSelectedDisc("all");
      setResults([]);
      setResultsError(false);
    }
  }

  // Debounce: solo relanza la búsqueda ~300ms después de que el coach deja de teclear.
  React.useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, query]);

  // "Recientes" — mismo listado para toda la periodización, se recarga cada
  // vez que el popover abre (barato: fetchRecentAssignedWorkouts está acotado
  // a <= RECENT_LIMIT ids ya resueltos, no al catálogo entero).
  //
  // El fetch vive en una IIFE async en vez de una cadena `.then()` a nivel de
  // efecto: `setRecentLoading(true)` síncrono como PRIMERA sentencia del
  // cuerpo del efecto dispara react-hooks/set-state-in-effect (mismo patrón
  // ya presente, sin resolver, en add-assignment-sheet.tsx y
  // workouts-side-panel.tsx). Aquí sí se resuelve — mismo timing exacto
  // (sigue ejecutando síncronamente hasta el primer `await`), solo cambia en
  // qué función anidada vive la llamada.
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void (async () => {
      setRecentLoading(true);
      try {
        const res = await fetch(buildRecentUrl(periodizationId));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { workouts: SuggestedWorkout[] };
        if (!cancelled) setRecent(data.workouts);
      } catch (err: unknown) {
        if (!cancelled) {
          console.error("[QuickAddPopover] recent fetch error", err);
          setRecent([]);
        }
      } finally {
        if (!cancelled) setRecentLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, periodizationId]);

  // Catálogo — reusa /api/library/workouts (misma ruta que el panel lateral
  // y el sheet clásico), ahora con `q` para acotar en servidor. Misma IIFE
  // async que el efecto de arriba, y por el mismo motivo.
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void (async () => {
      setResultsLoading(true);
      setResultsError(false);
      try {
        const res = await fetch(
          buildSearchUrl(selectedDisc, athleteLevels, debouncedQuery),
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { workouts: SuggestedWorkout[] };
        if (!cancelled) setResults(data.workouts);
      } catch (err: unknown) {
        if (!cancelled) {
          console.error("[QuickAddPopover] search fetch error", err);
          setResults([]);
          setResultsError(true);
        }
      } finally {
        if (!cancelled) setResultsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, selectedDisc, athleteLevels, debouncedQuery]);

  const filteredRecent = React.useMemo(
    () =>
      selectedDisc === "all"
        ? recent
        : recent.filter((w) => w.disc_code === selectedDisc),
    [recent, selectedDisc],
  );

  const hasQuery = query.trim().length > 0;
  // Sin búsqueda y con recientes disponibles: SOLO recientes (compacto). El
  // catálogo completo aparece en cuanto el coach teclea, o si aún no hay
  // historial de asignaciones en este plan. `!recentLoading` en el segundo
  // caso evita un flash "Catálogo" → "Recientes" (el catálogo NO se pinta
  // mientras "recientes" todavía puede resolver con resultados).
  const showRecentSection = !hasQuery && filteredRecent.length > 0;
  const showCatalogSection =
    hasQuery || (!recentLoading && filteredRecent.length === 0);

  async function handlePick(workout: SuggestedWorkout) {
    if (pendingId !== null) return;
    setPendingId(workout.id);
    try {
      const res = await assignWorkout({
        microcycle_id: microcycleId,
        scheduled_date: date,
        workout_id: workout.id,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Entrenamiento asignado.");
      router.refresh();
      setOpen(false);
    } finally {
      setPendingId(null);
    }
  }

  function handleMoreOptions() {
    setOpen(false);
    openAddSheet(microcycleId, date);
  }

  function renderRow(w: SuggestedWorkout) {
    const target = w.target_volume_meters
      ? formatVolume(w.target_volume_meters)
      : formatDuration(w.target_duration_seconds);
    return (
      <button
        key={w.id}
        type="button"
        onClick={() => handlePick(w)}
        disabled={pendingId !== null}
        className={cn(
          "flex w-full flex-col gap-1 rounded-md border border-border bg-background p-2 text-left text-[11px] shadow-sm transition-colors hover:border-accent hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          pendingId === w.id && "opacity-60",
        )}
      >
        <div className="flex flex-wrap items-center gap-1">
          {isDisciplineCode(w.disc_code) ? (
            <DisciplineBadge code={w.disc_code} size="sm" showLabel={false} />
          ) : null}
          {isZoneCode(w.zone_code) ? (
            <ZoneBadge code={w.zone_code} size="sm" />
          ) : null}
          <LevelBadge n={w.level_n} size="sm" />
          <span className="ml-auto font-mono tabular-nums text-[10px] text-muted-foreground">
            {target}
          </span>
          {pendingId === w.id ? (
            <Loader2
              className="size-3 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          ) : null}
        </div>
        <p className="line-clamp-2 font-mono text-[10px] leading-tight text-foreground">
          {w.description}
        </p>
        <p className="text-[10px] text-muted-foreground">{w.obj_name}</p>
      </button>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Añadir entrenamiento al ${date}`}
            className={cn(
              "mt-auto flex items-center justify-center gap-1 rounded border border-dashed border-border bg-transparent py-0.5 text-[10px] text-muted-foreground opacity-100 transition-colors hover:border-accent hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:pointer-fine:opacity-0 md:pointer-fine:group-hover/day:opacity-100",
            )}
          >
            <Plus className="size-3" aria-hidden="true" />
            <span className="sr-only md:not-sr-only">Añadir</span>
          </button>
        }
      />
      <PopoverContent
        align="start"
        className="flex max-h-[70vh] w-80 flex-col gap-2 overflow-hidden p-2.5"
      >
        {/* Disciplinas */}
        <div className="flex flex-wrap gap-1">
          {DISCIPLINE_CHIPS.map((c) => (
            <Button
              key={c.code}
              type="button"
              variant={selectedDisc === c.code ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedDisc(c.code)}
              className="h-6 px-2 text-[10px]"
            >
              {c.icon}
              {c.label}
            </Button>
          ))}
        </div>

        {/* Buscador */}
        <div className="relative">
          <label htmlFor={`quick-add-search-${microcycleId}-${date}`} className="sr-only">
            Buscar por descripción u objetivo
          </label>
          <Search
            className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={`quick-add-search-${microcycleId}-${date}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar…"
            className="h-8 pl-7 text-xs"
            autoFocus
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {showRecentSection ? (
            <div className="flex flex-col gap-1">
              <p className="px-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Recientes
              </p>
              <div className="flex flex-col gap-1">
                {filteredRecent.map(renderRow)}
              </div>
            </div>
          ) : null}

          {showCatalogSection ? (
            <div className="flex flex-col gap-1">
              <p className="px-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Catálogo
              </p>
              {resultsLoading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2
                    className="size-4 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              ) : resultsError ? (
                <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
                  No se pudo cargar el catálogo.
                </p>
              ) : results.length === 0 ? (
                <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
                  No hay entrenamientos que coincidan.
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {results.map(renderRow)}
                </div>
              )}
            </div>
          ) : null}

          {!showRecentSection && !showCatalogSection && recentLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2
                className="size-4 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            </div>
          ) : null}
        </div>

        <div className="border-t border-border pt-1.5">
          <button
            type="button"
            onClick={handleMoreOptions}
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Más opciones…
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
