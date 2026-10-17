"use client";

import * as React from "react";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { upsertMicrocycleType } from "@/app/(app)/periodization/[id]/foto-actions";

/* -------------------------------------------------------------------------- */
/* Tipos — espejan el output de la tool adjust_microcycle_load (lib/ai/tools) */
/* -------------------------------------------------------------------------- */

export interface AdjustMicrocycleLoadProposedMicro {
  microcycleId: string;
  week_start: string;
  before_type: string | null;
  after_type: string;
  before_factor: number;
  after_factor: number;
  before_tss: number | null;
  after_tss_estimated: number | null;
  before_hours_s: number | null;
  after_hours_s_estimated: number | null;
}

export interface AdjustMicrocycleLoadOutput {
  periodization_id: string;
  kind: "adjust_microcycle_load";
  new_type: string;
  new_type_label: string;
  new_factor: number;
  proposed: AdjustMicrocycleLoadProposedMicro[];
  microcycles_affected: number;
  summary: string;
  rationale: string;
  caveats: string[];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function fmtSeconds(s: number | null): string {
  if (s == null || s <= 0) return "?";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

type ValidMicrocycleType =
  | "AJUSTE"
  | "CARGA"
  | "REC"
  | "IMPACTO"
  | "RECU"
  | null;

function isValidMicrocycleType(t: string): t is Exclude<ValidMicrocycleType, null> {
  return ["AJUSTE", "CARGA", "REC", "IMPACTO", "RECU"].includes(t);
}

const TYPE_COLOR: Record<string, string> = {
  AJUSTE: "text-amber-600 dark:text-amber-400",
  CARGA: "text-foreground",
  REC: "text-blue-600 dark:text-blue-400",
  RECU: "text-blue-600 dark:text-blue-400",
  IMPACTO: "text-rose-600 dark:text-rose-400",
  ENTRADA: "text-foreground",
};

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

type CardStatus = "pending" | "accepting" | "accepted" | "discarded";

export function AdjustMicrocycleLoadCard({
  output,
}: {
  output: AdjustMicrocycleLoadOutput;
}) {
  const [status, setStatus] = React.useState<CardStatus>("pending");

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      let applied = 0;
      const failures: string[] = [];
      for (const micro of output.proposed) {
        // Un tipo que no reconocemos NO se convierte en `null`: `null` es
        // "quita el tipo de esta semana", y aceptar una propuesta con un tipo
        // raro acababa BORRANDO el tipo que la semana ya tenía, en silencio.
        // Se rechaza esa fila y se dice cuál era.
        if (!isValidMicrocycleType(micro.after_type)) {
          failures.push(
            `semana ${micro.week_start}: tipo «${micro.after_type}» no reconocido`,
          );
          continue;
        }
        const result = await upsertMicrocycleType({
          microcycleId: micro.microcycleId,
          type: micro.after_type,
        });
        if (result.ok) applied += 1;
        else failures.push(`semana ${micro.week_start}: ${result.error}`);
      }

      // Se intentan TODAS antes de rendirse (abortar a la primera dejaba parte
      // del lote escrito sin decir dónde). Reintentar es seguro: el tipo es un
      // valor absoluto, no un incremento.
      if (failures.length > 0) {
        toast.error(
          `${applied} de ${output.proposed.length} semanas aplicadas. Falló: ${failures[0]}${
            failures.length > 1 ? ` (y ${failures.length - 1} más)` : ""
          }.`,
        );
        setStatus("pending");
        return;
      }
      toast.success("Tipo de microciclo actualizado.");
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
        Propuesta de tipo de microciclo descartada.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            Cambio de tipo de microciclo
          </span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {output.microcycles_affected}{" "}
            {output.microcycles_affected === 1 ? "microciclo" : "microciclos"}
          </span>
        </div>
        <span className="text-xs text-muted-foreground">
          Nuevo tipo:{" "}
          <span
            className={`font-semibold ${TYPE_COLOR[output.new_type] ?? "text-foreground"}`}
          >
            {output.new_type_label}
          </span>
        </span>
      </div>

      {/* Tabla de cambios por microciclo */}
      <div className="flex flex-col gap-2 px-3">
        {/* Cabecera */}
        <div className="grid grid-cols-4 gap-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <span>Semana</span>
          <span>Tipo</span>
          <span>TSS</span>
          <span>Horas</span>
        </div>
        {output.proposed.map((micro) => (
          <div
            key={micro.microcycleId}
            className="grid grid-cols-4 gap-1 text-xs"
          >
            <span className="font-mono tabular-nums text-muted-foreground">
              {micro.week_start}
            </span>
            <span>
              <span className="text-muted-foreground">
                {micro.before_type ?? "sin tipo"}
              </span>
              <span className="mx-1 text-muted-foreground" aria-hidden>
                →
              </span>
              <span
                className={`font-semibold ${TYPE_COLOR[micro.after_type] ?? "text-foreground"}`}
              >
                {micro.after_type}
              </span>
            </span>
            <span className="font-mono tabular-nums">
              {micro.before_tss ?? "?"}{" "}
              <span className="text-muted-foreground" aria-hidden>
                →
              </span>{" "}
              <span className="font-semibold text-foreground">
                {micro.after_tss_estimated ?? "?"}
              </span>
            </span>
            <span className="font-mono tabular-nums">
              {fmtSeconds(micro.before_hours_s)}{" "}
              <span className="text-muted-foreground" aria-hidden>
                →
              </span>{" "}
              <span className="font-semibold text-foreground">
                {fmtSeconds(micro.after_hours_s_estimated)}
              </span>
            </span>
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
          Tipo actualizado. La foto se ha actualizado.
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
