"use client";

/**
 * FamilyLevelsModal — modal de revisión y edición de los 10 niveles de una
 * familia propuesta por la IA. Al abrirse, llama previewFamilyLevels para
 * obtener los peldaños propagados; el coach puede editar cualquier nivel y
 * guardar con saveFamilyFromProposal.
 *
 * Semántica de guardado:
 *  - El nivel N10 (canónico) se envía SIEMPRE.
 *  - Los niveles N1..N9 se envían SOLO si el coach los ha editado (comparando
 *    con el texto inicial del preview). Los no editados quedan auto-propagados.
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
import {
  previewFamilyLevels,
  saveFamilyFromProposal,
} from "@/app/(app)/library/family-actions";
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
/* (evita setState sincrónico en useEffect al usar estado inicial "loading")  */
/* -------------------------------------------------------------------------- */

type PreviewState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; initialTexts: string[] };

interface FamilyLevelsBodyProps {
  proposal: ProposeFamilyOutput;
  onClose: () => void;
}

function FamilyLevelsBody({ proposal, onClose }: FamilyLevelsBodyProps) {
  // Estado del preview: arranca como "loading" desde el primer render
  const [preview, setPreview] = React.useState<PreviewState>({ status: "loading" });
  // Texto editable de cada nivel (índice 0=N1 … índice 9=N10)
  const [texts, setTexts] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);

  /* Fetch del preview al montar el cuerpo */
  React.useEffect(() => {
    let cancelled = false;

    previewFamilyLevels({
      discipline_code: proposal.discipline_code,
      zone_code: proposal.zone_code,
      peldanos: proposal.peldanos,
    })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setPreview({ status: "error", error: result.error });
          return;
        }
        // Ordenar ascendente (N1..N10) por level_n
        const sorted = [...result.levels].sort((a, b) => a.level_n - b.level_n);
        const txts = sorted.map((l) => peldanosToText(l.peldanos));
        setPreview({ status: "ready", initialTexts: txts });
        setTexts(txts);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreview({
          status: "error",
          error:
            err instanceof Error
              ? err.message
              : "Error al cargar los niveles.",
        });
      });

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Solo al montar — el componente se recrea por key al re-abrir

  /* Actualizar texto de un nivel */
  function handleChange(levelIndex: number, value: string) {
    setTexts((prev) => {
      const next = [...prev];
      next[levelIndex] = value;
      return next;
    });
  }

  /* Guardar: N10 siempre + N1..N9 solo si fueron editados */
  async function handleSave() {
    setSaving(true);
    try {
      const levelsToSend: Array<{ level_n: number; peldanos: string[] }> = [];

      // N10 siempre (índice 9 = level_n 10)
      levelsToSend.push({
        level_n: 10,
        peldanos: textToPeldanos(texts[9] ?? ""),
      });

      // N1..N9: solo los editados (texto diferente al inicial del preview)
      const initialTexts =
        preview.status === "ready" ? preview.initialTexts : [];
      for (let i = 0; i <= 8; i++) {
        if (texts[i] !== initialTexts[i]) {
          levelsToSend.push({
            level_n: i + 1,
            peldanos: textToPeldanos(texts[i] ?? ""),
          });
        }
      }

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

  const isLoading = preview.status === "loading";
  const hasLevels = texts.length === 10;
  const initialTexts =
    preview.status === "ready" ? preview.initialTexts : [];

  return (
    <>
      {/* Cuerpo con scroll */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-12 gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Calculando niveles…
          </div>
        ) : preview.status === "error" ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <strong>Error:</strong> {preview.error}
          </div>
        ) : hasLevels ? (
          <div className="flex flex-col gap-4">
            {/* Mostramos N10 arriba y N1 abajo (índice 9..0) */}
            {[9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((idx) => {
              const levelN = idx + 1;
              const isCanonical = levelN === 10;
              const isEdited = texts[idx] !== initialTexts[idx];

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
                    {isEdited && !isCanonical && (
                      <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        Editado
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
        ) : null}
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
          disabled={saving || !hasLevels || isLoading}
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
            cada vez que el modal se abre, reiniciando el estado de carga. */}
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
