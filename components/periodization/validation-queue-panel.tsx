"use client";

import * as React from "react";
import { Wrench, Check, Pencil, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { formatShortDate } from "@/lib/periodization/utils";
import type { AssignmentRow, MesocycleRow } from "@/lib/periodization/queries";
import { deleteAssignment } from "@/app/(app)/periodization/actions";
import { AssignmentDetailSheet } from "./assignment-detail-sheet";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";

/* -------------------------------------------------------------------------- */
/* Detección del estado "generado, pendiente de validar"                      */
/* -------------------------------------------------------------------------- */

/**
 * Obj6 (docs/specs/gaps-ui-objetivos.md) / F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md ("Cola de validación del
 * coach"). HOY no existe ninguna columna estructurada para "generado
 * pendiente de validar": `validation_status`/`is_generated` solo existen como
 * PROPUESTA en el propio doc de arquitectura (§ "Modelo de datos propuesto"),
 * nunca migrados (confirmado por grep en todo el repo). La ÚNICA señal
 * persistida hoy es este marcador de texto que
 * `lib/periodization/assign-catalog-workouts.ts` escribe en
 * `custom_description` cuando `resolveOrGenerate` (`resolve-catalog-workout.ts`)
 * no encuentra un bloque para la coordenada exacta y adapta el vecino de zona
 * más cercano de la MISMA disciplina — el `workout_id` asignado sigue siendo
 * un workout REAL del catálogo (el del vecino), reutilizado; "generado" es
 * una propiedad de esta OCURRENCIA (la asignación), no del workout en sí, que
 * en su zona propia no es generado.
 *
 * Ver el informe de esta tarea (commit) para la columna que haría falta para
 * una "Aceptar" real (promoción a biblioteca).
 */
const GENERATED_MARKER = "⚙ GENERADO:";

export function isGeneratedPendingAssignment(
  a: Pick<AssignmentRow, "custom_description">,
): boolean {
  return (
    typeof a.custom_description === "string" &&
    a.custom_description.startsWith(GENERATED_MARKER)
  );
}

/**
 * Cuenta total de asignaciones generadas-pendientes en toda la periodización.
 * Exportado para que `page.tsx` pueda mostrar el badge de conteo en la
 * pestaña sin duplicar el filtro (única fuente de verdad).
 */
export function countGeneratedPending(mesocycles: MesocycleRow[]): number {
  let count = 0;
  for (const meso of mesocycles) {
    for (const mc of meso.microcycles) {
      for (const a of mc.assignments) {
        if (isGeneratedPendingAssignment(a)) count += 1;
      }
    }
  }
  return count;
}

function isDisciplineCode(s: string | undefined): s is DisciplineCode {
  return s === "natacion" || s === "ciclismo" || s === "carrera";
}
function isZoneCode(s: string | undefined): s is ZoneCode {
  return (
    s === "Z1" ||
    s === "Z2" ||
    s === "Z3" ||
    s === "Z4" ||
    s === "Z5" ||
    s === "Z6" ||
    s === "Z7" ||
    s === "Z8"
  );
}

/* -------------------------------------------------------------------------- */
/* GeneratedItemCard                                                           */
/* -------------------------------------------------------------------------- */

interface GeneratedItemCardProps {
  assignment: AssignmentRow;
  busy: boolean;
  onEdit: () => void;
  onDiscard: () => void;
}

function GeneratedItemCard({
  assignment,
  busy,
  onEdit,
  onDiscard,
}: GeneratedItemCardProps) {
  const block = assignment.workout?.block ?? null;
  const discCode = block?.disc_code ?? assignment.session?.discipline.code;
  const zoneCode = block?.zone_code;
  const desc =
    assignment.workout?.description ?? assignment.session?.name ?? "—";
  const target = block
    ? block.target_volume_meters
      ? formatVolume(block.target_volume_meters)
      : formatDuration(block.target_duration_seconds)
    : null;
  const note = (assignment.custom_description ?? "").replace(
    /^⚙ GENERADO:\s*/,
    "",
  );

  const aceptarButton = (
    <Button
      variant="secondary"
      size="sm"
      disabled
      className="gap-1 text-[11px]"
      aria-label="Aceptar — pendiente de una columna de estado en BD"
    >
      <Check className="size-3" aria-hidden="true" />
      Aceptar
    </Button>
  );

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-md border border-amber-300/50 bg-amber-50/40 p-3 transition-opacity dark:border-amber-700/40 dark:bg-amber-950/10 sm:flex-row sm:items-center sm:justify-between",
        busy && "pointer-events-none opacity-60",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatShortDate(assignment.scheduled_date)}
          </span>
          {isDisciplineCode(discCode) ? (
            <DisciplineBadge code={discCode} size="sm" />
          ) : null}
          {isZoneCode(zoneCode) ? (
            <ZoneBadge code={zoneCode} size="sm" />
          ) : null}
          {target ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {target}
            </span>
          ) : null}
        </div>
        <p
          className="truncate text-xs font-medium text-foreground"
          title={desc}
        >
          {desc}
        </p>
        {note ? (
          <p className="text-[11px] leading-snug text-amber-800/90 dark:text-amber-200/80">
            {note}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
        <TooltipProvider>
          <Tooltip>
            {/* base-ui TooltipTrigger renders its children inline — no asChild needed */}
            <TooltipTrigger render={aceptarButton} />
            <TooltipContent>
              <p className="max-w-56">
                Promover a biblioteca real requiere una columna de estado
                nueva en BD (no implementada en este V1). Usa Editar o
                Descartar mientras tanto.
              </p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>

        <Button
          variant="outline"
          size="sm"
          onClick={onEdit}
          disabled={busy}
          className="gap-1 text-[11px]"
        >
          <Pencil className="size-3" aria-hidden="true" />
          Editar
        </Button>

        <Button
          variant="destructive"
          size="sm"
          onClick={onDiscard}
          disabled={busy}
          className="gap-1 text-[11px]"
        >
          {busy ? (
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="size-3" aria-hidden="true" />
          )}
          Descartar
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ValidationQueuePanel — public                                              */
/* -------------------------------------------------------------------------- */

interface ValidationQueuePanelProps {
  mesocycles: MesocycleRow[];
  /** Id de la periodización (ancla para el endpoint de export CSV del sheet). */
  periodizationId: string;
  /** Zonas del atleta — para traducir las zonas al ritmo real al exportar. */
  athleteZones: AthleteDisciplineZones[];
  athleteLevels: Record<string, number>;
  warmupOptions?: WarmupCooldownOption[];
  cooldownOptions?: WarmupCooldownOption[];
}

interface MesoGroup {
  mesocycleId: string;
  label: string;
  items: AssignmentRow[];
}

/**
 * Obj6 (docs/specs/gaps-ui-objetivos.md) / F3 de
 * docs/specs/planificacion-3-capas/arquitectura.md: cola de validación del
 * coach para los entrenos que el motor GENERÓ (adaptó de una zona adyacente)
 * al rellenar un hueco del catálogo. Agrupa por mesociclo, más reciente
 * primero según el orden ya materializado en `mesocycles`.
 *
 * "Editar" abre el sheet de detalle EXISTENTE (`AssignmentDetailSheet`, el
 * mismo que usa el Calendario) y "Descartar" llama a la server action
 * EXISTENTE `deleteAssignment` — ambos reales. "Aceptar" (promover el
 * contenido adaptado a biblioteca real) queda deshabilitado con tooltip: no
 * existe hoy ninguna columna de BD donde persistir ese "validado" sin
 * inventar schema — ver el informe de esta tarea para la columna exacta que
 * lo desbloquearía.
 */
export function ValidationQueuePanel({
  mesocycles,
  periodizationId,
  athleteZones,
  athleteLevels,
  warmupOptions = [],
  cooldownOptions = [],
}: ValidationQueuePanelProps) {
  // Ocultado optimista tras "Descartar" (deleteAssignment ya revalida la
  // página vía revalidatePath, pero esto evita el parpadeo mientras llega).
  const [discardedIds, setDiscardedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [detailTarget, setDetailTarget] = React.useState<AssignmentRow | null>(
    null,
  );
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  // Semana dentro del mesociclo (1-indexed), por assignment_id — la necesita
  // AssignmentDetailSheet para resolver la progresión. Independiente de
  // `groups` (que sí filtra por descartados) para no perder el dato si el
  // sheet sigue abierto justo cuando se descarta otra fila.
  const weekInMesoById = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const meso of mesocycles) {
      meso.microcycles.forEach((mc, idx) => {
        for (const a of mc.assignments) map.set(a.id, idx + 1);
      });
    }
    return map;
  }, [mesocycles]);

  const groups = React.useMemo<MesoGroup[]>(() => {
    const out: MesoGroup[] = [];
    for (const meso of mesocycles) {
      const items: AssignmentRow[] = [];
      for (const mc of meso.microcycles) {
        for (const a of mc.assignments) {
          if (isGeneratedPendingAssignment(a) && !discardedIds.has(a.id)) {
            items.push(a);
          }
        }
      }
      if (items.length > 0) {
        items.sort((x, y) => x.scheduled_date.localeCompare(y.scheduled_date));
        out.push({
          mesocycleId: meso.id,
          label: `${meso.phase.name} · ${formatShortDate(meso.start_date)}–${formatShortDate(meso.end_date)}`,
          items,
        });
      }
    }
    return out;
  }, [mesocycles, discardedIds]);

  const totalCount = groups.reduce((sum, g) => sum + g.items.length, 0);

  async function handleDiscard(id: string) {
    if (pendingId) return;
    setPendingId(id);
    try {
      const res = await deleteAssignment(id);
      if (!res.ok) {
        toast.error(res.error);
      } else {
        toast.success("Entreno generado descartado del plan.");
        setDiscardedIds((prev) => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });
      }
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section
      aria-labelledby="validation-queue-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Wrench className="size-4 shrink-0 text-foreground" aria-hidden="true" />
          <h2
            id="validation-queue-heading"
            className="text-sm font-semibold text-foreground"
          >
            Por validar
          </h2>
          {totalCount > 0 ? (
            <Badge
              variant="secondary"
              className="font-mono text-[11px] tabular-nums"
            >
              {totalCount}
            </Badge>
          ) : null}
        </div>
        <p className="max-w-prose text-xs text-muted-foreground">
          Entrenos que el motor generó adaptando el bloque de la zona adyacente
          más cercana porque el catálogo no tenía uno dedicado para esa
          coordenada (disciplina × zona). Su carga es una estimación (≈) hasta
          que los revises.
        </p>
      </div>

      {totalCount === 0 ? (
        <p className="rounded-md border border-border bg-card p-3 text-xs text-muted-foreground">
          No hay entrenos generados pendientes de validar en este plan.
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <div key={g.mesocycleId} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {g.label}
                </span>
                <Badge variant="secondary" className="text-[10px] tabular-nums">
                  {g.items.length}
                </Badge>
              </div>
              <div className="flex flex-col gap-2">
                {g.items.map((assignment) => (
                  <GeneratedItemCard
                    key={assignment.id}
                    assignment={assignment}
                    busy={pendingId === assignment.id}
                    onEdit={() => setDetailTarget(assignment)}
                    onDiscard={() => handleDiscard(assignment.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <AssignmentDetailSheet
        assignment={detailTarget}
        open={detailTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDetailTarget(null);
        }}
        periodizationId={periodizationId}
        athleteZones={athleteZones}
        weekInMeso={
          detailTarget ? (weekInMesoById.get(detailTarget.id) ?? 1) : 1
        }
        athleteLevels={athleteLevels}
        warmupOptions={warmupOptions}
        cooldownOptions={cooldownOptions}
      />
    </section>
  );
}
