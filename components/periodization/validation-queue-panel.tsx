"use client";

import * as React from "react";
import { Wrench, Check, Pencil, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { segundosDelEntrenoDirecto } from "@/lib/workouts/assignment-duration";
import { formatShortDate } from "@/lib/periodization/utils";
import type { AssignmentRow, MesocycleRow } from "@/lib/periodization/queries";
import { isGeneratedPendingAssignment } from "@/lib/periodization/validation-queue";
import {
  rejectGeneratedAssignment,
  acceptGeneratedAssignment,
} from "@/app/(app)/periodization/actions";
import { AssignmentDetailSheet } from "./assignment-detail-sheet";
import type { EscalerasPorCelda } from "@/lib/periodization/trayectoria-escalera";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";

/* -------------------------------------------------------------------------- */
/* Detección del estado "generado, pendiente de validar"                      */
/* -------------------------------------------------------------------------- */
//
// P0 (commit de este fix): `isGeneratedPendingAssignment` y
// `countGeneratedPending` vivían aquí, pero este módulo lleva `"use client"`
// en cabecera — Next.js trata TODOS sus exports como client references, así
// que el Server Component `page.tsx` crasheaba al llamar a
// `countGeneratedPending()`. Ambas son ahora lógica pura en
// `lib/periodization/validation-queue.ts` (sin "use client"/"server-only",
// importable desde ambos lados); este módulo solo re-usa
// `isGeneratedPendingAssignment` para el filtro de `groups` de abajo.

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
  /** Qué acción está en vuelo para ESTA fila (solo tiene sentido cuando busy=true) — decide qué botón muestra el spinner. */
  busyAction: "accept" | "discard" | null;
  /**
   * Obj6 completo: true cuando una respuesta anterior de
   * `acceptGeneratedAssignment`/`rejectGeneratedAssignment` reveló que
   * `generated_status` no existe todavía en BD (pre-deploy) — hecho de
   * ESQUEMA, no de esta fila, así que lo decide `ValidationQueuePanel` una vez
   * para TODAS las cards en vez de dejar que el coach repita el mismo error
   * tarjeta a tarjeta. Aceptar y Descartar escriben la MISMA columna, así que
   * las dos se apagan juntas.
   */
  acceptDisabled: boolean;
  onEdit: () => void;
  onDiscard: () => void;
  onAccept: () => void;
}

