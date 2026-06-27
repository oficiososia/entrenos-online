"use client";

import * as React from "react";
import { Check, ListTree, NotebookPen, Pencil, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { stringifyStructure } from "@/lib/workouts/stringify";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export type WorkoutSplitLapsStatus = "parsed" | "partial" | "unparsed";

export interface WorkoutSplitConfirmPayload {
  laps: WorkoutStructure | null;
  notes: string;
}

interface WorkoutSplitCardProps {
  /** Esqueleto estructurado (null si el split no produjo notación). */
  laps: WorkoutStructure | null;
  lapsStatus: WorkoutSplitLapsStatus;
  /** Capa rica de prosa (editable). */
  notes: string;
  /** Disciplina, para renderizar la notación de `laps`. */
  disciplineCode: DisciplineCode;
  /** Avisos no bloqueantes del split. */
  warnings?: string[];
  /**
   * Aceptar: el coach confirma el split (posiblemente con notas editadas). El
   * caller persiste — este componente NO toca la base de datos.
   */
  onConfirm: (payload: WorkoutSplitConfirmPayload) => void;
  /** Cancelar: descartar el split y volver. */
  onCancel: () => void;
  /**
   * Volver a editar el dictado en crudo (vuelve al textarea de transcripción).
   * Opcional: si no se pasa, no se muestra el botón.
   */
  onEditTranscript?: () => void;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const STATUS_META: Record<
  WorkoutSplitLapsStatus,
  { label: string; variant: "default" | "secondary" | "destructive" }
> = {
  parsed: { label: "Estructurado", variant: "default" },
  partial: { label: "Parcial — revisa", variant: "secondary" },
  unparsed: { label: "Sin estructura", variant: "destructive" },
};

/**
 * Renderiza el esqueleto `laps` como notación legible del coach. Si no parsea
 * (laps null o stringify falla), devuelve null para que la card muestre el aviso
 * de "sin estructura".
 */
function lapsToText(
  laps: WorkoutStructure | null,
  disciplineCode: DisciplineCode,
): string | null {
  if (!laps || laps.steps.length === 0) return null;
  try {
    const text = stringifyStructure(laps, disciplineCode).trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Tarjeta de confirmación del split DUAL-MODEL de un entreno dictado: muestra el
 * esqueleto `laps` (notación legible) y la capa `notes` (textarea editable), con
 * Aceptar / Editar dictado / Cancelar.
 *
 * Al Aceptar llama a `onConfirm({ laps, notes })`. NO persiste nada.
 *
 * TODO(catalogo-persist): el paso de guardar bloque/sesión del catálogo es el
 * que consume este payload (laps → workouts.structure / structure_status;
 * notes → descripción/notas del coach). Esta tarjeta solo revisa y confirma.
 *
 * TODO(voz-coordenada-catalogo): para guardar un split de VOZ como pieza
 * reutilizable del catálogo vía `saveSwimBlockToCatalog`
 * (app/(app)/library/swim-catalog-actions.ts) FALTA la coordenada de celda
 * (discipline_code · zone_code · objective_code · level_n). El dictado NO la
 * trae: `onConfirm` solo devuelve { laps, notes }. Antes de cablear el guardado
 * hay que añadir un SELECTOR de coordenada (zona/objetivo/nivel) en este flujo y
 * pasarlo a la action. NO conectar a medias: sin coordenada la action no puede
 * resolver la celda. (El copiloto de natación sí trae la coordenada en el output
 * de generate_swim_block / vary_swim_block; la voz, no.)
 */
export function WorkoutSplitCard({
  laps,
  lapsStatus,
  notes,
  disciplineCode,
  warnings,
  onConfirm,
  onCancel,
  onEditTranscript,
}: WorkoutSplitCardProps) {
  const [notesDraft, setNotesDraft] = React.useState(notes);

  // Re-sincroniza si llega un split nuevo (p.ej. tras re-dictar) ajustando
  // estado DURANTE el render: patrón recomendado de React frente a un efecto con
  // setState (que dispara renders en cascada).
  const [syncedNotes, setSyncedNotes] = React.useState(notes);
  if (syncedNotes !== notes) {
    setSyncedNotes(notes);
    setNotesDraft(notes);
  }

  const lapsText = lapsToText(laps, disciplineCode);
  const status = STATUS_META[lapsStatus];

  const handleConfirm = () => {
    onConfirm({ laps, notes: notesDraft.trim() });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* LAPS — esqueleto estructurado (solo lectura, legible) */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <ListTree aria-hidden className="size-3.5" />
            Estructura (laps)
          </span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        {lapsText ? (
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-[13px] leading-relaxed break-words text-foreground">
            {lapsText}
          </p>
        ) : (
          <p className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-2 text-[13px] italic text-muted-foreground">
            No se ha reconocido una estructura numérica. Puedes confirmar solo
            con las notas y estructurarlo a mano después.
          </p>
        )}
      </section>

      {/* NOTES — capa rica de prosa (editable) */}
      <section className="flex flex-col gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <NotebookPen aria-hidden className="size-3.5" />
          Notas del coach
        </span>
        <Textarea
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          rows={4}
          placeholder="Técnica, cues, material, sensaciones…"
          aria-label="Notas del coach"
          className="text-sm"
        />
      </section>

      {/* Avisos no bloqueantes */}
      {warnings && warnings.length > 0 ? (
        <ul className="flex flex-col gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2">
          {warnings.map((w, i) => (
            <li
              key={i}
              className="text-[11px] text-amber-700 dark:text-amber-400"
            >
              {w}
            </li>
          ))}
        </ul>
      ) : null}

      {/* Acciones */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          <X aria-hidden />
          Cancelar
        </Button>
        {onEditTranscript ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onEditTranscript}
          >
            <Pencil aria-hidden />
            Editar dictado
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          onClick={handleConfirm}
          className={cn("min-w-24")}
          autoFocus
        >
          <Check aria-hidden />
          Aceptar
        </Button>
      </div>
    </div>
  );
}
