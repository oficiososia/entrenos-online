"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { formatRelative } from "@/components/athletes/field-origin-badge";
import {
  adoptThresholdProposal,
  discardThresholdProposal,
} from "@/app/(app)/athletes/actions";
import type { ThresholdProposalNotice } from "@/lib/athletes/threshold-proposals";
import { avisarUmbralGuardado } from "@/components/athletes/athlete-thresholds-card";

/**
 * Avisos de PROPUESTA de umbral del atleta (Riesgo #1 atleta→coach).
 *
 * El atleta se remidió en SU app y propuso un umbral nuevo. MANDA EL
 * ENTRENADOR: aquí solo se muestra la propuesta y él decide. Adoptar escribe
 * `athlete_thresholds` por el camino de siempre (`upsertAthleteThreshold` vía
 * `adoptThresholdProposal`) y `threshold-sync.ts` hace el espejo hacia abajo;
 * descartar solo cierra el aviso.
 *
 * Las `notices` ya vienen resueltas a algo pintable desde el server
 * (`buildProposalNotices`, `lib/athletes/threshold-proposals.ts`): valores
 * formateados, dirección y valor canónico actual. Este componente no calcula
 * nada de umbrales — solo pinta y dispara las acciones.
 */
export function AthleteThresholdProposalsCard({
  athleteId,
  notices,
}: {
  athleteId: string;
  notices: ThresholdProposalNotice[];
}) {
  if (notices.length === 0) return null;

  return (
    <div
      data-testid="threshold-proposals"
      className="flex flex-col gap-2 rounded-lg border border-amber-300/60 bg-amber-50/60 p-3 dark:border-amber-500/30 dark:bg-amber-500/5"
    >
      <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
        El atleta actualizó sus umbrales en su app. Revisa si los adoptas para
        tus zonas Z1-Z8.
      </p>
      <div className="flex flex-col divide-y divide-amber-300/40 dark:divide-amber-500/20">
        {notices.map((notice) => (
          <ProposalRow
            key={notice.disciplineId}
            athleteId={athleteId}
            notice={notice}
          />
        ))}
      </div>
    </div>
  );
}

function DirectionIcon({
  direction,
}: {
  direction: ThresholdProposalNotice["direction"];
}) {
  // "faster" (menos seg) y "up" (más W/kg) = mejora → flecha arriba.
  if (direction === "faster" || direction === "up") {
    return (
      <ArrowUpRight
        className="size-3.5 text-emerald-600 dark:text-emerald-400"
        aria-hidden="true"
      />
    );
  }
  if (direction === "slower" || direction === "down") {
    return (
      <ArrowDownRight
        className="size-3.5 text-muted-foreground"
        aria-hidden="true"
      />
    );
  }
  return null;
}

function ProposalRow({
  athleteId,
  notice,
}: {
  athleteId: string;
  notice: ThresholdProposalNotice;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<null | "adopt" | "discard">(null);

  async function handleAdopt() {
    if (busy) return;
    setBusy("adopt");
    try {
      const res = await adoptThresholdProposal({
        athleteId,
        disciplineId: notice.disciplineId,
        proposedPaceSeconds: notice.proposedPaceSeconds,
        proposedCyclingDecimal: notice.proposedCyclingDecimal,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      avisarUmbralGuardado(res.data?.tss);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleDiscard() {
    if (busy) return;
    setBusy("discard");
    try {
      const res = await discardThresholdProposal({
        athleteId,
        disciplineId: notice.disciplineId,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const tss = res.data?.tss ?? null;
      if (tss == null) {
        toast.success("Propuesta descartada.");
      } else if (tss.estado === "recalculado" && tss.bloqueadas === 0) {
        toast.success(
          `Propuesta descartada. El TSS vuelve a tu umbral (${tss.actualizadas} actividades recalculadas).`,
        );
      } else {
        toast.warning(
          "Propuesta descartada, pero el TSS no se ha podido recalcular entero. Pulsa «Recalcular TSS».",
        );
      }
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 first:pt-0 last:pb-0">
      <DisciplineBadge code={notice.code} size="sm" />

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1 text-sm text-foreground">
          <span className="font-mono tabular-nums">{notice.proposedLabel}</span>
          <DirectionIcon direction={notice.direction} />
          {notice.currentLabel ? (
            <span className="text-xs text-muted-foreground">
              (tuyo ahora: {notice.currentLabel})
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              (no tenías umbral propio)
            </span>
          )}
        </span>
        <span className="text-[10px] text-muted-foreground">
          Propuesto {formatRelative(notice.proposedAt)}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="default"
          onClick={() => void handleAdopt()}
          disabled={busy !== null}
        >
          {busy === "adopt" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-3.5" aria-hidden="true" />
          )}
          Adoptar
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => void handleDiscard()}
          disabled={busy !== null}
          aria-label="Descartar propuesta"
        >
          {busy === "discard" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <X className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>
    </div>
  );
}
