"use client";

/**
 * GenerateMesoWeeksButton — "Generar semanas (IA)" (Fase 4 autoría directa,
 * docs/specs/autoria-directa-entrenador/diagnostico.md), última fase del
 * arco "autoría directa".
 *
 * Extiende el flujo CANÓNICO de Fase 3 (GenerateWeekButton →
 * POST /api/ai/generate-week-v2 → lote en ai_workout_proposals → revisión en
 * PeriodizationProposalsPanel) a VARIAS semanas de un mesociclo en una sola
 * acción: un bucle SECUENCIAL en cliente que llama al MISMO endpoint semana
 * a semana (vía requestGenerateWeek, extraído de generate-week-button.tsx),
 * con progreso visible por semana y CONTINUE-ON-ERROR (una semana que falla
 * no aborta las demás).
 *
 * Vive en la CABECERA de cada mesociclo (periodization-timeline.tsx, junto
 * al badge de modo) — NO dentro de cada semana (eso sigue siendo
 * GenerateWeekButton/AiPlanTrigger, sin tocar). La revisión de las
 * propuestas generadas es la MISMA de siempre
 * (periodization-proposals-panel.tsx, agrupada por batch_id): cada semana
 * generada aquí recibe su propio batch_id del endpoint, así que aparecen
 * como grupos "Semana del …" separados — exactamente igual que si el coach
 * hubiese pulsado el botón semana a semana, no se inventa otra mecánica de
 * revisión.
 *
 * Diálogo modal (no popover): mientras el lote corre, el backdrop de
 * <Dialog> ya bloquea clicks en el resto de la página (incluidos los
 * botones "Generar semana" por fila de microcycle-grid.tsx) sin necesidad de
 * enhebrar un flag de "generando" por TimelineContext — eso habría exigido
 * tocar generate-week-button.tsx más allá de la pura extracción de lógica
 * compartida. El propio botón de cabecera del mesociclo también se
 * deshabilita explícitamente vía `running` (ver handleOpenChange).
 */

import * as React from "react";
import { Sparkles, Loader2, Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatShortDate } from "@/lib/periodization/utils";
import { cn } from "@/lib/utils";
import {
  FULL_WEEK_THRESHOLD,
  requestGenerateWeek,
  type GenerateWeekResult,
} from "./generate-week-button";

/* -------------------------------------------------------------------------- */
/* Pure logic — exported for unit tests                                       */
/* -------------------------------------------------------------------------- */

/** Semana del mesociclo candidata a generación — subconjunto de MicrocycleRow
 * (solo lo que este botón necesita; mismo patrón de desacoplo que
 * `DuplicateWeekTargetOption` en duplicate-week-dialog.tsx). */
export interface MesoWeekOption {
  id: string;
  week_start: string;
  assignmentsCount: number;
}

export interface MesoWeekSelection extends MesoWeekOption {
  /** true cuando assignmentsCount >= FULL_WEEK_THRESHOLD — la MISMA regla
   * que `alreadyFull` en GenerateWeekButton/AiPlanTrigger. */
  isFull: boolean;
}

/**
 * Pure: anota cada semana con `isFull` (mismo umbral que el botón por fila,
 * FULL_WEEK_THRESHOLD) y ordena por week_start ascendente — el mesociclo
 * puede pasar sus microciclos en cualquier orden y la lista del diálogo debe
 * leerse cronológicamente.
 */
export function annotateMesoWeeks(
  weeks: MesoWeekOption[],
): MesoWeekSelection[] {
  return [...weeks]
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .map((w) => ({ ...w, isFull: w.assignmentsCount >= FULL_WEEK_THRESHOLD }));
}

/**
 * Pure: etiqueta legible de la duración total estimada para generar N
 * semanas, a ~15-30s por semana (mismo orden de magnitud que el "~10
 * segundos" que GenerateWeekButton muestra para una sola semana — un lote
 * multi-semana repite, semana a semana, las mismas llamadas RAG +
 * generateObject por slot sin match en catálogo).
 */
export function estimateBatchDurationLabel(weekCount: number): string {
  if (weekCount <= 0) return "0 min";
  const loSec = weekCount * 15;
  const hiSec = weekCount * 30;
  if (hiSec < 60) return `~${loSec}-${hiSec} s`;
  const loMin = Math.max(1, Math.round(loSec / 60));
  const hiMin = Math.max(loMin, Math.round(hiSec / 60));
  return loMin === hiMin ? `~${loMin} min` : `~${loMin}-${hiMin} min`;
}

export type WeekGenerationStatus =
  | "pending"
  | "generating"
  | "success"
  | "error";

export interface WeekGenerationProgress {
  weekId: string;
  status: WeekGenerationStatus;
  count?: number;
  error?: string;
}

