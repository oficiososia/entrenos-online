"use client";

import * as React from "react";
import {
  Check,
  ExternalLink,
  ListTree,
  Loader2,
  NotebookPen,
  Pencil,
  Save,
  Sparkles,
  Waves,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NotationInput } from "@/components/library/notation-input";
import { cn } from "@/lib/utils";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { lapsToNotation, reparseLaps } from "@/lib/workouts/reparse-laps";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_LEVELS,
  validateScaffoldCoord,
} from "@/lib/library/catalog-scaffold";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export type WorkoutSplitLapsStatus = "parsed" | "partial" | "unparsed";

export interface WorkoutSplitConfirmPayload {
  laps: WorkoutStructure | null;
  notes: string;
}

/** Coordenada mínima que el selector compacto produce al guardar pieza. */
export interface WorkoutSplitCoord {
  zone_code: string;
  objective_code: string;
  level_n: number;
}

/** Resultado del guardado de pieza (lo resuelve el caller / server action). */
export interface WorkoutSplitSaveResult {
  ok: boolean;
  /** id del bloque guardado, para enlazar a la pieza. */
  blockId?: number;
  /** Mensaje de error legible si !ok. */
  error?: string;
}

/**
 * Guarda la pieza en el catálogo. Lo implementa el caller (server action). La
 * tarjeta solo valida coordenada + laps y delega la persistencia.
 */
export type SaveToCatalogFn = (args: {
  laps: WorkoutStructure;
  lapsStatus: Exclude<WorkoutSplitLapsStatus, "unparsed">;
  notes: string;
  coord: WorkoutSplitCoord;
}) => Promise<WorkoutSplitSaveResult>;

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
   * caller persiste — este componente NO toca la base de datos. Opcional: si se
   * pasa `onSaveToCatalog`, el modo "guardar pieza" tiene prioridad y este
   * callback no se usa.
   */
  onConfirm?: (payload: WorkoutSplitConfirmPayload) => void;
  /** Cancelar: descartar el split y volver. */
  onCancel: () => void;
  /**
   * Volver a editar el dictado en crudo (vuelve al textarea de transcripción).
   * Opcional: si no se pasa, no se muestra el botón.
   */
  onEditTranscript?: () => void;
  /**
   * Modo "guardar pieza de catálogo": si se pasa, la tarjeta muestra un selector
   * compacto de coordenada (zona · objetivo · nivel; natación fija) y el botón
   * Aceptar pasa a "Guardar pieza". Valida que haya `laps` y coordenada antes de
   * llamar a esta función (que es la que persiste). Sin esto, la tarjeta queda
   * en modo confirmación (onConfirm).
   */
  onSaveToCatalog?: SaveToCatalogFn;
  /** Construye el enlace a la pieza guardada (p.ej. /library/blocks/:id). */
  pieceHref?: (blockId: number) => string;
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

/** Etiqueta legible de la disciplina para la cabecera de la coordenada. */
const DISCIPLINE_LABEL: Record<DisciplineCode, string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Tarjeta de confirmación del split DUAL-MODEL de un entreno dictado: muestra el
 * esqueleto `laps` como NOTACIÓN EDITABLE (re-parseable a mano) y la capa `notes`
 * (textarea editable), con Aceptar / Editar dictado / Cancelar.
 *
 * LAPS EDITABLES: el coach NO está atado a lo que produjo el split. La notación
 * se renderiza en un `NotationInput` (mismo input live-parse del catálogo) y, al
 * editar, se re-parsea con `parseWorkoutDescription(disciplineCode)` vía
 * `reparseLaps`. El estado (parsed/partial/unparsed) y el `laps` que se GUARDA
 * salen de ese re-parseo, no del split original. Si el coach deja la notación
 * intacta se preservan los laps originales con sus metadatos de natación
 * (stroke/mode/equipment); si la cambia, se re-parsea desde cero (y el parser
 * NO captura esos metadatos — limitación documentada del modelo dual).
 *
 * Al Aceptar llama a `onConfirm({ laps, notes })`. NO persiste nada. En modo
 * catálogo (`onSaveToCatalog`) valida coordenada + laps y delega la
 * persistencia. Si la notación queda `unparsed`, "Guardar pieza" se deshabilita.
 */
type SaveState = "idle" | "saving" | "saved" | "error";

