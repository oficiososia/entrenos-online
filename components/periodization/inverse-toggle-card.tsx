"use client";

import * as React from "react";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { setPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";

/* -------------------------------------------------------------------------- */
/* Types - espejan el output de la tool set_inverse (lib/ai/tools)            */
/* -------------------------------------------------------------------------- */

export interface InverseProposedMicrocycle {
  microcycleId: string;
  targets: Record<string, number>;
}

export interface InverseToggleOutput {
  periodization_id: string;
  kind: "set_inverse";
  enabled: boolean;
  currently_active: boolean;
  proposed: InverseProposedMicrocycle[];
  microcycles_affected: number;
  /** Resumen legible "fase: Z1 18->24, Z2 52->58 | otra: ...". */
  summary: string;
  rationale: string;
  caveats: string[];
}

interface InverseToggleCardProps {
  output: InverseToggleOutput;
}

/* -------------------------------------------------------------------------- */
/* Parseo del summary (mismo formato que shape_foto_distribution)             */
/* -------------------------------------------------------------------------- */

const ALL_ZONES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

function isZoneCode(code: string): code is ZoneCode {
  return (ALL_ZONES as string[]).includes(code);
}

interface ZoneDelta {
  zone: ZoneCode;
  before: number;
  after: number;
}

interface PhaseSummary {
  label: string;
  deltas: ZoneDelta[];
}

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

function ZoneDeltaRow({ delta }: { delta: ZoneDelta }) {
  const changed = delta.before !== delta.after;
  const up = delta.after > delta.before;
  const widthFor = (v: number) => `${Math.max(v > 0 ? 3 : 0, v)}%`;

  return (
    <div className="flex items-center gap-2">
      {isZoneCode(delta.zone) ? (
        <ZoneBadge code={delta.zone} size="sm" className="shrink-0" />
      ) : (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{delta.zone}</span>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div className="h-2 rounded-sm bg-muted-foreground/30" style={{ width: widthFor(delta.before) }} aria-hidden />
        <span className="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
          {delta.before}
        </span>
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
          style={{ width: widthFor(delta.after) }}
          aria-hidden
        />
        <span
          className={cn(
            "w-7 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums",
            changed ? (up ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400") : "text-foreground",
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

export function InverseToggleCard({ output }: InverseToggleCardProps) {
  const [status, setStatus] = React.useState<CardStatus>("pending");

  const phases = React.useMemo(() => parseSummary(output.summary), [output.summary]);

  const onAccept = React.useCallback(() => {
    setStatus("accepting");
    void (async () => {
      const result = await setPeriodizationInverse({
        periodizationId: output.periodization_id,
        enabled: output.enabled,
        proposed: output.proposed,
      });
      if (result.ok) {
        toast.success(
          output.enabled
            ? "Periodización inversa activada. La foto se ha actualizado."
            : "Periodización inversa desactivada. La foto se ha actualizado.",
        );
        setStatus("accepted");
      } else {
        toast.error(result.error);
        setStatus("pending");
      }
    })();
  }, [output]);

  const onDiscard = React.useCallback(() => {
    setStatus("discarded");
  }, []);

  if (status === "discarded") {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
        <X className="size-3.5" aria-hidden />
        Cambio de periodización inversa descartado.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card text-card-foreground">
      {/* Header */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">
            {output.enabled ? "Activar periodización inversa" : "Desactivar periodización inversa"}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {output.microcycles_affected}{" "}
            {output.microcycles_affected === 1 ? "microciclo" : "microciclos"}
          </span>
        </div>
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Invierte el arco de intensidad entre fases · confirmación explícita requerida
        </span>
      </div>

      {/* Preview antes->después por fase */}
      {phases.length > 0 ? (
        <div className="flex flex-col gap-3 px-3">
          <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            <span className="w-7 shrink-0" aria-hidden />
            <span className="flex-1">Actual</span>
            <span className="w-3 shrink-0" aria-hidden />
            <span className="flex-1">Propuesto</span>
          </div>
          {phases.map((phase) => (
            <div key={phase.label} className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold capitalize text-foreground">{phase.label}</span>
              <div className="flex flex-col gap-1">
                {phase.deltas.map((delta) => (
                  <ZoneDeltaRow key={delta.zone} delta={delta} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="px-3 text-xs text-muted-foreground">{output.summary || "Sin cambios apreciables por fase."}</p>
      )}

      {/* Rationale */}
      {output.rationale ? (
        <p className="mx-3 rounded bg-muted px-2.5 py-1.5 text-xs italic text-muted-foreground">{output.rationale}</p>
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
          {output.enabled ? "Periodización inversa activada." : "Periodización inversa desactivada."}
        </div>
      ) : (
        <div className="flex justify-end gap-2 border-t border-border/60 p-3">
          <Button variant="ghost" size="sm" disabled={status === "accepting"} onClick={onDiscard}>
            <X aria-hidden />
            Descartar
          </Button>
          <Button size="sm" disabled={status === "accepting"} onClick={onAccept}>
            {status === "accepting" ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
            Confirmar
          </Button>
        </div>
      )}
    </div>
  );
}
