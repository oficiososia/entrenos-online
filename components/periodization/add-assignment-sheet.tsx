"use client";

import * as React from "react";
import {
  Bike,
  File as FileIcon,
  Footprints,
  Layers,
  Loader2,
  Plus,
  Search,
  Waves,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import { formatLongDate } from "@/lib/periodization/utils";
import type {
  SuggestedWorkout,
  UserSessionSummary,
} from "@/lib/periodization/queries";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import { formatAthleteZoneRange } from "@/lib/athletes/zone-lookup";
import type { DisciplineKind } from "@/lib/zones";
import {
  assignSession,
  assignWorkout,
} from "@/app/(app)/periodization/actions";

interface AddAssignmentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  microcycleId: string;
  date: string; // YYYY-MM-DD
  /**
   * Athlete levels per discipline — used to build the fetch URL so the
   * correct level-filtered workouts are requested from the API.
   */
  athleteLevels: Record<string, number>;
  userSessions: UserSessionSummary[];
  /** Zonas del atleta — para mostrar el ritmo real de la zona del workout. */
  athleteZones: AthleteDisciplineZones[];
}

type DiscFilter = DisciplineCode | "all";
type SourceMode = "workout" | "session";
type WorkoutTab = "catalogo" | "libre";

const DISCIPLINE_TABS: Array<{
  code: DiscFilter;
  label: string;
  icon: React.ReactNode;
}> = [
  { code: "all", label: "Todas", icon: null },
  {
    code: "natacion",
    label: "Natación",
    icon: <Waves className="size-3.5" aria-hidden="true" />,
  },
  {
    code: "ciclismo",
    label: "Ciclismo",
    icon: <Bike className="size-3.5" aria-hidden="true" />,
  },
  {
    code: "carrera",
    label: "Carrera",
    icon: <Footprints className="size-3.5" aria-hidden="true" />,
  },
];

function isDisciplineCode(s: string): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}

/**
 * Las zonas del CATÁLOGO, no las de la rebanada que haya traído el último
 * fetch. Los chips se sacaban de `fetchedWorkouts`, así que con `limit=60`
 * sobre miles de entrenos faltaban Z1 y Z5 en pantalla — y el calendario está
 * lleno de sesiones Z1 que no había forma de filtrar. Como el filtro de zona ya
 * viaja al servidor, un chip que se pulsa devuelve SUS entrenos aunque ninguno
 * estuviera en la rebanada anterior.
 */
const ZONE_CODES: readonly ZoneCode[] = [
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
];

/** Igual que el quick-add: no se relanza la búsqueda en cada tecla. */
const SEARCH_DEBOUNCE_MS = 300;

function isZoneCode(s: string): s is ZoneCode {
  return (ZONE_CODES as readonly string[]).includes(s);
}

/**
 * Builds the fetch URL for the library/workouts API.
 *
 * `q` y `zone` VIAJAN al servidor (2026-09-21). Antes este sheet —el "Más
 * opciones…" del quick-add— pedía 60 filas SIN `q` y filtraba en cliente: era
 * el mismo fallo que el popover, solo que con una rebanada mayor (2 de 94 para
 * "continuo"). El filtro va en la consulta.
 */
function buildFetchUrl(
  discipline: DiscFilter,
  athleteLevels: Record<string, number>,
  q: string,
  zone: ZoneCode | "all",
  limit = 60,
): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (discipline !== "all") {
    params.set("discipline", discipline);
    const lvl = athleteLevels[discipline];
    if (typeof lvl === "number") params.set("level", String(lvl));
  } else {
    params.set("discipline", "all");
  }
  if (q.trim()) params.set("q", q.trim());
  if (zone !== "all") params.set("zone", zone);
  return `/api/library/workouts?${params.toString()}`;
}

