"use client";

import * as React from "react";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { applyGlobalVolumeAdjustment } from "@/app/(app)/periodization/[id]/foto-actions";

/* -------------------------------------------------------------------------- */
/* Tipos - espejan el output de la tool adjust_global_volume (lib/ai/tools)   */
/* -------------------------------------------------------------------------- */

export interface GlobalVolumeChange {
  disciplineCode: string;
  before_duration_s: number | null;
  after_duration_s: number | null;
  before_sessions: number | null;
  eco_before: number | null;
  eco_after: number | null;
  delta_eco: number | null;
}

export interface GlobalVolumeProposedMicro {
  microcycleId: string;
  week_start: string;
  changes: GlobalVolumeChange[];
  total_before_s: number;
  total_after_s: number;
  skipped: boolean;
  skipped_reason?: "manual_override" | "no_volume";
}

export interface GlobalVolumeAdjustOutput {
  periodization_id: string;
  kind: "adjust_global_volume";
  scope: "remaining_weeks" | "phase" | "date_range";
  phase: string | null;
  date_range: { from?: string; to?: string } | null;
  discipline_code: string | null;
  delta_pct_requested: number;
  delta_pct_applied: number;
  clipped: boolean;
  proposed: GlobalVolumeProposedMicro[];
  weeks_affected: number;
  weeks_locked: number;
  summary: string;
  impact: string;
  rationale: string;
  caveats: string[];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function fmtSeconds(s: number | null): string {
  if (s == null || s <= 0) return "0 min";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

function signStr(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

type DisciplineCode = "natacion" | "ciclismo" | "carrera";

function isDisciplineCode(code: string): code is DisciplineCode {
  return code === "natacion" || code === "ciclismo" || code === "carrera";
}

const SCOPE_LABEL: Record<GlobalVolumeAdjustOutput["scope"], string> = {
  remaining_weeks: "semanas restantes",
  phase: "fase",
  date_range: "rango de fechas",
};

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

type CardStatus = "pending" | "accepting" | "accepted" | "discarded";

export function GlobalVolumeAdjustCard({ output }: { output: GlobalVolumeAdjustOutput }) {
  const [status, setStatus] = React.useState<CardStatus>("pending");

  const activeMicros = output.proposed.filter((m) => !m.skipped && m.changes.length > 0);

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      const changes = activeMicros.flatMap((micro) =>
        micro.changes
          .filter((c) => c.after_duration_s !== null)
          .map((c) => ({
            microcycleId: micro.microcycleId,
            disciplineCode: c.disciplineCode,
            planned_duration_s: c.after_duration_s as number,
          })),
      );
      if (changes.length === 0) {
        toast.error("No hay cambios que aplicar.");
        setStatus("pending");
        return;
      }
      const result = await applyGlobalVolumeAdjustment({
        periodizationId: output.periodization_id,
        changes,
      });
      if (result.ok) {
        toast.success(`Volumen global actualizado en ${activeMicros.length} semana(s).`);
        setStatus("accepted");
      } else {
        toast.error(result.error);
        setStatus("pending");
      }
    })();
  }, [output, activeMicros]);

  const onDiscard = React.useCallback(() => {
    setStatus("discarded");
  }, []);

  if (status === "discarded") {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
        <X className="size-3.5" aria-hidden />
        Propuesta de volumen global descartada.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">Ajuste de volumen global</span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {output.weeks_affected} {output.weeks_affected === 1 ? "semana" : "semanas"}
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground">
          {output.discipline_code ? (
            <DisciplineBadge
              code={isDisciplineCode(output.discipline_code) ? output.discipline_code : "natacion"}
              size="sm"
              className="mr-1 inline-flex align-middle"
            />
          ) : null}
          {SCOPE_LABEL[output.scope]}
          {output.phase ? ` (${output.phase})` : ""}
          {output.date_range?.from ? ` (${output.date_range.from} → ${output.date_range.to})` : ""} ·{" "}
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              output.delta_pct_applied >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-amber-600 dark:text-amber-400",
            )}
          >
            {signStr(output.delta_pct_applied)}%
          </span>
          {output.clipped ? (
            <span className="ml-1 text-amber-600 dark:text-amber-400">
              (limitado desde {signStr(output.delta_pct_requested)}%)
            </span>
          ) : null}
        </span>
      </div>

      {/* Tabla de cambios por microciclo */}
      <div className="flex flex-col gap-3 px-3">
        {output.proposed.map((micro) => (
          <div key={micro.microcycleId} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-foreground">Semana {micro.week_start}</span>
              {micro.skipped ? (
                <span className="text-[10px] text-muted-foreground">
                  {micro.skipped_reason === "manual_override"
                    ? "edición manual (sin tocar)"
                    : "sin volumen planificado"}
                </span>
              ) : (
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                  {fmtSeconds(micro.total_before_s)} → {fmtSeconds(micro.total_after_s)}
                </span>
              )}
            </div>
            {!micro.skipped
              ? micro.changes.map((change) => (
                  <div key={change.disciplineCode} className="flex items-center gap-2 text-[11px]">
                    {isDisciplineCode(change.disciplineCode) ? (
                      <DisciplineBadge code={change.disciplineCode} size="sm" className="shrink-0" />
                    ) : (
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {change.disciplineCode}
                      </span>
                    )}
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-muted-foreground">
                      <span>
                        tiempo:{" "}
                        <span className="font-mono tabular-nums text-foreground">
                          {fmtSeconds(change.before_duration_s)} → {fmtSeconds(change.after_duration_s)}
                        </span>
                      </span>
                      {change.delta_eco !== null && change.delta_eco !== 0 ? (
                        <span
                          className={cn(
                            "font-mono tabular-nums",
                            change.delta_eco > 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400",
                          )}
                        >
                          ECO {signStr(change.delta_eco)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))
              : null}
          </div>
        ))}
      </div>

      {/* Impacto global */}
      {output.impact ? (
        <p className="mx-3 font-mono text-[11px] tabular-nums text-muted-foreground">{output.impact}</p>
      ) : null}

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
          Volumen global aplicado. La foto se ha actualizado.
        </div>
      ) : (
        <div className="flex justify-end gap-2 border-t border-border/60 p-3">
          <Button variant="ghost" size="sm" disabled={status === "accepting"} onClick={onDiscard}>
            <X aria-hidden />
            Descartar
          </Button>
          <Button size="sm" disabled={status === "accepting"} onClick={onAccept}>
            {status === "accepting" ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
            Aceptar
          </Button>
        </div>
      )}
    </div>
  );
}
