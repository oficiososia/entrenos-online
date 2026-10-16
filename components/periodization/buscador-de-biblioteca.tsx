"use client";

import * as React from "react";
import { Bike, Footprints, Loader2, Search, Waves } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { formatDuration, formatVolume } from "@/lib/format";
import type { SuggestedWorkout } from "@/lib/periodization/queries";
import { urlDelCatalogo } from "@/lib/periodization/url-del-catalogo";
import { assignWorkout } from "@/app/(app)/periodization/actions";
import { deshacerPuesta } from "@/app/(app)/periodization/[id]/planificador-actions";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";

/**
 * buscador-de-biblioteca.tsx — buscar en SU biblioteca y poner en un día con
 * un clic. Vive dentro del panel del hueco (panel-del-hueco.tsx), debajo de
 * las sugerencias: cuando ninguna sugerencia es lo que busca, aquí está todo
 * el catálogo a su nivel. Era el «quick-add» del «+» de la celda
 * (`quick-add-popover.tsx`, Fase 2 de autoría directa); el «+» ahora abre el
 * panel del hueco y esto vive dentro, así que hay UN sitio para añadir.
 *
 * Reusa, sin inventar nada nuevo:
 *  - GET /api/library/workouts (app/api/library/workouts/route.ts) con `q`,
 *    filtrado al nivel del atleta en la disciplina elegida — la MISMA fuente
 *    que el panel lateral y el sheet clásico;
 *  - GET /api/library/recent-workouts («Recientes» de ESTE plan, ≤ 6 ids);
 *  - `assignWorkout` (app/(app)/periodization/actions.ts), el camino de
 *    asignar de todo el calendario. Lo puesto entra en «Deshacer».
 *
 * El plan del GRUPO usa este mismo buscador en su panel del hueco
 * (`components/grupos/plan-del-grupo/panel-hueco-grupo.tsx`) con `alElegir`:
 * allí elegir un entreno pone un HUECO (escalera + peldaño), no una
 * asignación, y no hay «Recientes» (`periodizationId` null).
 */

interface BuscadorDeBibliotecaProps {
  microcycleId: string;
  date: string; // YYYY-MM-DD
  /** El plan, para «Recientes en este plan»; null = sin recientes. */
  periodizationId: string | null;
  /** Niveles del atleta por disciplina — filtran el catálogo a su nivel. */
  athleteLevels: Record<string, number>;
  /** Tras poner algo (para que el panel lo diga). */
  onPuesto?: () => void;
  /**
   * Qué hace elegir un entreno, si no es asignarlo al día (el plan del grupo
   * pone un hueco). Da él sus avisos y su «Deshacer».
   */
  alElegir?: (workout: SuggestedWorkout) => Promise<void>;
  /**
   * El filtro del selector del diálogo del hueco (deporte → zona → tipo). Con
   * él, el buscador no enseña sus propios chips de disciplina: manda el
   * selector, y el catálogo y los recientes salen ya acotados.
   */
  filtro?: { disciplina: string | null; zona: string | null; objetivo: string | null };
}

type DiscFilter = DisciplineCode | "all";

const DISCIPLINE_CHIPS: Array<{
  code: DiscFilter;
  label: string;
  icon: React.ReactNode;
}> = [
  { code: "all", label: "Todas", icon: null },
  { code: "natacion", label: "Nat", icon: <Waves className="size-3" aria-hidden="true" /> },
  { code: "ciclismo", label: "Bici", icon: <Bike className="size-3" aria-hidden="true" /> },
  { code: "carrera", label: "Carrera", icon: <Footprints className="size-3" aria-hidden="true" /> },
];

const RESULTS_LIMIT = 20;
const RECENT_LIMIT = 6;
const SEARCH_DEBOUNCE_MS = 300;

function buildRecentUrl(periodizationId: string): string {
  const params = new URLSearchParams({ periodizationId, limit: String(RECENT_LIMIT) });
  return `/api/library/recent-workouts?${params.toString()}`;
}

