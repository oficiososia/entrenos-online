"use client";

import * as React from "react";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { upsertPlanVolume } from "@/app/(app)/periodization/[id]/foto-actions";

/* -------------------------------------------------------------------------- */
/* Tipos — espejan el output de la tool adjust_plan_volume (lib/ai/tools)     */
/* -------------------------------------------------------------------------- */

export interface AdjustPlanVolumeChange {
  disciplineCode: string;
  before_sessions: number | null;
  after_sessions: number | null;
  before_duration_s: number | null;
  after_duration_s: number | null;
  eco_before: number | null;
  eco_after: number | null;
  delta_eco: number | null;
}

export interface AdjustPlanVolumeProposedMicro {
  microcycleId: string;
  week_start: string;
  changes: AdjustPlanVolumeChange[];
  total_before_s: number;
  total_after_s: number;
  out_of_range: boolean;
  range_note: string | null;
}

export interface AdjustPlanVolumeOutput {
  periodization_id: string;
  kind: "adjust_plan_volume";
  proposed: AdjustPlanVolumeProposedMicro[];
  changes_requested: Array<{
    disciplineCode: string;
    planned_sessions_count?: number | null;
    planned_duration_s?: number | null;
  }>;
  microcycles_affected: number;
  summary: string;
  impact: string;
  rationale: string;
  out_of_range_weeks: string[];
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

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

type CardStatus = "pending" | "accepting" | "accepted" | "discarded";

export function AdjustPlanVolumeCard({
  output,
}: {
  output: AdjustPlanVolumeOutput;
}) {
  const [status, setStatus] = React.useState<CardStatus>("pending");

  const hasOutOfRange = output.out_of_range_weeks.length > 0;

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      // Persistir cada cambio por (microcycleId, disciplineCode).
      //
      // SOLO viajan sesiones y horas: esta propuesta no habla de km ni de
      // notas, así que no los manda. Antes iban `planned_distance_m: null` y
      // `notes: null` fijos y, como el action hace upsert de la fila, aceptar
      // BORRABA los km y la nota de cada semana tocada (ver el docblock de
      // `planVolumePayloadSchema`: ausente = no lo toques, null = bórralo).
      let applied = 0;
      const failures: string[] = [];
      for (const micro of output.proposed) {
        for (const change of micro.changes) {
          const result = await upsertPlanVolume({
            microcycleId: micro.microcycleId,
            disciplineCode: change.disciplineCode,
            payload: {
              planned_sessions_count:
                change.after_sessions ?? change.before_sessions ?? null,
              planned_duration_s:
                change.after_duration_s ?? change.before_duration_s ?? null,
            },
          });
          if (result.ok) applied += 1;
          else {
            failures.push(
              `${change.disciplineCode} (sem. ${micro.week_start}): ${result.error}`,
            );
          }
        }
      }

      // NO se aborta a la primera que falla: abortar dejaba media propuesta
      // escrita sin decir dónde se había quedado. Se intentan todas, y lo que
      // falló se nombra. Reintentar es seguro — los valores son ABSOLUTOS (el
      // "después" de la propuesta), no incrementos, así que volver a pulsar
      // «Aceptar» reescribe lo mismo en lo que ya se aplicó.
      if (failures.length > 0) {
        toast.error(
          `${applied} de ${applied + failures.length} cambios aplicados. Falló: ${failures[0]}${
            failures.length > 1 ? ` (y ${failures.length - 1} más)` : ""
          }. Puedes volver a pulsar «Aceptar» para reintentar los que faltan.`,
        );
        setStatus("pending");
        return;
      }
      toast.success("Volumen actualizado en la foto.");
      setStatus("accepted");
    })();
  }, [output]);

  const onDiscard = React.useCallback(() => {
    setStatus("discarded");
  }, []);

  if (status === "discarded") {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
        <X className="size-3.5" aria-hidden />
        Propuesta de volumen descartada.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            Ajuste de volumen
          </span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {output.microcycles_affected}{" "}
            {output.microcycles_affected === 1 ? "microciclo" : "microciclos"}
          </span>
        </div>
        {output.summary ? (
          <span className="text-xs text-muted-foreground">
            {output.summary}
          </span>
        ) : null}
      </div>

      {/* Tabla de cambios por microciclo */}
      <div className="flex flex-col gap-3 px-3">
        {output.proposed.map((micro) => (
          <div key={micro.microcycleId} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                Semana {micro.week_start}
              </span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {fmtSeconds(micro.total_before_s)} → {fmtSeconds(micro.total_after_s)}
              </span>
            </div>
            {micro.changes.map((change) => (
              <div
                key={change.disciplineCode}
                className="flex items-center gap-2 text-xs"
              >
                {isDisciplineCode(change.disciplineCode) ? (
                  <DisciplineBadge
                    code={change.disciplineCode}
                    size="sm"
                    className="shrink-0"
                  />
                ) : (
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {change.disciplineCode}
                  </span>
                )}
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-muted-foreground">
                  {change.after_sessions !== null &&
                  change.after_sessions !== change.before_sessions ? (
                    <span>
                      sesiones:{" "}
                      <span className="font-mono tabular-nums text-foreground">
                        {change.before_sessions ?? "?"} →{" "}
                        {change.after_sessions}
                      </span>
                    </span>
                  ) : null}
                  {change.after_duration_s !== null &&
                  change.after_duration_s !== change.before_duration_s ? (
                    <span>
                      tiempo:{" "}
                      <span className="font-mono tabular-nums text-foreground">
                        {fmtSeconds(change.before_duration_s)} →{" "}
                        {fmtSeconds(change.after_duration_s)}
                      </span>
                    </span>
                  ) : null}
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
            ))}
            {micro.out_of_range && micro.range_note ? (
              <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-xs leading-snug text-amber-700 dark:text-amber-300">
                {micro.range_note}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {/* Impacto global */}
      {output.impact ? (
        <p className="mx-3 font-mono text-xs tabular-nums text-muted-foreground">
          {output.impact}
        </p>
      ) : null}

      {/* Rationale */}
      {output.rationale ? (
        <p className="mx-3 rounded bg-muted px-2.5 py-1.5 text-xs italic text-muted-foreground">
          {output.rationale}
        </p>
      ) : null}

      {/* Aviso de rango */}
      {hasOutOfRange ? (
        <div className="mx-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {output.out_of_range_weeks.length} semana(s) quedan fuera del rango
            de horas del atleta. Revisa antes de aceptar.
          </span>
        </div>
      ) : null}

      {/* Acciones */}
      {status === "accepted" ? (
        <div className="flex items-center gap-1.5 border-t border-border/60 p-3 text-xs text-foreground">
          <CheckCircle2
            className="size-3.5 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          Volumen aplicado. La foto se ha actualizado.
        </div>
      ) : (
        <div className="flex justify-end gap-2 border-t border-border/60 p-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={status === "accepting"}
            onClick={onDiscard}
          >
            <X aria-hidden />
            Descartar
          </Button>
          <Button
            size="sm"
            disabled={status === "accepting"}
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