export interface GenerateMesoWeeksSummary {
  succeeded: number;
  failed: number;
  results: WeekGenerationProgress[];
}

/**
 * Orquesta el bucle SECUENCIAL (nunca Promise.all — una llamada de IA a la
 * vez) sobre `weekIds`, con CONTINUE-ON-ERROR: si una semana falla
 * (`result.ok === false`, o `generateOne` lanza), se registra el fallo y el
 * bucle sigue con la siguiente semana en vez de abortar el lote entero.
 *
 * `generateOne` es inyectable (el componente pasa `requestGenerateWeek` de
 * generate-week-button.tsx) para poder testear la orquestación pura con
 * dobles de éxito/fallo/excepción sin tocar `fetch` global.
 *
 * `onProgress` se invoca dos veces por semana: al empezar ("generating") y
 * al terminar ("success"/"error") — el llamador la usa para pintar el
 * estado ✓/✗ por fila en tiempo real.
 */
export async function generateMesoWeeksSequentially(
  weekIds: string[],
  generateOne: (weekId: string) => Promise<GenerateWeekResult>,
  onProgress?: (progress: WeekGenerationProgress) => void,
): Promise<GenerateMesoWeeksSummary> {
  const results: WeekGenerationProgress[] = [];

  for (const weekId of weekIds) {
    onProgress?.({ weekId, status: "generating" });

    let progress: WeekGenerationProgress;
    try {
      const result = await generateOne(weekId);
      progress = result.ok
        ? { weekId, status: "success", count: result.count }
        : {
            weekId,
            status: "error",
            error: result.error ?? "Error al generar la semana.",
          };
    } catch (err) {
      // requestGenerateWeek ya no lanza nunca, pero un generateOne inyectado
      // (test double, o un futuro cambio) sí podría — cinturón y tirantes:
      // una excepción en una semana jamás debe abortar el resto del lote.
      progress = {
        weekId,
        status: "error",
        error: err instanceof Error ? err.message : "Error desconocido.",
      };
    }

    results.push(progress);
    onProgress?.(progress);
  }

  return {
    succeeded: results.filter((r) => r.status === "success").length,
    failed: results.filter((r) => r.status === "error").length,
    results,
  };
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

interface GenerateMesoWeeksButtonProps {
  /** Semanas (microciclos) de ESTE mesociclo — ver MesoWeekOption. */
  weeks: MesoWeekOption[];
  /** methodology_id de la periodización. null/undefined → botón deshabilitado. */
  methodologyId?: string | null;
  /** Etiqueta opcional para la descripción del diálogo (p.ej. "Base · 2026-03-12 → 2026-04-08"). */
  mesoLabel?: string;
}

interface RowState extends MesoWeekSelection {
  selected: boolean;
  status: WeekGenerationStatus;
  count?: number;
  error?: string;
}

function initialRows(weeks: MesoWeekOption[]): RowState[] {
  return annotateMesoWeeks(weeks).map((w) => ({
    ...w,
    selected: !w.isFull,
    status: "pending",
  }));
}

/**
 * Botón de cabecera de mesociclo: abre un diálogo con la lista de semanas
 * del mesociclo (checkbox por semana, preseleccionadas las que no están
 * llenas) y, al confirmar, genera propuestas de IA para todas las semanas
 * marcadas en un bucle secuencial — MISMO endpoint, MISMO mecanismo de
 * batch_id por semana, MISMA revisión en periodization-proposals-panel.tsx
 * que ya usa el botón por fila (GenerateWeekButton/AiPlanTrigger).
 */
export function GenerateMesoWeeksButton({
  weeks,
  methodologyId,
  mesoLabel,
}: GenerateMesoWeeksButtonProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [rows, setRows] = React.useState<RowState[]>(() => initialRows(weeks));

  const noMethodology = !methodologyId;
  const annotated = React.useMemo(() => annotateMesoWeeks(weeks), [weeks]);
  const hasWeeks = annotated.length > 0;
  const allFull = hasWeeks && annotated.every((w) => w.isFull);

  const triggerDisabled = noMethodology || !hasWeeks || allFull;
  const tooltipText = noMethodology
    ? "Asigna una metodología primero"
    : !hasWeeks
      ? "Este mesociclo no tiene semanas"
      : allFull
        ? "Todas las semanas de este mesociclo están completas"
        : undefined;

  function handleOpenChange(nextOpen: boolean) {
    if (running) return; // no cerrar mientras el bucle está en marcha
    if (nextOpen) {
      // Diálogo recién abierto — recalcula filas frescas desde las props
      // actuales (assignmentsCount puede haber cambiado desde la última vez
      // que se abrió, p.ej. tras aceptar propuestas de una tanda anterior).
      setRows(initialRows(weeks));
    }
    setOpen(nextOpen);
  }

  function toggleRow(id: string) {
    if (running) return;
    setRows((prev) =>
      prev.map((r) =>
        r.id === id && !r.isFull ? { ...r, selected: !r.selected } : r,
      ),
    );
  }

  const selectedCount = rows.filter((r) => r.selected).length;
  const successCount = rows.filter((r) => r.status === "success").length;
  const errorCount = rows.filter((r) => r.status === "error").length;
  const finished = !running && successCount + errorCount > 0;

  async function handleConfirm() {
    const selectedIds = rows.filter((r) => r.selected).map((r) => r.id);
    if (selectedIds.length === 0 || running) return;

    setRunning(true);

    const summary = await generateMesoWeeksSequentially(
      selectedIds,
      requestGenerateWeek,
      (progress) => {
        setRows((prev) =>
          prev.map((r) =>
            r.id === progress.weekId
              ? {
                  ...r,
                  status: progress.status,
                  count: progress.count,
                  error: progress.error,
                }
              : r,
          ),
        );
      },
    );

    setRunning(false);

    const succ = summary.succeeded;
    const fail = summary.failed;
    const message = `Propuestas listas para ${succ} semana${succ === 1 ? "" : "s"}, ${fail} fallo${fail === 1 ? "" : "s"}.`;
    if (fail === 0) {
      toast.success(message);
    } else {
      toast.error(message);
    }
    router.refresh();
  }

  const trigger = (
    <Button
      variant="outline"
      size="sm"
      disabled={triggerDisabled}
      title={tooltipText}
      className="h-6 gap-1 px-1.5 text-[10px]"
      aria-label="Generar semanas del mesociclo con IA"
    >
      <Sparkles className="size-3" aria-hidden />
      Generar semanas (IA)
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Generar semanas con IA</DialogTitle>
          <DialogDescription>
            {mesoLabel ? `${mesoLabel} — ` : ""}
            Elige qué semanas de este mesociclo rellena la IA. Cada una genera
            su propio lote de propuestas, revisable después en el panel de
            propuestas de abajo.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5">
          {rows.map((row) => (
            <label
              key={row.id}
              className={cn(
                "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                row.isFull
                  ? "border-border/60 text-muted-foreground"
                  : row.selected
                    ? "border-primary bg-primary/5 text-foreground"
                    : "border-border text-muted-foreground hover:border-foreground/30",
              )}
            >
              <input
                type="checkbox"
                checked={row.selected}
                disabled={running || row.isFull}
                onChange={() => toggleRow(row.id)}
                className="size-3.5 accent-primary"
                aria-label={`Semana del ${formatShortDate(row.week_start)}`}
              />
              <span className="font-medium text-foreground">
                Semana del {formatShortDate(row.week_start)}
              </span>
              <span className="text-muted-foreground">
                · {row.assignmentsCount} sesion
                {row.assignmentsCount === 1 ? "" : "es"}
              </span>
              {row.isFull ? (
                <Badge variant="secondary" className="text-[10px] font-normal">
                  Llena
                </Badge>
              ) : null}
              <span className="ml-auto flex items-center">
                {row.status === "generating" ? (
                  <Loader2
                    className="size-3.5 animate-spin text-muted-foreground"
                    aria-hidden
                  />
                ) : row.status === "success" ? (
                  <span
                    title={
                      typeof row.count === "number"
                        ? `${row.count} propuesta${row.count === 1 ? "" : "s"} creada${row.count === 1 ? "" : "s"}.`
                        : undefined
                    }
                  >
                    <Check
                      className="size-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                  </span>
                ) : row.status === "error" ? (
                  <span title={row.error ?? "Error al generar la semana."}>
                    <X className="size-3.5 text-destructive" aria-hidden />
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </div>

        <p className="text-[11px] text-muted-foreground">
          {running
            ? `Generando… ${successCount + errorCount}/${selectedCount} semanas procesadas.`
            : finished
              ? `${successCount} generada${successCount === 1 ? "" : "s"}, ${errorCount} fallida${errorCount === 1 ? "" : "s"}.`
              : `Se generarán propuestas para ${selectedCount} semana${selectedCount === 1 ? "" : "s"} (${estimateBatchDurationLabel(selectedCount)}).`}
        </p>

        <DialogFooter>
          {finished ? (
            <Button size="sm" onClick={() => setOpen(false)}>
              Cerrar
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={running}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleConfirm}
                disabled={running || selectedCount === 0}
              >
                {running ? (
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                ) : null}
                {running
                  ? "Generando…"
                  : `Generar ${selectedCount} semana${selectedCount === 1 ? "" : "s"}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
