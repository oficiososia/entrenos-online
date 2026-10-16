"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { formatRelative } from "@/components/athletes/field-origin-badge";
import {
  adoptThresholdProposal,
  discardThresholdProposal,
} from "@/app/(app)/athletes/actions";
import type { ThresholdProposalNotice } from "@/lib/athletes/threshold-proposals";
import { avisarUmbralGuardado } from "@/components/athletes/umbral-guardado-aviso";
import {
  VigenteDesde,
  useVigenteDesde,
  vigenteDesdeParaGuardar,
} from "@/components/athletes/vigente-desde";

/**
 * PROPUESTA de umbral del atleta (Riesgo #1 atleta→coach), pintada DENTRO de la
 * fila de su disciplina en el panel de umbrales (`athlete-thresholds-card.tsx`).
 *
 * El atleta se remidió en SU app y propuso un umbral nuevo. MANDA EL
 * ENTRENADOR: aquí solo se muestra la propuesta y él decide. Adoptar escribe
 * `athlete_thresholds` por el camino de siempre (`upsertAthleteThreshold` vía
 * `adoptThresholdProposal`) y `threshold-sync.ts` hace el espejo hacia abajo;
 * descartar solo cierra el aviso.
 *
 * Las `notice` ya vienen resueltas a algo pintable desde el server
 * (`buildProposalNotices`, `lib/athletes/threshold-proposals.ts`): valores
 * formateados, dirección y valor canónico actual. Este componente no calcula
 * nada de umbrales — solo pinta y dispara las acciones.
 */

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

export function ProposalInline({
  athleteId,
  notice,
}: {
  athleteId: string;
  notice: ThresholdProposalNotice;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<null | "adopt" | "discard">(null);
  const { desde, setDesde } = useVigenteDesde();

  async function handleAdopt() {
    if (busy) return;
    setBusy("adopt");
    try {
      const res = await adoptThresholdProposal({
        athleteId,
        disciplineId: notice.disciplineId,
        proposedPaceSeconds: notice.proposedPaceSeconds,
        proposedCyclingDecimal: notice.proposedCyclingDecimal,
        vigenteDesde: vigenteDesdeParaGuardar(desde),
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
    <div
      data-testid="threshold-proposal"
      title={`Propuesto ${formatRelative(notice.proposedAt)}`}
      className="flex min-w-0 flex-wrap items-center gap-x-2 rounded-lg border border-amber-300/60 bg-amber-50/60 py-0.5 pr-0.5 pl-2 dark:border-amber-500/30 dark:bg-amber-500/5"
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-1 text-sm text-foreground">
        <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
          Propone
        </span>
        <span className="font-mono tabular-nums">{notice.proposedLabel}</span>
        <DirectionIcon direction={notice.direction} />
        {/* Sin `truncate`: en el iPad no hay hover que enseñe lo cortado, y
            lo que se cortaría es justo con qué se compara la propuesta. */}
        <span className="text-xs text-muted-foreground">
          {notice.currentLabel
            ? `(ahora ${notice.currentLabel})`
            : notice.levelLabel
              ? `(sin umbral propio · ${notice.levelLabel})`
              : "(sin umbral propio)"}
        </span>
      </span>

      <div className="flex shrink-0 items-center gap-0.5">
        <VigenteDesde
          id={`propuesta-${notice.disciplineId}-desde`}
          value={desde}
          onChange={setDesde}
        />
        <Button
          type="button"
          variant="default"
          onClick={() => void handleAdopt()}
          disabled={busy !== null}
          className="h-11 px-3"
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
          size="icon"
          variant="ghost"
          onClick={() => void handleDiscard()}
          disabled={busy !== null}
          aria-label="Descartar propuesta"
          className="size-11"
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
