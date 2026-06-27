"use client";

/**
 * DictatePieceDialog — punto de entrada de VOZ a la Biblioteca.
 *
 * Flujo ADITIVO (no toca el dictado crudo de periodización): el coach abre el
 * dialog, dicta un entreno por voz, lo ve partido en laps + notas (WorkoutSplitCard
 * en modo "guardar pieza"), le pone la coordenada mínima (zona · objetivo ·
 * nivel; natación fija) y lo guarda como pieza reutilizable del catálogo.
 *
 *   grabar → transcribir (/api/voice/transcribe) → structureDictatedWorkout
 *   (splitDictatedWorkout server-side, natación) → WorkoutSplitCard → guardar.
 *
 * Tras guardar OK refresca la hoja del catálogo (router.refresh) para que la
 * pieza aparezca.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mic, RotateCcw, Square } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useVoiceRecorder,
  type RecorderState,
} from "@/components/voice/use-voice-recorder";
import {
  WorkoutSplitCard,
  type WorkoutSplitLapsStatus,
} from "@/components/voice/workout-split-card";
import {
  structureDictatedWorkout,
  saveDictatedWorkoutToCatalog,
  type DictationSplitResult,
} from "@/app/(app)/library/swim-catalog-actions";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/parser";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** Disciplinas que el coach puede dictar (el split y el catálogo son agnósticos). */
const DICTATION_DISCIPLINE_OPTIONS: ReadonlyArray<{
  code: DisciplineCode;
  label: string;
}> = [
  { code: "natacion", label: "Natación" },
  { code: "ciclismo", label: "Ciclismo" },
  { code: "carrera", label: "Carrera" },
];

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(total / 60)
    .toString()
    .padStart(2, "0");
  const ss = (total % 60).toString().padStart(2, "0");
  return `${mm}:${ss}`;
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

interface DictatePieceDialogProps {
  /** Render prop del disparador (Base UI: render, no asChild). */
  trigger: React.ReactElement;
}