function GeneratedItemCard({
  assignment,
  busy,
  busyAction,
  acceptDisabled,
  onEdit,
  onDiscard,
  onAccept,
}: GeneratedItemCardProps) {
  const block = assignment.workout?.block ?? null;
  const discCode = block?.disc_code ?? assignment.session?.discipline.code;
  const zoneCode = block?.zone_code;
  const desc =
    assignment.workout?.description ?? assignment.session?.name ?? "—";
  // La duración del PLAN manda sobre la del catálogo (fuente única en
  // `lib/workouts/assignment-duration.ts`): esta cola pinta ASIGNACIONES, no
  // piezas de biblioteca.
  const target = block
    ? block.target_volume_meters
      ? formatVolume(block.target_volume_meters)
      : formatDuration(segundosDelEntrenoDirecto(assignment))
    : null;
  // F1 · LESIÓN: además del marcador histórico de contenido generado
  // (hueco de catálogo), reconoce el de RESTRICCIÓN aplicada (tope de zona
  // de la ficha del atleta) — ver RESTRICTION_ADAPTED_MARKER en
  // assign-catalog-workouts.ts. Mismo tratamiento: se pinta el motivo sin
  // el prefijo técnico.
  const note = (assignment.custom_description ?? "").replace(
    /^⚙ (GENERADO|AJUSTADO \(ficha del atleta\)):\s*/,
    "",
  );

  const aceptarButton = (
    <Button
      variant="secondary"
      size="sm"
      onClick={onAccept}
      disabled={busy || acceptDisabled}
      className="gap-1 text-xs"
      aria-label="Aceptar"
    >
      {busy && busyAction === "accept" ? (
        <Loader2 className="size-3 animate-spin" aria-hidden="true" />
      ) : (
        <Check className="size-3" aria-hidden="true" />
      )}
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
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {formatShortDate(assignment.scheduled_date)}
          </span>
          {isDisciplineCode(discCode) ? (
            <DisciplineBadge code={discCode} size="sm" />
          ) : null}
          {isZoneCode(zoneCode) ? (
            <ZoneBadge code={zoneCode} size="sm" />
          ) : null}
          {target ? (
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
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
          <p className="text-xs leading-snug text-amber-800/90 dark:text-amber-200/80">
            {note}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
        {aceptarButton}

        <Button
          variant="outline"
          size="sm"
          onClick={onEdit}
          disabled={busy}
          className="gap-1 text-xs"
        >
          <Pencil className="size-3" aria-hidden="true" />
          Editar
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onDiscard}
          disabled={busy || acceptDisabled}
          className="gap-1 text-xs"
          title="Lo saca de la cola sin borrarlo del plan. Para quitarlo del plan, entra en «Editar» y usa «Eliminar»."
        >
          {busy && busyAction === "discard" ? (
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <X className="size-3" aria-hidden="true" />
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
  /** Id de la periodización (ancla para el endpoint de export CSV/.zwo del sheet). */
  periodizationId: string;
  athleteLevels: Record<string, number>;
  warmupOptions?: WarmupCooldownOption[];
  cooldownOptions?: WarmupCooldownOption[];
  /**
   * Escaleras de las celdas del plan (`block_id -> peldaños`), resueltas UNA
   * vez en el Server Component (`lib/periodization/fetch-escaleras.ts`). Se
   * reenvían tal cual a `AssignmentDetailSheet`: sin ellas, el camino
   * «Por validar → Editar» abre el MISMO sheet que el Calendario pero con la
   * sección «Escalera de la celda» apagada — el coach ve menos justo cuando
   * está juzgando si el entreno adaptado sirve, que es cuando más falta hace
   * saber qué peldaños tenía la celda al lado.
   */
  escaleras?: EscalerasPorCelda;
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
 * mismo que usa el Calendario), "Aceptar" llama a `acceptGeneratedAssignment`
 * y "Descartar" a `rejectGeneratedAssignment` — las tres sacan la fila de la
 * cola sin borrar nada.
 *
 * POR QUÉ "DESCARTAR" YA NO BORRA (2026-08-29). Llamaba a `deleteAssignment`:
 * un DELETE real, inmediato y SIN confirmación — mientras ese mismo borrado,
 * pedido desde el sheet de detalle, sí abre un diálogo de confirmación. El
 * botón más destructivo de la pantalla era el único sin red. Y el descarte
 * suave ya existía y estaba escrito: `rejectGeneratedAssignment`
 * (app/(app)/periodization/actions.ts) marca `generated_status='rejected'`,
 * que `isGeneratedPendingAssignment` ya lee como "fuera de la cola" — su
 * único import en todo el repo era un test. Ahora está cableado: descartar
 * significa "no lo valido", no "lo borro". Para quitar el entreno del plan
 * sigue estando "Editar → Eliminar", con su confirmación.
 *
 * Si el UPDATE devuelve el error defensivo `code:"missing_column"` (la
 * migración de `generated_status` no se ha desplegado todavía en este
 * entorno), el toast lo explica y Aceptar Y Descartar quedan deshabilitados
 * con tooltip para TODAS las cards de la sesión — escriben la misma columna,
 * así que fallan a la vez — y evita que el coach repita el mismo error
 * tarjeta a tarjeta.
 */
export function ValidationQueuePanel({
  mesocycles,
  periodizationId,
  athleteLevels,
  warmupOptions = [],
  cooldownOptions = [],
  escaleras,
}: ValidationQueuePanelProps) {
  // Ocultado optimista tras "Descartar"/"Aceptar" (ambas actions ya revalidan
  // la página vía revalidatePath, pero esto evita el parpadeo mientras llega).
  const [discardedIds, setDiscardedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [acceptedIds, setAcceptedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [detailTarget, setDetailTarget] = React.useState<AssignmentRow | null>(
    null,
  );
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  // Qué acción está en vuelo para `pendingId` — decide qué botón de ESA fila
  // muestra el spinner (Aceptar y Descartar comparten el mismo `pendingId`
  // porque ambos deshabilitan la card entera mientras hay una petición viva).
  const [pendingAction, setPendingAction] = React.useState<
    "accept" | "discard" | null
  >(null);
  // Obj6 completo: true en cuanto UNA respuesta de acceptGeneratedAssignment
  // revela `code:"missing_column"` (la migración de generated_status no está
  // desplegada en este entorno todavía) — hecho de ESQUEMA, no de esa fila en
  // particular, así que deshabilita "Aceptar" en TODA la cola del resto de la
  // sesión en vez de dejar que cada card falle por su cuenta.
  const [acceptUnavailable, setAcceptUnavailable] = React.useState(false);

  // Semana dentro del mesociclo (1-indexed), por assignment_id — la necesita
  // AssignmentDetailSheet para resolver la progresión. Independiente de
  // `groups` (que sí filtra por descartados/aceptados) para no perder el dato
  // si el sheet sigue abierto justo cuando se resuelve otra fila.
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
          if (
            isGeneratedPendingAssignment(a) &&
            !discardedIds.has(a.id) &&
            !acceptedIds.has(a.id)
          ) {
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
  }, [mesocycles, discardedIds, acceptedIds]);

  const totalCount = groups.reduce((sum, g) => sum + g.items.length, 0);

  async function handleDiscard(id: string) {
    if (pendingId) return;
    setPendingId(id);
    setPendingAction("discard");
    try {
      const res = await rejectGeneratedAssignment(id);
      if (!res.ok) {
        toast.error(res.error);
        if (res.code === "missing_column") setAcceptUnavailable(true);
      } else {
        toast.success("Entreno descartado. Sale de la cola; sigue en el plan.");
        setDiscardedIds((prev) => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });
      }
    } finally {
      setPendingId(null);
      setPendingAction(null);
    }
  }

  async function handleAccept(id: string) {
    if (pendingId) return;
    setPendingId(id);
    setPendingAction("accept");
    try {
      const res = await acceptGeneratedAssignment(id);
      if (!res.ok) {
        toast.error(res.error);
        if (res.code === "missing_column") setAcceptUnavailable(true);
      } else {
        toast.success("Entreno generado aceptado.");
        setAcceptedIds((prev) => {
          const next = new Set(prev);
          next.add(id);
          return next;
        });
      }
    } finally {
      setPendingId(null);
      setPendingAction(null);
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
              className="font-mono text-xs tabular-nums"
            >
              {totalCount}
            </Badge>
          ) : null}
        </div>
        <p className="max-w-prose text-xs text-muted-foreground">
          El catálogo no tenía nada para esa zona, así que se adaptó el de la
          zona de al lado. La carga es una estimación hasta que los revises.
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
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {g.label}
                </span>
                <Badge variant="secondary" className="text-xs tabular-nums">
                  {g.items.length}
                </Badge>
              </div>
              <div className="flex flex-col gap-2">
                {g.items.map((assignment) => (
                  <GeneratedItemCard
                    key={assignment.id}
                    assignment={assignment}
                    busy={pendingId === assignment.id}
                    busyAction={pendingId === assignment.id ? pendingAction : null}
                    acceptDisabled={acceptUnavailable}
                    onEdit={() => setDetailTarget(assignment)}
                    onDiscard={() => handleDiscard(assignment.id)}
                    onAccept={() => handleAccept(assignment.id)}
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
        weekInMeso={
          detailTarget ? (weekInMesoById.get(detailTarget.id) ?? 1) : 1
        }
        athleteLevels={athleteLevels}
        warmupOptions={warmupOptions}
        cooldownOptions={cooldownOptions}
        escaleras={escaleras}
      />
    </section>
  );
}
