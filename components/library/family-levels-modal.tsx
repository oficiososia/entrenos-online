"use client";

/**
 * FamilyLevelsModal — modal de revisión y edición de los 10 niveles de una
 * familia propuesta por la IA. Los niveles vienen directamente en proposal.levels
 * (la IA los diseña); el coach puede editar cualquier nivel y guardar con
 * saveFamilyFromProposal (envía los 10 niveles).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveFamilyFromProposal } from "@/app/(app)/library/family-actions";
import type { ProposeFamilyOutput } from "@/components/library/family-proposal-card";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** Convierte un array de peldaños a texto (1 peldaño por línea). */
function peldanosToText(peldanos: string[]): string {
  return peldanos.join("\n");
}

/** Convierte texto de textarea a array de peldaños (filtra líneas vacías). */
function textToPeldanos(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

/* -------------------------------------------------------------------------- */
/* Subcomponente interno — se monta SOLO cuando el modal está abierto          */
/* -------------------------------------------------------------------------- */

interface FamilyLevelsBodyProps {
  proposal: ProposeFamilyOutput;
  onClose: () => void;
}

function FamilyLevelsBody({ proposal, onClose }: FamilyLevelsBodyProps) {
  const [saving, setSaving] = React.useState(false);

  // Validación defensiva: proposal.levels debe existir y tener 10 entradas
  const hasValidLevels =
    Array.isArray(proposal.levels) && proposal.levels.length === 10;

  // Inicializa textos desde proposal.levels (ordenado ascendente N1..N10 por índice)
  const [texts, setTexts] = React.useState<string[]>(() => {
    if (!hasValidLevels) return [];
    // Ordenamos ascendente por level_n (índice 0=N1 … índice 9=N10)
    const sorted = [...proposal.levels].sort((a, b) => a.level_n - b.level_n);
    return sorted.map((l) => peldanosToText(l.peldanos));
  });

  /* Actualizar texto de un nivel */
  function handleChange(levelIndex: number, value: string) {
    setTexts((prev) => {
      const next = [...prev];
      next[levelIndex] = value;
      return next;
    });
  }

  /* Guardar: envía los 10 niveles con sus peldaños actuales */
  async function handleSave() {
    setSaving(true);
    try {
      const levelsToSend: Array<{ level_n: number; peldanos: string[] }> =
        texts.map((text, idx) => ({
          level_n: idx + 1,
          peldanos: textToPeldanos(text),
        }));

      const result = await saveFamilyFromProposal({
        name: proposal.name,
        discipline_code: proposal.discipline_code,
        zone_code: proposal.zone_code,
        objective_code: proposal.objective_code,
        levels: levelsToSend,
      });

      if (result.ok) {
        toast.success(
          `Familia guardada — ${result.levels_written} nivel${result.levels_written !== 1 ? "es" : ""} escritos.`,
        );
        onClose();
      } else {
        toast.error(result.error);
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Error al guardar la familia.",
      );
    } finally {
      setSaving(false);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Render                                                                   */
  /* ---------------------------------------------------------------------- */

  return (
    <>
      {/* Cuerpo con scroll */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {!hasValidLevels ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <strong>Error:</strong> La propuesta no contiene 10 niveles válidos.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Mostramos N10 arriba y N1 abajo (índice 9..0) */}
            {[9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((idx) => {
              const levelN = idx + 1;
              const isCanonical = levelN === 10;

              return (
                <div key={levelN} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-[2.5rem] font-mono text-xs font-semibold text-foreground">
                      N{levelN}
                    </span>
                    {isCanonical && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-primary">
                        Canónico
                      </span>
                    )}
                  </div>
                  <textarea
                    value={texts[idx]}
                    onChange={(e) => handleChange(idx, e.target.value)}
                    rows={Math.max(2, (texts[idx] ?? "").split("\n").length)}
                    className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 font-mono text-xs leading-snug text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    placeholder={`Peldaños del nivel N${levelN} (uno por línea)`}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      <DialogFooter className="px-6 py-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          onClick={handleSave}
          disabled={saving || !hasValidLevels}
          className="gap-1.5"
        >
          {saving ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : null}
          {saving ? "Guardando…" : "Guardar familia"}
        </Button>
      </DialogFooter>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Componente público                                                           */
/* -------------------------------------------------------------------------- */

interface FamilyLevelsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: ProposeFamilyOutput;
}

export function FamilyLevelsModal({
  open,
  onOpenChange,
  proposal,
}: FamilyLevelsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle className="text-base font-semibold leading-snug">
            {proposal.name}
          </DialogTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {proposal.discipline_code} · {proposal.zone_code} ·{" "}
            {proposal.objective_code}
          </p>
        </DialogHeader>

        {/* key={open ? "open" : "closed"} fuerza recrear FamilyLevelsBody
            cada vez que el modal se abre, reiniciando el estado. */}
        {open && (
          <FamilyLevelsBody
            key="body"
            proposal={proposal}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