export function DictatePieceDialog({ trigger }: DictatePieceDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  // Borrador editable de la transcripción antes de estructurar.
  const [draft, setDraft] = React.useState("");
  const [structuring, setStructuring] = React.useState(false);
  const [split, setSplit] = React.useState<DictationSplitResult | null>(null);
  // Disciplina elegida por el coach (default natación). Viaja al split y al
  // guardado para que el dictado NO quede clavado a natación.
  const [discipline, setDiscipline] = React.useState<DisciplineCode>("natacion");

  const recorder = useVoiceRecorder({
    onError: (msg) => toast.error(msg),
  });

  // Adopta la transcripción cuando llega (ajuste de estado durante el render,
  // patrón recomendado de React frente a un efecto con setState).
  const [lastTranscript, setLastTranscript] = React.useState<string | null>(null);
  if (recorder.state === "ready" && recorder.transcript && lastTranscript !== recorder.transcript) {
    setLastTranscript(recorder.transcript);
    setDraft(recorder.transcript);
  }

  function resetAll() {
    recorder.reset();
    setDraft("");
    setStructuring(false);
    setSplit(null);
    setLastTranscript(null);
    setDiscipline("natacion");
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) resetAll();
  }

  async function handleStructure() {
    const text = draft.trim();
    if (!text) {
      toast.error("No hay nada que estructurar todavía.");
      return;
    }
    setStructuring(true);
    try {
      const res = await structureDictatedWorkout({
        transcript: text,
        discipline_code: discipline,
      });
      if (!res.ok || !res.data) {
        toast.error(res.ok ? "No hemos podido estructurar el dictado." : res.error);
        return;
      }
      setSplit(res.data);
    } finally {
      setStructuring(false);
    }
  }

  function handleEditTranscript() {
    // Vuelve al textarea de transcripción descartando el split.
    setSplit(null);
  }

  const recording =
    recorder.state === "recording" || recorder.state === "requesting-permission";
  const busy = recorder.state === "transcribing" || recorder.state === "stopping";

  // Fase de la UI dentro del dialog.
  const phase: "record" | "transcribing" | "review" | "split" = split
    ? "split"
    : recorder.state === "transcribing"
      ? "transcribing"
      : recorder.state === "ready" || draft.length > 0
        ? "review"
        : "record";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Dictar pieza</DialogTitle>
          <DialogDescription>
            {phase === "split"
              ? "Revisa la estructura, ponle la coordenada y guárdala en el catálogo."
              : "Dicta un entreno y elige su disciplina. Lo partimos en estructura + notas para guardarlo como pieza reutilizable."}
          </DialogDescription>
        </DialogHeader>

        {/* Grabación */}
        {phase === "record" ? (
          <RecordPhase
            state={recorder.state}
            elapsedMs={recorder.elapsedMs}
            recording={recording}
            busy={busy}
            onStart={() => void recorder.start()}
            onStop={() => recorder.stop()}
          />
        ) : null}

        {/* Transcribiendo */}
        {phase === "transcribing" ? (
          <div className="flex flex-col items-center gap-3 py-8" aria-live="polite">
            <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
            <span className="text-sm text-muted-foreground">Transcribiendo…</span>
          </div>
        ) : null}

        {/* Revisión del texto + estructurar */}
        {phase === "review" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="dictate-discipline"
                className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                Disciplina
              </label>
              <Select
                value={discipline}
                onValueChange={(v: string | null) =>
                  setDiscipline((v as DisciplineCode) || "natacion")
                }
              >
                <SelectTrigger
                  id="dictate-discipline"
                  className="h-9 w-full text-sm sm:w-48"
                  aria-label="Disciplina"
                >
                  <SelectValue placeholder="Disciplina" />
                </SelectTrigger>
                <SelectContent>
                  {DICTATION_DISCIPLINE_OPTIONS.map((d) => (
                    <SelectItem key={d.code} value={d.code}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={4}
              className="font-mono text-sm"
              aria-label="Texto transcrito"
              placeholder="Lo que has dictado…"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraft("");
                  setLastTranscript(null);
                  recorder.reset();
                }}
              >
                <RotateCcw aria-hidden />
                Volver a grabar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleStructure()}
                disabled={structuring || draft.trim().length === 0}
                className="min-w-28"
              >
                {structuring ? (
                  <Loader2 aria-hidden className="animate-spin" />
                ) : null}
                {structuring ? "Estructurando…" : "Estructurar"}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Tarjeta de split + guardar pieza */}
        {phase === "split" && split ? (
          <WorkoutSplitCard
            laps={split.laps as WorkoutStructure | null}
            lapsStatus={split.lapsStatus as WorkoutSplitLapsStatus}
            notes={split.notes}
            disciplineCode={discipline}
            warnings={split.warnings}
            onCancel={() => handleOpenChange(false)}
            onEditTranscript={handleEditTranscript}
            pieceHref={(blockId) => `/library/blocks/${blockId}`}
            onSaveToCatalog={async ({ laps, lapsStatus, notes, coord }) => {
              const res = await saveDictatedWorkoutToCatalog({
                zone_code: coord.zone_code,
                objective_code: coord.objective_code,
                level_n: coord.level_n,
                discipline_code: discipline,
                description: notes,
                structure: laps,
                structure_status: lapsStatus,
              });
              if (res.ok) {
                toast.success("Pieza guardada en el catálogo.");
                router.refresh();
                return { ok: true, blockId: res.data?.block_id };
              }
              return { ok: false, error: res.error };
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Sub-vista: grabación                                                        */
/* -------------------------------------------------------------------------- */

function RecordPhase({
  state,
  elapsedMs,
  recording,
  busy,
  onStart,
  onStop,
}: {
  state: RecorderState;
  elapsedMs: number;
  recording: boolean;
  busy: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-6" aria-live="polite">
      <div className="relative flex h-24 w-24 items-center justify-center">
        {recording ? (
          <span
            aria-hidden
            className="absolute inset-0 rounded-full bg-destructive/15 animate-ping motion-reduce:animate-none"
          />
        ) : null}
        <span
          className={
            recording
              ? "relative flex h-14 w-14 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-md"
              : "relative flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md"
          }
        >
          {recording ? (
            <Square className="size-6" aria-hidden />
          ) : (
            <Mic className="size-6" aria-hidden />
          )}
        </span>
      </div>
      {recording ? (
        <span
          className="font-mono text-2xl tabular-nums text-foreground"
          aria-label={`Tiempo grabado ${formatElapsed(elapsedMs)}`}
        >
          {formatElapsed(elapsedMs)}
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">
          Pulsa para empezar a dictar
        </span>
      )}
      <div className="flex w-full max-w-xs gap-2">
        {recording ? (
          <Button
            type="button"
            variant="destructive"
            className="flex-1"
            onClick={onStop}
            disabled={state === "stopping"}
          >
            <Square aria-hidden />
            Detener
          </Button>
        ) : (
          <Button
            type="button"
            className="flex-1"
            onClick={onStart}
            disabled={busy}
          >
            <Mic aria-hidden />
            Grabar
          </Button>
        )}
      </div>
    </div>
  );
}
