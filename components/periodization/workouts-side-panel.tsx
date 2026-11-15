"use client";

import * as React from "react";
import { useDraggable } from "@dnd-kit/core";
import { Bike, Footprints, Loader2, Search, TrendingUp, Waves } from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { Button } from "@/components/ui/button";
import { LevelBadge } from "@/components/domain/level-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SuggestedWorkout } from "@/lib/periodization/queries";
import { urlDelCatalogo } from "@/lib/periodization/url-del-catalogo";
import {
  WorkoutFilters,
  type WorkoutTag,
} from "@/components/library/workout-filters";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";

interface WorkoutsSidePanelProps {
  athleteLevels: Record<string, number>;
  selectedDiscipline: DisciplineCode | "all";
  onSelectDiscipline: (code: DisciplineCode | "all") => void;
}

const DISCIPLINE_TABS: Array<{
  code: DisciplineCode | "all";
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

/** Igual que el quick-add: no se relanza la búsqueda en cada tecla. */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Side panel that lazy-loads workouts from /api/library/workouts after the
 * page has rendered, so the server render is never blocked by the catalog
 * fetch. Discipline tabs, tags and the search box all trigger a new fetch —
 * el filtro vive en la consulta, no sobre lo ya traído.
 */
export function WorkoutsSidePanel({
  athleteLevels,
  selectedDiscipline,
  onSelectDiscipline,
}: WorkoutsSidePanelProps) {
  const [workouts, setWorkouts] = React.useState<SuggestedWorkout[]>([]);
  // Qué consulta respondió ya y con qué error: «cargando» y «error» se derivan
  // de comparar con la consulta actual (no se copian a estados desde el efecto).
  const [respuesta, setRespuesta] = React.useState<{ clave: string; error: string | null } | null>(null);
  const [q, setQ] = React.useState("");
  const [debouncedQ, setDebouncedQ] = React.useState("");
  const [selectedTagCodes, setSelectedTagCodes] = React.useState<string[]>([]);
  const [availableTags, setAvailableTags] = React.useState<WorkoutTag[]>([]);

  // Fetch available tags once on mount
  React.useEffect(() => {
    fetch("/api/library/tags")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { tags: WorkoutTag[] } | null) => {
        if (data?.tags) setAvailableTags(data.tags);
      })
      .catch(() => {
        // Non-fatal: filters won't show but workouts still load
      });
  }, []);

  // Debounce del buscador: cada tecla ya no filtra en memoria, sino que pide.
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q]);

  // Fetch whenever discipline, tag selection or search text changes
  // `q` VIAJA al servidor (el filtro va en la consulta, no sobre una rebanada).
  const url = urlDelCatalogo({
    disciplina: selectedDiscipline,
    niveles: athleteLevels,
    etiquetas: selectedTagCodes,
    q: debouncedQ,
    limite: 60,
  });
  const loading = respuesta?.clave !== url;
  const error = respuesta?.clave === url ? respuesta.error : null;

  React.useEffect(() => {
    let cancelled = false;

    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ workouts: SuggestedWorkout[] }>;
      })
      .then((data) => {
        if (!cancelled) {
          setWorkouts(data.workouts);
          setRespuesta({ clave: url, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error("[WorkoutsSidePanel] fetch error", err);
          setRespuesta({ clave: url, error: "No se han podido cargar los entrenos." });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  // Lo que llega ya viene acotado por la consulta; volver a filtrarlo aquí solo
  // podría quitar filas que el servidor SÍ considera coincidencias.
  // De la zona más suave a la más dura y, dentro, por nivel: la lista abría
  // en «Z7 N1» (QA ENT-15).
  const filtered = React.useMemo(
    () =>
      [...workouts].sort(
        (a, b) =>
          a.zone_code.localeCompare(b.zone_code, "es", { numeric: true }) ||
          a.level_n - b.level_n ||
          a.variation_index - b.variation_index,
      ),
    [workouts],
  );

  return (
    <aside className="flex h-full w-full flex-col gap-2 border-l border-border bg-card p-3 lg:max-w-xs">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold text-foreground">
          Entrenos disponibles
        </h2>
      </div>
      <div className="flex flex-wrap gap-1">
        {DISCIPLINE_TABS.map((t) => (
          <Button
            key={t.code}
            type="button"
            variant={selectedDiscipline === t.code ? "default" : "outline"}
            size="sm"
            onClick={() => onSelectDiscipline(t.code)}
            className="h-7 px-2 text-xs pointer-coarse:h-11"
          >
            {t.icon}
            {t.label}
            {t.code !== "all" && athleteLevels[t.code] != null ? (
              <span className="ml-1 font-mono tabular-nums text-xs opacity-70">
                N{athleteLevels[t.code]}
              </span>
            ) : null}
          </Button>
        ))}
      </div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar…"
          className="h-8 pl-7 text-xs pointer-coarse:h-11"
        />
      </div>
      {availableTags.length > 0 ? (
        <WorkoutFilters
          availableTags={availableTags}
          selectedTags={selectedTagCodes}
          onChange={setSelectedTagCodes}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2
              className="size-4 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        ) : error ? (
          <p className="px-1 py-4 text-center text-xs text-destructive">
            {error}
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-1 py-4 text-center text-xs text-muted-foreground">
            No hay entrenos que coincidan.
          </p>
        ) : (
          filtered.map((w) => (
            <DraggableWorkoutItem key={w.id} workout={w} />
          ))
        )}
      </div>
    </aside>
  );
}

/**
 * Visual preview of a workout item (no DnD wiring).
 *
 * Used both as the source list item (wrapped by `DraggableWorkoutItem`) and
 * as the floating ghost rendered inside `<DragOverlay>` at the document body.
 * Keeping the markup identical avoids layout shift between the source row
 * and the overlay clone.
 */
export function WorkoutItemPreview({
  workout,
  isOverlay = false,
  isDragging = false,
}: {
  workout: SuggestedWorkout;
  isOverlay?: boolean;
  isDragging?: boolean;
}) {
  const target = workout.target_volume_meters
    ? formatVolume(workout.target_volume_meters)
    : formatDuration(workout.target_duration_seconds);

  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-md border border-border bg-background p-2 text-xs shadow-sm",
        !isOverlay && "cursor-grab hover:bg-muted/40 active:cursor-grabbing",
        isOverlay && "cursor-grabbing shadow-lg ring-2 ring-accent",
        isDragging && !isOverlay && "opacity-30",
      )}
      aria-roledescription={isOverlay ? undefined : "Arrastrable. Suelta sobre un día."}
    >
      <div className="flex flex-wrap items-center gap-1">
        {isDisciplineCode(workout.disc_code) ? (
          <DisciplineBadge
            code={workout.disc_code}
            size="sm"
            showLabel={false}
          />
        ) : null}
        {isZoneCode(workout.zone_code) ? (
          <ZoneBadge code={workout.zone_code} size="sm" />
        ) : null}
        <LevelBadge n={workout.level_n} size="sm" />
        <span className="ml-auto font-mono tabular-nums text-xs text-muted-foreground">
          {target}
        </span>
      </div>
      <p className="line-clamp-2 font-mono text-xs leading-tight text-foreground">
        {workout.description}
      </p>
      <div className="flex items-center gap-1.5">
        <p className="text-xs text-muted-foreground">{workout.obj_name}</p>
        {workout.has_auto_progression ? (
          <span
            title="Auto-progresión activa: el volumen aumenta semana a semana"
            className="ml-auto inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1 py-0.5 text-xs font-medium leading-none text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
          >
            <TrendingUp aria-hidden="true" className="size-2" />
            Auto
          </span>
        ) : null}
      </div>
    </div>
  );
}

function DraggableWorkoutItem({ workout }: { workout: SuggestedWorkout }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `wk:${workout.id}`,
    data: { workoutId: workout.id, workout },
  });

  // No `transform` style here: the floating ghost is rendered by
  // <DragOverlay> at body root (see semana-editable). Applying
  // a transform on the source would (a) get clipped by the side panel's
  // overflow-y-auto scroll container and (b) create a stacking context
  // that sits under the sticky header/sidebar.
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      data-dragging={isDragging || undefined}
      // Presión larga para arrastrar con el dedo: sin esto iOS seleccionaría el
      // texto o abriría el menú de copiar en vez de empezar el arrastre.
      className="pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
    >
      <WorkoutItemPreview workout={workout} isDragging={isDragging} />
    </div>
  );
}
