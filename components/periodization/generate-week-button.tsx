"use client";

import * as React from "react";
import { Sparkles, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Threshold above which "Generar semana" is disabled (week already full).
 * Triathlon athletes can have 2 sessions/day (AM swim + PM bike), so a full
 * week can legitimately have 10-14 sessions. We use 14 as the ceiling so the
 * button stays enabled until the week is truly saturated.
 *
 * Exported so every caller of GenerateWeekButton (microcycle-grid.tsx row,
 * ai-plan-trigger.tsx header — Fase 3 autoría directa) computes
 * "alreadyFull" from the same single source of truth instead of duplicating
 * the magic number.
 */
export const FULL_WEEK_THRESHOLD = 14;

/** Result of a single POST /api/ai/generate-week-v2 call, normalized so the
 * caller never has to deal with thrown exceptions or raw Response objects. */
export interface GenerateWeekResult {
  ok: boolean;
  /** Number of proposals created. Only meaningful when ok === true. */
  count?: number;
  /** Human-readable Spanish message ready to show in a toast. Only meaningful when ok === false. */
  error?: string;
}

/**
 * POSTs to /api/ai/generate-week-v2 for a single microcycle and normalizes
 * both HTTP-error and network-error handling into one result shape that
 * NEVER throws — callers can safely `await` this in a loop without a
 * try/catch, which is exactly what generate-meso-weeks-button.tsx (Fase 4
 * autoría directa, "Generar semanas del mesociclo") needs: a sequential
 * continue-on-error batch over N microcycles must not have one week's
 * exception abort the rest.
 *
 * Extracted from this component's `handleClick` so both the per-week button
 * (below) and the per-mesocycle bulk trigger hit the exact same contract
 * instead of duplicating the fetch + Spanish error-message mapping.
 */
export async function requestGenerateWeek(
  microcycleId: string,
): Promise<GenerateWeekResult> {
  try {
    // Rellenado de un microciclo con IA (RAG + selector de workouts). El
    // endpoint devuelve propuestas que pueden incluir `proposed_workout_structure`.
    const res = await fetch("/api/ai/generate-week-v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ microcycle_id: microcycleId }),
    });

    if (!res.ok) {
      let message = "Error al generar la semana.";
      try {
        const json = await res.json();
        if (json?.message) {
          message = json.message;
        } else if (res.status === 502) {
          message = "La IA no pudo generar la semana. Inténtalo de nuevo.";
        } else if (res.status === 500) {
          message = "Error interno al guardar las propuestas. Inténtalo de nuevo.";
        }
      } catch {
        // ignore parse errors
      }
      return { ok: false, error: message };
    }

    const json = await res.json();
    const count: number = json.count ?? 0;
    return { ok: true, count };
  } catch (err) {
    console.error("[requestGenerateWeek]", err);
    return {
      ok: false,
      error: "Error de red al generar la semana. Revisa tu conexión.",
    };
  }
}

interface GenerateWeekButtonProps {
  microcycleId: string;
  /**
   * True cuando la periodización no tiene metodología. NO deshabilita el botón
   * — solo cambia el tooltip: sin metodología se genera igual, lo que falta es
   * el juez (spec fase3 §5(d)).
   */
  noMethodology?: boolean;
  /** True when the microcycle already has enough assignments (5+). */
  alreadyFull?: boolean;
  /** Methodology name shown in the loading message. */
  methodologyName?: string;
  /**
   * false = normal-sized button (used by ai-plan-trigger.tsx in the page
   * header, next to "Exportar"/"Editar"). true (default) = the compact
   * row-height style used inline in microcycle-grid.tsx. Same mechanism,
   * same label — only the chrome adapts to where it's placed.
   */
  compact?: boolean;
}

/**
 * Client component that calls POST /api/ai/generate-week and shows the
 * result via Sonner toasts. After success it does router.refresh() so the
 * AI proposals panel picks up the new pending proposals.
 *
 * This is the CANONICAL "generar semana con IA" mechanism (Fase 3 autoría
 * directa, docs/specs/autoria-directa-entrenador/diagnostico.md §2D): both
 * the per-row button (microcycle-grid.tsx) and the header trigger
 * (ai-plan-trigger.tsx) render this same component so they generate and get
 * reviewed identically, via periodization-proposals-panel.tsx.
 */
export function GenerateWeekButton({
  microcycleId,
  noMethodology = false,
  alreadyFull = false,
  methodologyName,
  compact = true,
}: GenerateWeekButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [slowWarning, setSlowWarning] = React.useState(false);

  // Sin metodología YA NO BLOQUEA. Era la mitad de UI de la misma prohibición
  // que la ruta devolvía como 400 `methodology_required`: entre las dos, el
  // coach que trabaja "sin metodología" —la de su entrenador, la que se basa en
  // todo un poco— se quedaba sin generar semanas. Lo que desaparece sin
  // metodología no es el botón: es el juez (nada compara la semana contra una
  // plantilla, no hay panel de cumplimiento ni aviso de divergencia). El
  // tooltip lo dice en vez de negar la acción.
  const disabled = alreadyFull || loading;

  const tooltipText = alreadyFull
    ? "Esta semana ya está completa"
    : noMethodology
      ? "Sin metodología: se generará igual, pero nada la comparará con una doctrina"
      : undefined;

  async function handleClick() {
    if (disabled) return;
    setLoading(true);
    setSlowWarning(false);

    // Show an initial informational toast
    const loadingLabel = methodologyName
      ? `Diseñando semana con ${methodologyName}… (~10 segundos)`
      : "Diseñando semana con IA… (~10 segundos)";
    const loadingToastId = toast.loading(loadingLabel);

    // After 15s show a "still thinking" warning on the same toast
    const slowTimer = setTimeout(() => {
      setSlowWarning(true);
      toast.loading("Aún pensando… la IA está analizando el catálogo", {
        id: loadingToastId,
      });
    }, 15_000);

    try {
      const result = await requestGenerateWeek(microcycleId);

      clearTimeout(slowTimer);
      toast.dismiss(loadingToastId);

      if (!result.ok) {
        toast.error(result.error ?? "Error al generar la semana.");
        return;
      }

      const count = result.count ?? 0;
      toast.success(
        `${count} propuesta${count !== 1 ? "s" : ""} creada${count !== 1 ? "s" : ""}. Ver propuestas abajo ↓`,
      );
      router.refresh();
    } finally {
      clearTimeout(slowTimer);
      setLoading(false);
      setSlowWarning(false);
    }
  }

  const loadingText = slowWarning ? "Analizando…" : "Generando…";

  const button = (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={handleClick}
      className={compact ? "h-6 gap-1 px-1.5 text-[10px]" : "gap-1.5"}
      aria-label="Generar semana con IA"
    >
      {loading ? (
        <Loader2
          className={compact ? "size-3 animate-spin" : "size-3.5 animate-spin"}
          aria-hidden
        />
      ) : (
        <Sparkles className={compact ? "size-3" : "size-3.5"} aria-hidden />
      )}
      {loading ? loadingText : "Generar semana"}
    </Button>
  );

  if (tooltipText) {
    return (
      <TooltipProvider>
        <Tooltip>
          {/* base-ui TooltipTrigger renders its children inline — no asChild needed */}
          <TooltipTrigger render={button} />
          <TooltipContent>
            <p>{tooltipText}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
}