export function WorkoutSplitCard({
  laps,
  lapsStatus,
  notes,
  disciplineCode,
  warnings,
  onConfirm,
  onCancel,
  onEditTranscript,
  onSaveToCatalog,
  pieceHref,
}: WorkoutSplitCardProps) {
  const [notesDraft, setNotesDraft] = React.useState(notes);
  // Borrador EDITABLE de la notación de los laps. Se siembra del split inicial.
  const [lapsDraft, setLapsDraft] = React.useState(() =>
    lapsToNotation(laps, disciplineCode),
  );

  // Re-sincroniza si llega un split nuevo (p.ej. tras re-dictar) ajustando
  // estado DURANTE el render: patrón recomendado de React frente a un efecto con
  // setState (que dispara renders en cascada). Comparamos contra la identidad de
  // los laps de entrada para re-sembrar el borrador de notación cuando cambian.
  const [syncedNotes, setSyncedNotes] = React.useState(notes);
  if (syncedNotes !== notes) {
    setSyncedNotes(notes);
    setNotesDraft(notes);
  }
  const [syncedLaps, setSyncedLaps] = React.useState(laps);
  if (syncedLaps !== laps) {
    setSyncedLaps(laps);
    setLapsDraft(lapsToNotation(laps, disciplineCode));
  }

  // Estado del selector de coordenada (modo "guardar pieza").
  const catalogMode = !!onSaveToCatalog;
  const [zoneCode, setZoneCode] = React.useState<string | null>(null);
  const [objectiveCode, setObjectiveCode] = React.useState<string | null>(null);
  const [levelN, setLevelN] = React.useState<number | null>(null);
  const [saveState, setSaveState] = React.useState<SaveState>("idle");
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [savedBlockId, setSavedBlockId] = React.useState<number | null>(null);

  // Re-parsea la notación editada a mano: ESTE es el `laps` (y el estado) que se
  // guarda, no el del split original. Preserva los metadatos de natación cuando
  // el coach no toca la notación (ver `reparseLaps`).
  const reparsed = React.useMemo(
    () => reparseLaps(lapsDraft, disciplineCode, laps),
    [lapsDraft, disciplineCode, laps],
  );
  const effectiveLaps = reparsed.laps;
  const effectiveStatus: WorkoutSplitLapsStatus = lapsDraft.trim()
    ? reparsed.status
    : lapsStatus;
  const status = STATUS_META[effectiveStatus];

  // Guardable solo si hay esqueleto utilizable (parsed/partial) y coordenada.
  const hasLaps = effectiveLaps !== null && effectiveStatus !== "unparsed";
  const coordError = validateScaffoldCoord({
    zone_code: zoneCode,
    objective_code: objectiveCode,
    level_n: levelN,
  });

  const handleConfirm = () => {
    onConfirm?.({ laps: effectiveLaps, notes: notesDraft.trim() });
  };

  const handleSave = async () => {
    if (!onSaveToCatalog || !hasLaps || coordError || !effectiveLaps) return;
    setSaveState("saving");
    setSaveError(null);
    try {
      const res = await onSaveToCatalog({
        laps: effectiveLaps,
        lapsStatus: effectiveStatus as Exclude<
          WorkoutSplitLapsStatus,
          "unparsed"
        >,
        notes: notesDraft.trim(),
        coord: {
          zone_code: zoneCode!,
          objective_code: objectiveCode!,
          level_n: levelN!,
        },
      });
      if (res.ok) {
        setSaveState("saved");
        setSavedBlockId(res.blockId ?? null);
      } else {
        setSaveState("error");
        setSaveError(res.error ?? "No se ha podido guardar la pieza.");
      }
    } catch {
      setSaveState("error");
      setSaveError("No se ha podido guardar la pieza. Inténtalo de nuevo.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* LAPS — esqueleto estructurado EDITABLE (notación re-parseable a mano) */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <ListTree aria-hidden className="size-3.5" />
            Estructura (laps)
          </span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        {/* Notación editable: el coach puede corregir un split que se equivocó
            sin re-dictar. Al editar se re-parsea y se actualiza el `laps` que se
            guarda; el preview vive dentro de NotationInput. */}
        <NotationInput
          value={lapsDraft}
          onChange={setLapsDraft}
          disciplineCode={disciplineCode}
          rows={3}
          placeholder="Ej: 8x100 Z3 c/1'45 + 4x50 Z1"
        />
        {!lapsDraft.trim() ? (
          <p className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-2 text-[13px] italic text-muted-foreground">
            Sin estructura numérica. Puedes confirmar solo con las notas y
            escribirla aquí a mano (p.ej. 8x100 Z3 c/1&apos;45).
          </p>
        ) : null}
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
          disabled={saveState === "saved"}
        />
      </section>

      {/* Selector de coordenada — solo en modo "guardar pieza" */}
      {catalogMode && saveState !== "saved" ? (
        <section className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 px-3 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <Waves aria-hidden className="size-3.5 text-discipline-natacion" />
            Coordenada del catálogo · {DISCIPLINE_LABEL[disciplineCode]}
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {/* Zona */}
            <Select
              value={zoneCode ?? ""}
              onValueChange={(v: string | null) => setZoneCode(v || null)}
            >
              <SelectTrigger className="h-8 w-full text-xs" aria-label="Zona">
                <SelectValue placeholder="Zona" />
              </SelectTrigger>
              <SelectContent>
                {SCAFFOLD_ZONE_CODES.map((z) => (
                  <SelectItem key={z} value={z}>
                    {z}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Objetivo */}
            <Select
              value={objectiveCode ?? ""}
              onValueChange={(v: string | null) => setObjectiveCode(v || null)}
            >
              <SelectTrigger className="h-8 w-full text-xs" aria-label="Objetivo">
                <SelectValue placeholder="Objetivo" />
              </SelectTrigger>
              <SelectContent>
                {SCAFFOLD_OBJECTIVES.map((o) => (
                  <SelectItem key={o.code} value={o.code}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Nivel */}
            <Select
              value={levelN != null ? String(levelN) : ""}
              onValueChange={(v: string | null) =>
                setLevelN(v ? Number.parseInt(v, 10) : null)
              }
            >
              <SelectTrigger className="h-8 w-full text-xs" aria-label="Nivel">
                <SelectValue placeholder="Nivel" />
              </SelectTrigger>
              <SelectContent>
                {SCAFFOLD_LEVELS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    N{n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!hasLaps ? (
            <p className="text-[11px] text-destructive">
              Revisa la estructura: sin esqueleto no se puede guardar como pieza.
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Confirmación de guardado */}
      {catalogMode && saveState === "saved" ? (
        <div className="flex flex-col gap-2 rounded-md border border-discipline-natacion/30 bg-discipline-natacion/10 px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-discipline-natacion">
            <Check aria-hidden className="size-3.5" />
            Pieza guardada en el catálogo
          </span>
          {savedBlockId != null && pieceHref ? (
            <div className="flex flex-wrap items-center gap-3">
              {/* Mejorar con IA: abre la pieza en el copiloto para variarla
                  (con pull+palas, aletas, técnica…). El botón "Mejorar con IA"
                  de la página de la pieza enfoca el copiloto en ese entreno. */}
              <a
                href={pieceHref(savedBlockId)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-discipline-natacion underline-offset-2 transition-colors hover:underline"
              >
                <Sparkles aria-hidden className="size-3" />
                Mejorar con IA
              </a>
              <a
                href={pieceHref(savedBlockId)}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
              >
                Ver pieza <ExternalLink aria-hidden className="size-3" />
              </a>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Error de guardado */}
      {catalogMode && saveState === "error" && saveError ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12px] text-destructive"
        >
          {saveError}
        </p>
      ) : null}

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
          {catalogMode && saveState === "saved" ? "Cerrar" : "Cancelar"}
        </Button>
        {onEditTranscript && saveState !== "saved" ? (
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
        {catalogMode ? (
          saveState !== "saved" ? (
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={!hasLaps || !!coordError || saveState === "saving"}
              className="min-w-28"
              title={
                !hasLaps
                  ? "Revisa la estructura"
                  : coordError ?? undefined
              }
              autoFocus
            >
              {saveState === "saving" ? (
                <Loader2 aria-hidden className="animate-spin" />
              ) : (
                <Save aria-hidden />
              )}
              {saveState === "saving" ? "Guardando…" : "Guardar pieza"}
            </Button>
          ) : null
        ) : (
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
        )}
      </div>
    </div>
  );
}
