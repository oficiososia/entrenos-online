"use client";

/**
 * Diálogo "Editar sesión" del calendario: edita la ESTRUCTURA (árbol de Steps)
 * de una asignación ya colocada, reusando el editor DnD existente
 * (components/workouts/step-editor.tsx — el mismo del builder de sesiones).
 *
 * Guardar llama a `editAssignmentStructure` (app/(app)/periodization/
 * edit-assignment-actions.ts): copy-on-write — el workout del catálogo no se
 * muta; la asignación pasa a apuntar a una copia propia del coach (o se edita
 * la copia si ya existe). Tras guardar, SIEMPRE `router.refresh()` (bug
 * conocido del repo: action OK pero vista sin refrescar).
 *
 * Si el workout no trae un árbol válido (`structure` null o el formato plano
 * de propuestas — ver docs/bd/JSONB_SCHEMAS.md §1 vs §4), el editor arranca
 * VACÍO y se muestra la notación original como referencia para reconstruir:
 * honesto, en vez de fingir que el formato plano se puede editar como árbol.
 *
 * El PADRE debe montar este componente con `key={assignment.id}` para que el
 * estado del borrador se reinicie al cambiar de asignación.
 */

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StepEditor } from "@/components/workouts/step-editor";
import {
  emptyStructure,
  isValidStructure,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/components/sessions/session-builder-types";
import { editAssignmentStructure } from "@/app/(app)/periodization/edit-assignment-actions";
import { guardarAunquePierda } from "@/lib/library/guardar-aunque-pierda";

interface AssignmentStructureEditorProps {
  assignmentId: string;
  disciplineCode: DisciplineCode;
  /** `workouts.structure` crudo (unknown: puede ser árbol, plano o null). */
  initialStructure: unknown;
  /** Notación original — referencia visible cuando se arranca sin árbol. */
  workoutDescription: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AssignmentStructureEditor({
  assignmentId,
  disciplineCode,
  initialStructure,
  workoutDescription,
  open,
  onOpenChange,
}: AssignmentStructureEditorProps) {
  const router = useRouter();
  // ¿El workout trae un árbol editable? (guard del repo: dos formatos conviven
  // en workouts.structure; solo el árbol zod-estricto se edita aquí).
  const hasTree = React.useMemo(
    () => isValidStructure(initialStructure),
    [initialStructure],
  );
  const [draft, setDraft] = React.useState<WorkoutStructure>(() =>
    hasTree ? (initialStructure as WorkoutStructure) : emptyStructure(),
  );
  const [saving, setSaving] = React.useState(false);

  const draftValid = React.useMemo(
    () => draft.steps.length > 0 && isValidStructure(draft),
    [draft],
  );

  async function handleSave() {
    if (!draftValid || saving) return;
    setSaving(true);
    try {
      // GUARDAR NO DESTRUYE: este editor ARRANCA VACÍO cuando el workout no
      // trae un árbol válido (ver la cabecera), así que abrirlo y darle a
      // Guardar bastaba para borrar la sesión. Ahora la action para y devuelve
      // cuánto se perdería; aquí se le enseña el número y solo se insiste si
      // él lo dice.
      const res = await guardarAunquePierda((confirmarPerdida) =>
        editAssignmentStructure({ assignmentId, structure: draft, confirmarPerdida }),
      );
      if (!res) return; // ha dicho que no quiere perderlo
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Sesión editada. Ahora es tu copia propia.");
      // SIEMPRE tras mutar: sin esto la vista se queda con el entreno viejo
      // (bug conocido: action OK pero vista sin refrescar).
      router.refresh();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar sesión</DialogTitle>
          <DialogDescription>
            Se guarda como tu copia propia: el entreno del catálogo no cambia y
            el motor no pisará tu edición al regenerar.
          </DialogDescription>
        </DialogHeader>

        {!hasTree ? (
          <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/40 p-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Este entreno no tiene estructura editable — reconstruye los pasos
              desde su notación:
            </p>
            <pre className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-foreground">
              {workoutDescription || "—"}
            </pre>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <StepEditor
            value={draft}
            onChange={setDraft}
            disciplineCode={disciplineCode}
          />
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={!draftValid || saving}
          >
            {saving ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <Save aria-hidden="true" />
            )}
            Guardar edición
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
