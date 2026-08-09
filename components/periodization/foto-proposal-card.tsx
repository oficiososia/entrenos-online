"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { upsertMicrocycleZoneTargets } from "@/app/(app)/periodization/[id]/foto-actions";

/* -------------------------------------------------------------------------- */
/* Types — espejan el output de la tool shape_foto_distribution (lib/ai/tools) */
/* -------------------------------------------------------------------------- */

/** Una propuesta de targets por microciclo (clave = código de zona Z1..Z8). */
export interface FotoProposedMicrocycle {
  microcycleId: string;
  targets: Record<string, number>;
}

/** Output exacto de `shape_foto_distribution` cuando NO hay error. */
export interface FotoProposalOutput {
  periodization_id: string;
  level: "macro" | "meso";
  phase: "base" | "build" | "peak" | "race" | null;
  operation: string;
  proposed: FotoProposedMicrocycle[];
  microcycles_affected: number;
  /** Resumen legible "fase: Z1 18->24, Z2 52->58 | otra: ...". */
  summary: string;
  rationale: string;
  caveats: string[];
}

interface FotoProposalCardProps {
  output: FotoProposalOutput;
}

/* -------------------------------------------------------------------------- */
/* Etiquetas legibles                                                          */
/* -------------------------------------------------------------------------- */

const OPERATION_LABEL: Record<string, string> = {
  invert: "Periodización inversa",
  polarize: "Más polarizado",
  pyramidalize: "Más piramidal",
  emphasize_threshold: "Énfasis en umbral",
  more_base_volume: "Más volumen base",
  reduce_peak_intensity: "Menos intensidad alta",
  custom: "Ajuste a medida",
};

function operationLabel(op: string): string {
  return OPERATION_LABEL[op] ?? op.replace(/_/g, " ");
}

const ALL_ZONES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

function isZoneCode(code: string): code is ZoneCode {
  return (ALL_ZONES as string[]).includes(code);
}

/* -------------------------------------------------------------------------- */
/* Parseo del summary en filas estructuradas antes->después                    */
/* -------------------------------------------------------------------------- */

/** Un cambio de una zona dentro de una fase. */
interface ZoneDelta {
  zone: ZoneCode;
  before: number;
  after: number;
}

interface PhaseSummary {
  /** Etiqueta legible de la fase tal cual la emite la tool (ej. "base"). */
  label: string;
  deltas: ZoneDelta[];
}

/**
 * Parsea el string `summary` de la tool, con forma:
 *   "base: Z1 18->24, Z2 52->58, Z4 20->12 | construccion: Z1 10->14, ..."
 * Cada zona aparece como "Z1 18->24" (cambio) o "Z1 24" (sin cambio).
 * Devuelve filas estructuradas para una tabla compacta antes->después.
 */
function parseSummary(summary: string): PhaseSummary[] {
  if (!summary || summary.trim().length === 0) return [];
  const phases: PhaseSummary[] = [];
  for (const segment of summary.split("|")) {
    const colonIdx = segment.indexOf(":");
    if (colonIdx === -1) continue;
    const label = segment.slice(0, colonIdx).trim();
    const body = segment.slice(colonIdx + 1).trim();
    if (label.length === 0 || body.length === 0) continue;

    const deltas: ZoneDelta[] = [];
    for (const token of body.split(",")) {
      const m = token.trim().match(/^(Z[1-8])\s+(\d+)(?:->(\d+))?$/u);
      if (!m) continue;
      const zone = m[1] as ZoneCode;
      const before = Number(m[2]);
      const after = m[3] != null ? Number(m[3]) : before;
      deltas.push({ zone, before, after });
    }
    if (deltas.length > 0) phases.push({ label, deltas });
  }
  return phases;
}

/* -------------------------------------------------------------------------- */
/* Barra antes->después de una zona                                            */
/* -------------------------------------------------------------------------- */

function ZoneDeltaRow({ delta }: { delta: ZoneDelta }) {
  const changed = delta.before !== delta.after;
  const up = delta.after > delta.before;
  // El máximo de la barra es 100 (los % suman 100 dentro de cada fase). Para
  // que las barras pequeñas sean visibles damos un mínimo perceptible.
  const widthFor = (v: number) => `${Math.max(v > 0 ? 3 : 0, v)}%`;

  return (
    <div className="flex items-center gap-2">
      {isZoneCode(delta.zone) ? (
        <ZoneBadge code={delta.zone} size="sm" className="shrink-0" />
      ) : (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
          {delta.zone}
        </span>
      )}
      {/* Antes */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div
          className="h-2 rounded-sm bg-muted-foreground/30"
          style={{ width: widthFor(delta.before) }}
          aria-hidden
        />
        <span className="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
          {delta.before}
        </span>
      </div>
      <span
        className="shrink-0 text-[10px] text-muted-foreground"
        aria-hidden
      >
        →
      </span>
      {/* Después */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div
          className={cn(
            "h-2 rounded-sm",
            changed
              ? up
                ? "bg-emerald-500/70"
                : "bg-amber-500/70"
              : "bg-primary/40",
          )}
          style={{ width: widthFor(delta.after) }}
          aria-hidden
        />
        <span
          className={cn(
            "w-7 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums",
            changed
              ? up
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-amber-600 dark:text-amber-400"
              : "text-foreground",
          )}
        >
          {delta.after}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

type CardStatus = "pending" | "accepting" | "accepted" | "discarded";

export function FotoProposalCard({ output }: FotoProposalCardProps) {
  const router = useRouter();
  const [status, setStatus] = React.useState<CardStatus>("pending");

  const phases = React.useMemo(() => parseSummary(output.summary), [output.summary]);

  const scopeLabel =
    output.level === "macro"
      ? "macro (todas las fases)"
      : output.phase
        ? `fase ${output.phase}`
        : "una fase";

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      const result = await upsertMicrocycleZoneTargets({
        periodizationId: output.periodization_id,
        updates: output.proposed.map((p) => ({
          microcycleId: p.microcycleId,
          targets: p.targets,
        })),
        reason: output.rationale,
      });
      if (result.ok) {
        toast.success("Distribución de zonas aplicada a la foto.");
        setStatus("accepted");
        router.refresh();
      } else {
        toast.error(result.error);
        setStatus("pending");
      }
    })();
  }, [output, router]);

  const onDiscard = React.useCallback(() => {
    setStatus("discarded");
  }, []);

  if (status === "discarded") {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
        <X className="size-3.5" aria-hidden />
        Propuesta de distribución descartada.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            {operationLabel(output.operation)}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {output.microcycles_affected}{" "}
            {output.microcycles_affected === 1 ? "microciclo" : "microciclos"}
          </span>
        </div>
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Nueva distribución de zonas · {scopeLabel}
        </span>
      </div>

      {/* Preview antes->después por fase */}
      {phases.length > 0 ? (
        <div className="flex flex-col gap-3 px-3">
          {/* Cabecera antes / después */}
          <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            <span className="w-7 shrink-0" aria-hidden />
            <span className="flex-1">Actual</span>
            <span className="w-3 shrink-0" aria-hidden />
            <span className="flex-1">Propuesto</span>
          </div>
          {phases.map((phase) => (
            <div key={phase.label} className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold capitalize text-foreground">
                {phase.label}
              </span>
              <div className="flex flex-col gap-1">
                {phase.deltas.map((delta) => (
                  <ZoneDeltaRow key={delta.zone} delta={delta} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="px-3 text-xs text-muted-foreground">
          {output.summary || "Sin cambios apreciables por fase."}
        </p>
      )}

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
          Distribución aplicada. La foto se ha actualizado.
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