export function BuscadorDeBiblioteca({
  microcycleId,
  date,
  periodizationId,
  athleteLevels,
  onPuesto,
  alElegir,
  filtro,
}: BuscadorDeBibliotecaProps) {
  const router = useRouter();

  const [query, setQuery] = React.useState("");
  const [debouncedQuery, setDebouncedQuery] = React.useState("");
  const [discPropia, setSelectedDisc] = React.useState<DiscFilter>("all");
  const selectedDisc: string = filtro ? (filtro.disciplina ?? "all") : discPropia;
  const zona = filtro?.zona ?? null;
  const objetivo = filtro?.objetivo ?? null;
  const [pendingId, setPendingId] = React.useState<number | null>(null);

  const [recent, setRecent] = React.useState<SuggestedWorkout[]>([]);

  const [results, setResults] = React.useState<SuggestedWorkout[]>([]);
  const [resultsLoading, setResultsLoading] = React.useState(false);
  const [resultsError, setResultsError] = React.useState(false);

  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  // «Recientes» de este plan (acotado a ≤ 6 ids ya resueltos).
  React.useEffect(() => {
    if (periodizationId == null) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(buildRecentUrl(periodizationId));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { workouts: SuggestedWorkout[] };
        if (!cancelled) setRecent(data.workouts);
      } catch (err: unknown) {
        if (!cancelled) {
          console.error("[BuscadorDeBiblioteca] recientes", err);
          setRecent([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [periodizationId]);

  // Catálogo con `q` en el servidor (no se filtra una rebanada en el cliente).
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      setResultsLoading(true);
      setResultsError(false);
      try {
        const res = await fetch(
          urlDelCatalogo({ disciplina: selectedDisc, niveles: athleteLevels, q: debouncedQuery, zona, objetivo, limite: RESULTS_LIMIT }),
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { workouts: SuggestedWorkout[] };
        if (!cancelled) setResults(data.workouts);
      } catch (err: unknown) {
        if (!cancelled) {
          console.error("[BuscadorDeBiblioteca] catálogo", err);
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
  }, [selectedDisc, athleteLevels, debouncedQuery, zona, objetivo]);

  const filteredRecent = React.useMemo(
    () =>
      recent.filter(
        (w) =>
          (selectedDisc === "all" || w.disc_code === selectedDisc) &&
          (zona == null || w.zone_code === zona) &&
          (objetivo == null || w.obj_code === objetivo),
      ),
    [recent, selectedDisc, zona, objetivo],
  );

  const hasQuery = query.trim().length > 0;
  const showRecentSection = !hasQuery && filteredRecent.length > 0;

  async function handlePick(workout: SuggestedWorkout) {
    if (pendingId !== null) return;
    setPendingId(workout.id);
    try {
      if (alElegir) {
        await alElegir(workout);
        onPuesto?.();
        return;
      }
      const res = await assignWorkout({
        microcycle_id: microcycleId,
        scheduled_date: date,
        workout_id: workout.id,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const nuevoId = res.data?.id;
      toast.success("Entreno puesto.", {
        duration: 15_000,
        action: nuevoId
          ? {
              label: "Deshacer",
              onClick: () => {
                if (periodizationId == null) return;
                void deshacerPuesta({ periodizationId, ids: [nuevoId], decisionId: null }).then((r) => {
                  if (!r.ok) toast.error(r.error);
                  else toast.success("Quitado.");
                  router.refresh();
                });
              },
            }
          : undefined,
      });
      router.refresh();
      onPuesto?.();
    } finally {
      setPendingId(null);
    }
  }

  function renderRow(w: SuggestedWorkout) {
    const target = w.target_volume_meters ? formatVolume(w.target_volume_meters) : formatDuration(w.target_duration_seconds);
    return (
      <button
        key={w.id}
        type="button"
        onClick={() => handlePick(w)}
        disabled={pendingId !== null}
        className={cn(
          "flex w-full flex-col gap-1 rounded-md border border-border bg-background p-2 text-left text-xs shadow-sm transition-colors hover:border-accent hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          pendingId === w.id && "opacity-60",
        )}
      >
        <div className="flex flex-wrap items-center gap-1">
          {isDisciplineCode(w.disc_code) ? <DisciplineBadge code={w.disc_code} size="sm" showLabel={false} /> : null}
          {isZoneCode(w.zone_code) ? <ZoneBadge code={w.zone_code} size="sm" /> : null}
          <LevelBadge n={w.level_n} size="sm" />
          <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">{target}</span>
          {pendingId === w.id ? <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
        </div>
        <p className="line-clamp-2 font-mono text-xs leading-tight text-foreground">{w.description}</p>
        <p className="text-xs text-muted-foreground">{w.obj_name} · Poner</p>
      </button>
    );
  }

  const inputId = `buscador-${microcycleId}-${date}`;

  return (
    <div className="flex flex-col gap-2">
      {filtro ? null : (
        <div className="flex flex-wrap gap-1">
          {DISCIPLINE_CHIPS.map((c) => (
            <Button
              key={c.code}
              type="button"
              variant={selectedDisc === c.code ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedDisc(c.code)}
              className="h-6 px-2 text-xs pointer-coarse:h-11"
              aria-pressed={selectedDisc === c.code}
            >
              {c.icon}
              {c.label}
            </Button>
          ))}
        </div>
      )}

      <div className="relative">
        <label htmlFor={inputId} className="sr-only">
          Buscar por descripción u objetivo
        </label>
        <Search
          className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={inputId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar en tu biblioteca…"
          className="h-8 pl-7 text-xs pointer-coarse:h-11"
        />
      </div>

      {showRecentSection ? (
        <div className="flex flex-col gap-1">
          <p className="px-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">Recientes en este plan</p>
          <div className="flex flex-col gap-1">{filteredRecent.map(renderRow)}</div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1">
        <p className="px-0.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {hasQuery ? "Coincidencias" : "Catálogo a su nivel"}
        </p>
        {resultsLoading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : resultsError ? (
          <p className="px-1 py-4 text-center text-xs text-muted-foreground">No se pudo cargar el catálogo.</p>
        ) : results.length === 0 ? (
          <p className="px-1 py-4 text-center text-xs text-muted-foreground">No hay entrenamientos que coincidan.</p>
        ) : (
          <div className="flex flex-col gap-1">{results.map(renderRow)}</div>
        )}
      </div>
    </div>
  );
}
