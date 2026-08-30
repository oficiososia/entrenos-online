"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { acceptComposedMesocycle } from "@/app/(app)/periodization/[id]/compose-mesocycle-actions";
import type { ComposeMesocycleResult } from "@/lib/periodization/compose-mesocycle";

/* -------------------------------------------------------------------------- */
/* Tipos — espejan el output de la tool compose_mesocycle (lib/ai/tools.ts)    */
/* -------------------------------------------------------------------------- */

interface ComposedWeek {
  week_index: number;
  type: string;
  is_deload: boolean;
  load_factor: number;
  relative_volume: number;
  targets: Record<string, number>;
}

export interface ComposeMesocycleOutput {
  kind: "compose_mesocycle";
  /**
   * Propuesta PERSISTIBLE (datos vivos incluidos). Sólo viene si el modelo
   * trajo periodizationId + phaseCode + startDate del contexto. Si es null,
   * la card muestra la propuesta pero no puede ofrecer "Aceptar".
   */
  proposal: ComposeMesocycleResult | null;
  weeks: number;
  objective: string;
  mode: string;
  mode_source: string;
  discipline: string | null;
  distance_band: string;
  hours_multiplier: number;
  block_zone_targets: Record<string, number>;
  proposed: ComposedWeek[];
  summary: string;
  rationale: string;
  caveats: string[];
}

interface Props {
  output: ComposeMesocycleOutput;
}

/* -------------------------------------------------------------------------- */
/* Etiquetas                                                                   */
/* -------------------------------------------------------------------------- */

const TYPE_CLASS: Record<string, string> = {
  CARGA: "border-primary/30 bg-primary/10 text-primary",
  IMPACTO: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  REC: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  RECU: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  AJUSTE: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

const ALL_ZONES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

function isZoneCode(code: string): code is ZoneCode {
  return (ALL_ZONES as string[]).includes(code);
}

function sortedZoneEntries(t: Record<string, number>): Array<[string, number]> {
  return Object.entries(t).sort(([a], [b]) => a.localeCompare(b));
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

type CardStatus = "pending" | "accepting" | "accepted";

export function ComposeMesocycleProposalCard({ output }: Props) {
  const router = useRouter();
  const [status, setStatus] = React.useState<CardStatus>("pending");
  const canAccept = output.proposal != null;

  const onAccept = React.useCallback(() => {
    if (!output.proposal) return;
    setStatus("accepting");
    void (async () => {
      const result = await acceptComposedMesocycle(output.proposal!);
      if (result.ok) {
        if (result.warnings.length > 0) {
          toast.success(
            `Mesociclo creado (${result.microcycleIds.length} semanas). Avisos: ${result.warnings.join("; ")}`,
          );
        } else {
          toast.success(
            `Mesociclo creado con ${result.microcycleIds.length} semanas.`,
          );
        }
        setStatus("accepted");
        router.refresh();
      } else {
        toast.error(result.error);
        setStatus("pending");
      }
    })();
  }, [output.proposal, router]);

  const hoursPct = Math.round((output.hours_multiplier - 1) * 100);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            Mesociclo compuesto · {output.weeks} sem
          </span>
          <Badge variant="outline" className="shrink-0 text-xs">
            modo {output.mode}
          </Badge>
        </div>
        {/* Solo cuando HAY objetivo. La tool `compose_mesocycle` lo trae del
            texto del coach, pero el disparador de la pantalla de objetivos
            (compose-mesocycle-trigger.tsx) no tiene ninguno que traer: pintaba
            el rótulo "Propuesta desde el objetivo" seguido de unas comillas
            vacías. */}
        {output.objective.trim() ? (
          <>
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Propuesta desde el objetivo
            </span>
            <p className="text-xs italic text-foreground/80">
              &ldquo;{output.objective}&rdquo;
            </p>
          </>
        ) : null}
        <span className="text-xs text-muted-foreground">
          banda {output.distance_band} · horas del bloque {hoursPct >= 0 ? "+" : ""}
          {hoursPct}%
        </span>
      </div>

      {/* Rejilla semana a semana */}
      <div className="flex flex-col gap-1.5 px-3">
        {output.proposed.map((w) => (
          <div key={w.week_index} className="flex items-center gap-2">
            <span className="w-8 shrink-0 font-mono text-xs text-muted-foreground">
              S{w.week_index}
            </span>
            <Badge
              variant="outline"
              className={cn("shrink-0 text-xs", TYPE_CLASS[w.type])}
            >
              {w.type}
            </Badge>
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
              ×{formatNumber(w.load_factor, 2)}
            </span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {sortedZoneEntries(w.targets).map(([zone, pct]) =>
                pct > 0 ? (
                  <span key={zone} className="flex items-center gap-0.5">
                    {isZoneCode(zone) ? (
                      <ZoneBadge code={zone} size="sm" />
                    ) : (
                      <span className="font-mono text-xs text-muted-foreground">
                        {zone}
                      </span>
                    )}
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {Math.round(pct)}
                    </span>
                  </span>
                ) : null,
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Rationale */}
      {output.rationale ? (
        <p className="mx-3 rounded bg-muted px-2.5 py-1.5 text-xs italic text-muted-foreground">
          {output.rationale}
        </p>
      ) : null}

      {/* Caveats */}
      {output.caveats && output.caveats.length > 0 ? (
        <div className="mx-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <ul className="flex list-none flex-col gap-1">
            {output.caveats.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Acciones */}
      {status === "accepted" ? (
        <div className="flex items-center gap-1.5 border-t border-border/60 p-3 text-xs text-foreground">
          <CheckCircle2
            className="size-3.5 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          Mesociclo creado y añadido al plan.
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-t border-border/60 p-3">
          {!canAccept ? (
            <span className="text-xs text-muted-foreground">
              Falta el contexto del plan (periodización/fase/fecha) para poder
              crearlo.
            </span>
          ) : (
            <span aria-hidden />
          )}
          <Button
            size="sm"
            disabled={!canAccept || status === "accepting"}
            onClick={onAccept}
          >
            {status === "accepting" ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Check aria-hidden />
            )}
            Aceptar
          </Button>
        </div>
      )}
    </div>
  );
}
