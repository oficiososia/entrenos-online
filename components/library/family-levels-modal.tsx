"use client";

/**
 * FamilyLevelsModal — modal de revisión y edición de los 10 niveles de una
 * familia propuesta por la IA. Los niveles vienen directamente en proposal.levels
 * (la IA los diseña); el coach puede editar cualquier nivel y guardar con
 * saveFamilyFromProposal (envía los 10 niveles).
 */

import * as React from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveFamilyFromProposal } from "@/app/(app)/library/family-actions";
import type { ProposeFamilyOutput } from "@/components/library/family-proposal-card";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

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

  // Inicializa peldaños estructurados desde proposal.levels (ordenado ascendente N1..N10 por índice)
  const [levels, setLevels] = React.useState<string[][]>(() => {
    if (!hasValidLevels) return [];
    // Ordenamos ascendente por level_n (índice 0=N1 … índice 9=N10)
    const sorted = [...proposal.levels].sort((a, b) => a.level_n - b.level_n);
    return sorted.map((l) => l.peldanos || []);
  });

  /* Añadir peldaño vacío */
  function addPeldano(levelIndex: number) {
    setLevels((prev) => {
      const next = [...prev];
      next[levelIndex] = [...(next[levelIndex] || []), ""];
      return next;
    });
  }

  /* Actualizar un peldaño específico */
  function handlePeldanoChange(levelIndex: number, peldanoIndex: number, value: string) {
    setLevels((prev) => {
      const next = [...prev];
      const levelPeldanos = [...(next[levelIndex] || [])];
      levelPeldanos[peldanoIndex] = value;
      next[levelIndex] = levelPeldanos;
      return next;
    });
  }

  /* Eliminar un peldaño específico */
  function removePeldano(levelIndex: number, peldanoIndex: number) {
    setLevels((prev) => {
      const next = [...prev];
      const levelPeldanos = [...(next[levelIndex] || [])];
      levelPeldanos.splice(peldanoIndex, 1);
      next[levelIndex] = levelPeldanos;
      return next;
    });
  }

  /* Guardar: envía los 10 niveles con sus peldaños actuales */
  async function handleSave() {
    setSaving(true);
    try {
      const levelsToSend: Array<{ level_n: number; peldanos: string[] }> =
        levels.map((peldanosList, idx) => {
          const cleanedPeldanos = (peldanosList || [])
            .map((p) => p.trim())
            .filter((p) => p.length > 0);
          return {
            level_n: idx + 1,
            peldanos: cleanedPeldanos,
          };
        });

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
      toast.error(mensajeParaElCoach(err, "No he podido guardar la familia"));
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
              const currentPeldanos = levels[idx] || [];

              return (
                <div key={levelN} className="rounded-lg border border-border/50 bg-card/20 p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-border/40 pb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="min-w-[2rem] font-mono text-sm font-semibold text-foreground">
                        N{levelN}
                      </span>
                      {isCanonical && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium uppercase tracking-wider text-primary">
                          Canónico
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => addPeldano(idx)}
                      className="h-7 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground hover:bg-accent"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Añadir Peldaño
                    </Button>
                  </div>

                  {currentPeldanos.length === 0 ? (
                    <div className="text-center py-4 text-xs text-muted-foreground border border-dashed border-border/30 rounded-md bg-background/5">
                      Sin peldaños en este nivel.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {currentPeldanos.map((peldano, pIdx) => (
                        <div key={pIdx} className="flex items-center gap-2">
                          <span className="text-xs font-mono font-medium text-muted-foreground min-w-[70px] text-right">
                            Peldaño {pIdx + 1}:
                          </span>
                          <Input
                            value={peldano}
                            onChange={(e) => handlePeldanoChange(idx, pIdx, e.target.value)}
                            placeholder={`Descripción del peldaño ${pIdx + 1}`}
                            className="h-8 flex-1 font-sans text-xs bg-background/40 border-border/80 focus-visible:ring-primary/30"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removePeldano(idx, pIdx)}
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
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
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0 pointer-coarse:overflow-visible">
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
