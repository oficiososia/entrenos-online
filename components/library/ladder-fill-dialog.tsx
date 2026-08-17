"use client";

/**
 * LadderFillDialog — previsualización editable de la ESCALERA de peldaños de una
 * celda generada por IA (peldaño 1 = fraccionado/fácil → N = continuo/difícil).
 * Nada se escribe hasta "Aplicar".
 */

import * as React from "react";
import { Layers } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ZoneBadge } from "@/components/domain/zone-badge";
import type { ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";

export interface LadderFillProposal {
  zone: ZoneCode;
  objCode: string;
  objName: string;
  level: number;
  targetText: string;
  rationale: string;
  examplesUsed: number;
  peldanos: Array<{ peldano: number; text: string }>;
}

interface LadderFillDialogProps {
  proposal: LadderFillProposal;
  pending: boolean;
  onApply: (peldanos: Array<{ peldano: number; text: string }>) => void;
  onCancel: () => void;
}

export function LadderFillDialog({
  proposal,
  pending,
  onApply,
  onCancel,
}: LadderFillDialogProps) {
  const maxPeldano = Math.max(10, ...proposal.peldanos.map((p) => p.peldano));
  const steps = React.useMemo(
    () => Array.from({ length: maxPeldano }, (_, i) => i + 1),
    [maxPeldano],
  );

  const [texts, setTexts] = React.useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const n of Array.from({ length: maxPeldano }, (_, i) => i + 1)) {
      map[n] = proposal.peldanos.find((p) => p.peldano === n)?.text ?? "";
    }
    return map;
  });

  function apply() {
    const peldanos = steps
      .map((n) => ({ peldano: n, text: texts[n].trim() }))
      .filter((p) => p.text.length > 0);
    onApply(peldanos);
  }

  const filledCount = steps.filter((n) => texts[n]?.trim()).length;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            Generar peldaños con IA
          </DialogTitle>
          <DialogDescription>
            <span className="inline-flex items-center gap-1.5">
              <ZoneBadge code={proposal.zone} size="sm" />
              <LevelBadge n={proposal.level} size="sm" />
              {proposal.objName}
            </span>
            {" · "}
            Mismo volumen, del 1 (más fraccionado) al {maxPeldano} (continuo).
          </DialogDescription>
        </DialogHeader>

        {proposal.rationale ? (
          <p className="rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            {proposal.rationale}
            {/* El texto va en una sola expresión: partido en dos líneas de
                JSX, el plural salía separado — «3 escalera s de ejemplo». */}
            {proposal.examplesUsed > 0 ? (
              <span className="opacity-70">
                {` · ${proposal.examplesUsed} ${
                  proposal.examplesUsed === 1 ? "escalera" : "escaleras"
                } de ejemplo`}
              </span>
            ) : null}
          </p>
        ) : null}

        <div className="flex max-h-[55vh] flex-col gap-1.5 overflow-y-auto pr-1">
          {steps.map((n) => (
            <div key={n} className="flex items-start gap-2">
              {/* w-14: «FRACC.» a 12 px no cabía en w-12 y partía en dos líneas. */}
              <div className="flex w-14 shrink-0 flex-col items-center pt-1.5">
                <span className="text-xs font-semibold tabular-nums text-foreground">
                  {n}
                </span>
                <span className="text-xs uppercase tracking-wide text-muted-foreground">
                  {n === 1 ? "fracc." : n === maxPeldano ? "cont." : ""}
                </span>
              </div>
              <Textarea
                value={texts[n]}
                onChange={(e) =>
                  setTexts((prev) => ({ ...prev, [n]: e.target.value }))
                }
                rows={1}
                placeholder="(vacío — no se guardará)"
                className="min-h-9 resize-y font-mono text-xs leading-snug"
                aria-label={`Notación peldaño ${n}`}
              />
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
          <Button size="sm" onClick={apply} disabled={pending || filledCount === 0}>
            {pending ? "Aplicando…" : `Aplicar ${filledCount} peldaños`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