export function AddAssignmentSheet({
  open,
  onOpenChange,
  microcycleId,
  date,
  athleteLevels,
  userSessions,
  athleteZones,
}: AddAssignmentSheetProps) {
  const router = useRouter();
  const [mode, setMode] = React.useState<SourceMode>("workout");
  const [workoutTab, setWorkoutTab] = React.useState<WorkoutTab>("catalogo");
  const [selectedDisc, setSelectedDisc] = React.useState<DiscFilter>("all");
  const [selectedZone, setSelectedZone] = React.useState<ZoneCode | "all">(
    "all",
  );
  const [query, setQuery] = React.useState("");
  const [debouncedQuery, setDebouncedQuery] = React.useState("");
  const [customDesc, setCustomDesc] = React.useState("");
  const [pendingId, setPendingId] = React.useState<
    number | string | "custom" | null
  >(null);

  // Lazy-loaded workouts from the API — fetched when the sheet opens or
  // when the discipline filter changes.
  const [fetchedWorkouts, setFetchedWorkouts] = React.useState<SuggestedWorkout[]>([]);
  const [workoutsLoading, setWorkoutsLoading] = React.useState(false);
  // P1-7: distingue "fallo de red/servidor" de "catálogo vacío" — antes ambos
  // casos caían en el mismo mensaje "No hay entrenamientos que coincidan.".
  const [workoutsError, setWorkoutsError] = React.useState(false);
  const [retryToken, setRetryToken] = React.useState(0);

  // Reset state when the sheet transitions to closed (during render —
  // avoids cascading effects).
  const [wasOpen, setWasOpen] = React.useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setDebouncedQuery("");
      setSelectedDisc("all");
      setSelectedZone("all");
      setCustomDesc("");
      setWorkoutTab("catalogo");
      setMode("workout");
      setFetchedWorkouts([]);
      setWorkoutsError(false);
    }
  }

  // Debounce: la búsqueda ya no filtra en memoria, así que cada tecla sería un
  // viaje al servidor. Mismo margen que el quick-add.
  React.useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [open, query]);

  // Fetch workouts when the sheet opens, cambia la disciplina, la zona o el
  // texto buscado, o el coach pide reintentar (retryToken) tras un error de red.
  React.useEffect(() => {
    if (!open || mode !== "workout" || workoutTab !== "catalogo") return;

    let cancelled = false;
    setWorkoutsLoading(true);
    setWorkoutsError(false);

    fetch(buildFetchUrl(selectedDisc, athleteLevels, debouncedQuery, selectedZone))
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ workouts: SuggestedWorkout[] }>;
      })
      .then((data) => {
        if (!cancelled) {
          setFetchedWorkouts(data.workouts);
          setWorkoutsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error("[AddAssignmentSheet] fetch error", err);
          setFetchedWorkouts([]);
          setWorkoutsError(true);
          setWorkoutsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    mode,
    workoutTab,
    selectedDisc,
    athleteLevels,
    debouncedQuery,
    selectedZone,
    retryToken,
  ]);

  const sourceWorkouts = fetchedWorkouts;

  // El catálogo llega ya acotado por disciplina, zona y texto (la consulta lo
  // hace, ver fetchSuggestedWorkouts): volver a filtrarlo aquí solo podría
  // quitar filas que el servidor SÍ considera coincidencias.
  const filteredWorkouts = sourceWorkouts;

  const filteredSessions = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    return userSessions.filter((s) => {
      if (
        selectedDisc !== "all" &&
        s.discipline_code !== selectedDisc
      )
        return false;
      if (!term) return true;
      return (
        s.name.toLowerCase().includes(term) ||
        (s.notes ?? "").toLowerCase().includes(term)
      );
    });
  }, [userSessions, selectedDisc, query]);

  async function handlePickWorkout(workout: SuggestedWorkout) {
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
      onOpenChange(false);
    } finally {
      setPendingId(null);
    }
  }

  async function handlePickSession(session: UserSessionSummary) {
    if (pendingId !== null) return;
    setPendingId(session.id);
    try {
      const res = await assignSession({
        microcycle_id: microcycleId,
        scheduled_date: date,
        session_id: session.id,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Sesión asignada.");
      router.refresh();
      onOpenChange(false);
    } finally {
      setPendingId(null);
    }
  }

  async function handleCustom() {
    if (pendingId !== null) return;
    if (customDesc.trim().length === 0) {
      toast.error("Escribe una descripción.");
      return;
    }
    setPendingId("custom");
    try {
      const res = await assignWorkout({
        microcycle_id: microcycleId,
        scheduled_date: date,
        custom_description: customDesc.trim(),
        workout_id: null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Asignación creada.");
      router.refresh();
      onOpenChange(false);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 sm:max-w-xl"
      >
        <SheetHeader className="border-b border-border">
          <SheetTitle>Añadir entrenamiento</SheetTitle>
          <SheetDescription>{formatLongDate(date)}</SheetDescription>
        </SheetHeader>

        {/* Mode toggle: Entreno suelto / Sesión completa */}
        <div className="border-b border-border px-4 py-2">
          <div
            role="tablist"
            aria-label="Tipo de asignación"
            className="inline-flex rounded-md border border-border bg-card p-0.5"
          >
            <button
              role="tab"
              type="button"
              aria-selected={mode === "workout"}
              onClick={() => {
                setMode("workout");
                setQuery("");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors",
                mode === "workout"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <FileIcon className="size-3.5" aria-hidden="true" />
              Entreno suelto
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mode === "session"}
              onClick={() => {
                setMode("session");
                setQuery("");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors",
                mode === "session"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Layers className="size-3.5" aria-hidden="true" />
              Sesión completa
            </button>
          </div>
        </div>

        {mode === "workout" ? (
          <>
            {/* Sub-tabs: Catálogo / Libre */}
            <div
              role="tablist"
              aria-label="Origen del entreno"
              className="flex items-center gap-1 border-b border-border px-4 py-2"
            >
              <button
                role="tab"
                type="button"
                aria-selected={workoutTab === "catalogo"}
                onClick={() => setWorkoutTab("catalogo")}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  workoutTab === "catalogo"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                Del catálogo
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={workoutTab === "libre"}
                onClick={() => setWorkoutTab("libre")}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  workoutTab === "libre"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                )}
              >
                Libre
              </button>
            </div>

            {workoutTab === "catalogo" ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
                {/* Disciplinas */}
                <div className="flex flex-wrap gap-1">
                  {DISCIPLINE_TABS.map((t) => (
                    <Button
                      key={t.code}
                      type="button"
                      variant={selectedDisc === t.code ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setSelectedDisc(t.code);
                        setSelectedZone("all");
                      }}
                      className="h-7 px-2 text-xs"
                    >
                      {t.icon}
                      {t.label}
                    </Button>
                  ))}
                </div>

                {/* Zonas — el catálogo entero (ZONE_CODES), no las zonas que
                    hubiera en la última rebanada traída. */}
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    variant={selectedZone === "all" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setSelectedZone("all")}
                    className="h-6 px-2 text-xs"
                  >
                    Todas las zonas
                  </Button>
                  {ZONE_CODES.map((z) => (
                    <Button
                      key={z}
                      type="button"
                      variant={selectedZone === z ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedZone(z)}
                      className="h-6 px-2 font-mono text-xs"
                    >
                      {z}
                    </Button>
                  ))}
                </div>

                {/* Buscador */}
                <div className="relative">
                  <label htmlFor="catalog-workout-search" className="sr-only">
                    Buscar por descripción u objetivo
                  </label>
                  <Search
                    className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="catalog-workout-search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar por descripción u objetivo…"
                    className="h-8 pl-7 text-xs"
                    autoFocus
                  />
                </div>

                <Separator />

                {/* Lista de workouts */}
                <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
                  {workoutsLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2
                        className="size-4 animate-spin text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                  ) : workoutsError ? (
                    <div className="flex flex-col items-center gap-2 px-1 py-8 text-center">
                      <p className="text-xs text-muted-foreground">
                        No se pudo cargar el catálogo. Comprueba tu conexión e
                        inténtalo de nuevo.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setRetryToken((n) => n + 1)}
                        className="h-7 px-3 text-xs"
                      >
                        Reintentar
                      </Button>
                    </div>
                  ) : filteredWorkouts.length === 0 ? (
                    <p className="px-1 py-8 text-center text-xs text-muted-foreground">
                      No hay entrenamientos que coincidan.
                    </p>
                  ) : (
                    filteredWorkouts.map((w) => {
                      const zoneRange =
                        isDisciplineCode(w.disc_code) && isZoneCode(w.zone_code)
                          ? formatAthleteZoneRange(
                              athleteZones,
                              w.disc_code as DisciplineKind,
                              w.zone_code,
                            )
                          : null;
                      return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => handlePickWorkout(w)}
                        disabled={pendingId !== null}
                        className={cn(
                          "group flex w-full flex-col gap-1 rounded-md border border-border bg-background p-2 text-left text-xs shadow-sm transition-colors hover:border-accent hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          pendingId === w.id && "opacity-60",
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-1">
                          {isDisciplineCode(w.disc_code) ? (
                            <DisciplineBadge
                              code={w.disc_code}
                              size="sm"
                              showLabel={false}
                            />
                          ) : null}
                          {isZoneCode(w.zone_code) ? (
                            <ZoneBadge code={w.zone_code} size="sm" />
                          ) : null}
                          {zoneRange ? (
                            <span className="font-mono tabular-nums text-xs text-muted-foreground">
                              {zoneRange}
                            </span>
                          ) : null}
                          <LevelBadge n={w.level_n} size="sm" />
                          <span className="ml-auto font-mono tabular-nums text-xs text-muted-foreground">
                            {w.target_volume_meters
                              ? formatVolume(w.target_volume_meters)
                              : formatDuration(w.target_duration_seconds)}
                          </span>
                          {pendingId === w.id ? (
                            <Loader2
                              className="size-3 animate-spin text-muted-foreground"
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>
                        <p className="line-clamp-2 font-mono text-xs leading-tight text-foreground">
                          {w.description}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {w.obj_name}
                        </p>
                      </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="custom-desc"
                    className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Descripción
                  </label>
                  <Textarea
                    id="custom-desc"
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                    placeholder="Descripción libre del entrenamiento…"
                    rows={6}
                    className="font-mono text-sm"
                  />
                  <p className="text-xs text-muted-foreground">
                    Útil para entrenos puntuales no presentes en el catálogo.
                  </p>
                </div>
                <div className="mt-auto flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpenChange(false)}
                    disabled={pendingId !== null}
                  >
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleCustom}
                    disabled={pendingId !== null}
                  >
                    {pendingId === "custom" ? (
                      <Loader2
                        className="size-3 animate-spin"
                        aria-hidden="true"
                      />
                    ) : null}
                    Añadir
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
            {userSessions.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                <Layers
                  className="size-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-foreground">
                  Aún no has creado sesiones.
                </p>
                <p className="text-xs text-muted-foreground">
                  Las sesiones son entrenos de varias partes (calentamiento,
                  principal y vuelta a la calma).
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  render={<Link href="/sessions/new" />}
                  className="mt-2"
                >
                  <Plus aria-hidden="true" />
                  Crear sesión
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1">
                  {DISCIPLINE_TABS.map((t) => (
                    <Button
                      key={t.code}
                      type="button"
                      variant={selectedDisc === t.code ? "default" : "outline"}
                      size="sm"
                      onClick={() => setSelectedDisc(t.code)}
                      className="h-7 px-2 text-xs"
                    >
                      {t.icon}
                      {t.label}
                    </Button>
                  ))}
                </div>

                <div className="relative">
                  <label htmlFor="session-search" className="sr-only">
                    Buscar sesión por nombre
                  </label>
                  <Search
                    className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="session-search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar sesión por nombre…"
                    className="h-8 pl-7 text-xs"
                    autoFocus
                  />
                </div>

                <Separator />

                <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
                  {filteredSessions.length === 0 ? (
                    <p className="px-1 py-8 text-center text-xs text-muted-foreground">
                      No hay sesiones que coincidan.
                    </p>
                  ) : (
                    filteredSessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handlePickSession(s)}
                        disabled={pendingId !== null}
                        className={cn(
                          "group flex w-full flex-col gap-1 rounded-md border border-border bg-background p-2 text-left text-xs shadow-sm transition-colors hover:border-accent hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          pendingId === s.id && "opacity-60",
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-1">
                          {isDisciplineCode(s.discipline_code) ? (
                            <DisciplineBadge
                              code={s.discipline_code}
                              size="sm"
                              showLabel={false}
                            />
                          ) : null}
                          <span className="truncate text-xs font-medium text-foreground">
                            {s.name}
                          </span>
                          <span className="ml-auto font-mono tabular-nums text-xs text-muted-foreground">
                            {/* «N seg.» significaba SEGMENTOS y se lee
                                segundos — justo al lado de un hueco que, si
                                hay estimación, sí muestra tiempo. Se escribe
                                entera. */}
                            {s.total_duration_estimate_s
                              ? formatDuration(s.total_duration_estimate_s)
                              : `${s.segments_count} ${s.segments_count === 1 ? "segmento" : "segmentos"}`}
                          </span>
                          {pendingId === s.id ? (
                            <Loader2
                              className="size-3 animate-spin text-muted-foreground"
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>
                        {s.notes ? (
                          <p className="line-clamp-2 text-xs text-muted-foreground">
                            {s.notes}
                          </p>
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
