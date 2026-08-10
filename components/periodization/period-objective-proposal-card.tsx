"use client";

import * as React from "react";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import {
  acceptPeriodObjective,
  discardPeriodObjective,
} from "@/app/(app)/periodization/[id]/period-objective-actions";

/* -------------------------------------------------------------------------- */
/* Types — espejan el output de la tool set_period_objective (lib/ai/tools)    */
/* -------------------------------------------------------------------------- */

export interface PeriodObjectiveOutput {
  objective_id: string;
  plan_id: string;
  discipline: "swim" | "bike" | "run";
  week_from: number;
  week_to: number;
  free_text: string;
  zone_weight_delta: Record<string, number>;
  volume_delta_pct: number;
  session_focus: string;
  rationale: string;
  confidence: "alta" | "moderada" | "baja";
  preview: {
    zone_before: Record<string, number>;
    zone_after: Record<string, number>;
    weeks_affected: number;
  };
  overlaps_previous_objective: {
    id: string;
    free_text: string;
    week_from: number;
    week_to: number;
  } | null;
  caveats: string[];
}

interface PeriodObjectiveProposalCardProps {
  output: PeriodObjectiveOutput;
}

/* -------------------------------------------------------------------------- */
/* Etiquetas legibles                                                          */
/* -------------------------------------------------------------------------- */

const DISCIPLINE_LABEL: Record<string, string> = {
  swim: "Natación",
  bike: "Ciclismo",
  run: "Carrera",
};

const CONFIDENCE_LABEL: Record<string, string> = {
  alta: "Confianza alta",
  moderada: "Confianza moderada",
  baja: "Confianza baja",
};

const CONFIDENCE_CLASS: Record<string, string> = {
  alta: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  moderada: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  baja: "border-destructive/30 bg-destructive/10 text-destructive",
};

const ALL_ZONES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

function isZoneCode(code: string): code is ZoneCode {
  return (ALL_ZONES as string[]).includes(code);
}

/* -------------------------------------------------------------------------- */
/* Fila antes->después de una zona                                             */
/* -------------------------------------------------------------------------- */

function ZoneDeltaRow({ zone, before, after }: { zone: string; before: number; after: number }) {
  const b = Math.round(before);
  const a = Math.round(after);
  const changed = b !== a;
  const up = a > b;
  const widthFor = (v: number) => `${Math.max(v > 0 ? 3 : 0, v)}%`;

  return (
    <div className="flex items-center gap-2">
      {isZoneCode(zone) ? (
        <ZoneBadge code={zone} size="sm" className="shrink-0" />
      ) : (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{zone}</span>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div className="h-2 rounded-sm bg-muted-foreground/30" style={{ width: widthFor(b) }} aria-hidden />
        <span className="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground">{b}</span>
      </div>
      <span className="shrink-0 text-[10px] text-muted-foreground" aria-hidden>
        →
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div
          className={cn(
            "h-2 rounded-sm",
            changed ? (up ? "bg-emerald-500/70" : "bg-amber-500/70") : "bg-primary/40",
          )}
          style={{ width: widthFor(a) }}
          aria-hidden
        />
        <span
          className={cn(
            "w-7 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums",
            changed ? (up ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400") : "text-foreground",
          )}
        >
          {a}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

type CardStatus = "pending" | "accepting" | "accepted" | "discarding" | "discarded";

export function PeriodObjectiveProposalCard({ output }: PeriodObjectiveProposalCardProps) {
  const [status, setStatus] = React.useState<CardStatus>("pending");

  const zones = React.useMemo(() => {
    const keys = new Set([
      ...Object.keys(output.preview.zone_before),
      ...Object.keys(output.preview.zone_after),
    ]);
    return [...keys].sort();
  }, [output.preview]);

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      const result = await acceptPeriodObjective({
        objectiveId: output.objective_id,
        periodizationId: output.plan_id,
      });
      if (result.ok) {
        if (result.microcyclesLocked && result.microcyclesLocked > 0) {
          toast.success(
            `Objetivo aplicado (${result.microcyclesLocked} semana(s) con edición manual se conservaron sin tocar).`,
          );
        } else {
          toast.success("Objetivo de periodo aplicado.");
        }
        setStatus("accepted");
      } else {
        toast.error(result.error);
        setStatus("pending");
      }
    })();
  }, [output]);

  const onDiscard = React.useCallback(() => {
    setStatus("discarding");
    void (async () => {
      const result = await discardPeriodObjective({
        objectiveId: output.objective_id,
        periodizationId: output.plan_id,
      });
      if (result.ok) {
        setStatus("discarded");
      } else {
        toast.error(result.error);
        setStatus("pending");
      }
    })();
  }, [output]);

  if (status === "discarded") {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
        <X className="size-3.5" aria-hidden />
        Objetivo de periodo descartado. El texto queda guardado como nota.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            {DISCIPLINE_LABEL[output.discipline] ?? output.discipline} · sem {output.week_from}-{output.week_to}
          </span>
          <Badge variant="outline" className={cn("shrink-0 text-[10px]", CONFIDENCE_CLASS[output.confidence])}>
            {CONFIDENCE_LABEL[output.confidence] ?? output.confidence}
          </Badge>
        </div>
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Objetivo del periodo (mueve la foto vía IA)
        </span>
        <p className="text-xs italic text-foreground/80">&ldquo;{output.free_text}&rdquo;</p>
      </div>

      {/* Preview antes->después de zona (representativo, primera semana del tramo) */}
      <div className="flex flex-col gap-2 px-3">
        <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          <span className="w-7 shrink-0" aria-hidden />
          <span className="flex-1">Actual</span>
          <span className="w-3 shrink-0" aria-hidden />
          <span className="flex-1">Propuesto</span>
        </div>
        <div className="flex flex-col gap-1">
          {zones.map((zone) => (
            <ZoneDeltaRow
              key={zone}
              zone={zone}
              before={output.preview.zone_before[zone] ?? 0}
              after={output.preview.zone_after[zone] ?? 0}
            />
          ))}
        </div>
        <span className="text-[11px] text-muted-foreground">
          {output.preview.weeks_affected} semana(s) afectadas
          {output.volume_delta_pct !== 0
            ? ` · volumen ${output.volume_delta_pct > 0 ? "+" : ""}${output.volume_delta_pct}%`
            : ""}
        </span>
      </div>

      {/* Rationale */}
      {output.rationale ? (
        <p className="mx-3 rounded bg-muted px-2.5 py-1.5 text-xs italic text-muted-foreground">
          {output.rationale}
        </p>
      ) : null}

      {/* Caveats */}
      {output.caveats && output.caveats.length > 0 ? (
        <div className="mx-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-300">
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
          <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
          Objetivo aplicado. La foto se ha actualizado.
        </div>
      ) : (
        <div className="flex justify-end gap-2 border-t border-border/60 p-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={status === "accepting" || status === "discarding"}
            onClick={onDiscard}
          >
            {status === "discarding" ? <Loader2 className="animate-spin" aria-hidden /> : <X aria-hidden />}
            Descartar
          </Button>
          <Button size="sm" disabled={status === "accepting" || status === "discarding"} onClick={onAccept}>
            {status === "accepting" ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
            Aceptar
          </Button>
        </div>
      )}
    </div>
  );
}
