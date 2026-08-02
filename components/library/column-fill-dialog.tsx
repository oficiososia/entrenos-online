"use client";

/**
 * ColumnFillDialog — previsualización editable de la propuesta IA para rellenar
 * la columna de niveles N1–N9 de un entreno (N10 = máximo dado por el coach).
 *
 * El coach revisa/ajusta cada nivel y pulsa "Aplicar" → el padre hace el batch
 * upsert. Nada se guarda hasta "Aplicar".
 */

import * as React from "react";
import { Sparkles } from "lucide-react";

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

export interface ColumnFillProposal {
  zone: ZoneCode;
  objCode: string;
  objName: string;
  maxText: string;
  rationale: string;
  examplesUsed: number;
  levels: Array<{ level_n: number; text: string }>;
}

interface ColumnFillDialogProps {
  proposal: ColumnFillProposal;
  pending: boolean;
  onApply: (levels: Array<{ level_n: number; text: string }>) => void;
  onCancel: () => void;
}

const EDITABLE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export function ColumnFillDialog({
  proposal,
  pending,
  onApply,
  onCancel,
}: ColumnFillDialogProps) {
  // Normaliza a los 9 niveles editables (rellena huecos vacíos).
  const [texts, setTexts] = React.useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const n of EDITABLE_LEVELS) {
      map[n] = proposal.levels.find((l) => l.level_n === n)?.text ?? "";
    }
    return map;
  });

  function apply() {
    const levels = EDITABLE_LEVELS.map((n) => ({
      level_n: n,
      text: texts[n].trim(),
    })).filter((l) => l.text.length > 0);
    onApply(levels);
  }

  const filledCount = EDITABLE_LEVELS.filter((n) => texts[n].trim()).length;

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
            <Sparkles className="size-4 text-primary" />
            Rellenar columna con IA
          </DialogTitle>
          <DialogDescription>
            <span className="inline-flex items-center gap-1.5">
              <ZoneBadge code={proposal.zone} size="sm" />
              {proposal.objName}
            </span>
            {" · "}
            Revisa y ajusta cada nivel. N10 es tu máximo.
          </DialogDescription>
        </DialogHeader>

        {proposal.rationale ? (
          <p className="rounded-md bg-muted px-2.5 py-1.5 text-[11px] text-muted-foreground">
            {proposal.rationale}
            {/* El texto va en una sola expresión: partido en dos líneas de
                JSX, el plural salía separado — «3 columna s de ejemplo». */}
            {proposal.examplesUsed > 0 ? (
              <span className="opacity-70">
                {` · ${proposal.examplesUsed} ${
                  proposal.examplesUsed === 1 ? "columna" : "columnas"
                } de ejemplo`}
              </span>
            ) : null}
          </p>
        ) : null}

        <div className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto pr-1">
          {EDITABLE_LEVELS.map((n) => (
            <div key={n} className="flex items-start gap-2">
              <div className="w-9 shrink-0 pt-1.5">
                <LevelBadge n={n} size="sm" />
              </div>
              <Textarea
                value={texts[n]}
                onChange={(e) =>
                  setTexts((prev) => ({ ...prev, [n]: e.target.value }))
                }
                rows={1}
                placeholder="(vacío — no se guardará)"
                className="min-h-9 resize-y font-mono text-[12px] leading-snug"
                aria-label={`Notación nivel N${n}`}
              />
            </div>
          ))}

          {/* N10 reference (read-only) */}
          <div className="mt-1 flex items-start gap-2 border-t pt-2">
            <div className="w-9 shrink-0 pt-1.5">
              <LevelBadge n={10} size="sm" />
            </div>
            <p className="flex-1 rounded-md border border-dashed bg-muted/40 px-2 py-1.5 font-mono text-[12px] leading-snug text-muted-foreground">
              {proposal.maxText}
              <span className="ml-1 not-italic opacity-70">(tu máximo)</span>
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
          <Button size="sm" onClick={apply} disabled={pending || filledCount === 0}>
            {pending ? "Aplicando…" : `Aplicar ${filledCount + 1} niveles`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
