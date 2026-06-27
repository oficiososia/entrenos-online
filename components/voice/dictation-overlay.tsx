"use client";

import * as React from "react";
import {
  Check,
  ListTree,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  WorkoutSplitCard,
  type WorkoutSplitConfirmPayload,
  type WorkoutSplitLapsStatus,
} from "@/components/voice/workout-split-card";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { WorkoutStructure } from "@/lib/workouts/structure";

export type DictationState =
  | "recording"
  | "stopping"
  | "transcribing"
  | "ready"
  | "error";

/**
 * Datos del split DUAL-MODEL de un dictado (lo que devuelve
 * `splitDictatedWorkout`), en la forma mínima que la UI necesita. El caller
 * ejecuta el split en servidor y pasa el resultado aquí.
 */
export interface DictationSplit {
  laps: WorkoutStructure | null;
  lapsStatus: WorkoutSplitLapsStatus;
  notes: string;
  warnings?: string[];
}

interface DictationOverlayProps {
  open: boolean;
  state: DictationState;
  transcript: string | null;
  error: string | null;
  elapsedMs: number;
  onSend: (text: string) => void;
  onCancel: () => void;
  onStop: () => void;
  onRetry: () => void;
  /**
   * Si el overlay debe esconder el botón "Enviar" (caso FAB que ya envía
   * automáticamente y no necesita confirmación del coach).
   */
  hideSend?: boolean;

  /* ── Camino ADITIVO "estructurar" (split dual-model) ─────────────────────
   * Opcional. Si se pasa `onStructure`, en la vista "ready" aparece un botón
   * "Estructurar" además del "Enviar" raw de toda la vida. Al pulsarlo el caller
   * ejecuta `splitDictatedWorkout` y, cuando llega el resultado, lo pasa por
   * `split` para mostrar la tarjeta de confirmación. El comportamiento raw queda
   * intacto: este es un camino añadido, no un reemplazo.
   */
  /** Habilita el botón "Estructurar" en la vista ready. */
  enableStructure?: boolean;
  /** Disciplina para renderizar la estructura (`laps`). Default "natacion". */
  disciplineCode?: DisciplineCode;
  /** Dispara el split del texto (lo ejecuta el caller, normalmente en server). */
  onStructure?: (text: string) => void;
  /** true mientras el caller calcula el split. */
  structuring?: boolean;
  /** Resultado del split: si está presente, se muestra la tarjeta de confirmación. */
  split?: DictationSplit | null;
  /** Confirmación del split: el caller persiste `laps`/`notes`. */
  onConfirmSplit?: (payload: WorkoutSplitConfirmPayload) => void;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(total / 60)
    .toString()
    .padStart(2, "0");
  const ss = (total % 60).toString().padStart(2, "0");
  return `${mm}:${ss}`;
}

export function DictationOverlay({
  open,
  state,
  transcript,
  error,
  elapsedMs,
  onSend,
  onCancel,
  onStop,
  onRetry,
  hideSend = false,
  enableStructure = false,
  disciplineCode = "natacion",
  onStructure,
  structuring = false,
  split = null,
  onConfirmSplit,
}: DictationOverlayProps) {
  const [draft, setDraft] = React.useState("");

  // Sincroniza el borrador con la transcripción ajustando estado DURANTE el
  // render (patrón recomendado de React en vez de un efecto con setState, que
  // dispara renders en cascada). Cuando llega una transcripción nueva en estado
  // "ready" la adoptamos; al cerrar el overlay limpiamos el borrador.
  const [lastSync, setLastSync] = React.useState<{
    transcript: string | null;
    open: boolean;
  }>({ transcript: null, open });
  if (lastSync.transcript !== transcript || lastSync.open !== open) {
    setLastSync({ transcript, open });
    if (!open) {
      setDraft("");
    } else if (state === "ready" && transcript) {
      setDraft(transcript);
    }
  }

  const handleOpenChange = (next: boolean) => {
    if (!next) onCancel();
  };

  const showStructure = enableStructure && !!onStructure;
  // La tarjeta de confirmación del split tiene prioridad sobre la vista ready.
  const showSplitCard = state === "ready" && !!split && !!onConfirmSplit;

  // Escape -> cancel (Base UI Dialog already closes on Escape; we hook via
  // handleOpenChange above. Keep this guard for completeness on focus).

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[80vh] gap-0 px-4 pb-6 pt-5 sm:max-w-2xl sm:mx-auto sm:rounded-t-2xl"
      >
        <SheetHeader className="p-0">
          <SheetTitle>Dictado por voz</SheetTitle>
          <SheetDescription>
            {state === "recording"
              ? "Habla con claridad. La grabación se detendrá automáticamente al minuto."
              : state === "transcribing"
                ? "Procesando lo que has dicho…"
                : state === "ready"
                  ? showSplitCard
                    ? "Revisa la estructura y las notas antes de guardar."
                    : "Revisa el texto antes de enviarlo."
                  : state === "error"
                    ? "Algo ha ido mal."
                    : "Deteniendo…"}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 flex flex-col gap-4">
          {state === "recording" || state === "stopping" ? (
            <RecordingView
              elapsedMs={elapsedMs}
              stopping={state === "stopping"}
              onStop={onStop}
              onCancel={onCancel}
            />
          ) : null}

          {state === "transcribing" ? <TranscribingView /> : null}

          {state === "ready" && showSplitCard ? (
            <WorkoutSplitCard
              laps={split!.laps}
              lapsStatus={split!.lapsStatus}
              notes={split!.notes}
              disciplineCode={disciplineCode}
              warnings={split!.warnings}
              onConfirm={onConfirmSplit!}
              onCancel={onCancel}
              onEditTranscript={onRetry}
            />
          ) : null}

          {state === "ready" && !showSplitCard ? (
            <ReadyView
              draft={draft}
              onDraftChange={setDraft}
              onSend={() => onSend(draft.trim())}
              onRetry={onRetry}
              onCancel={onCancel}
              hideSend={hideSend}
              onStructure={
                showStructure ? () => onStructure!(draft.trim()) : undefined
              }
              structuring={structuring}
            />
          ) : null}

          {state === "error" ? (
            <ErrorView
              message={error ?? "No hemos podido procesar el audio."}
              onRetry={onRetry}
              onCancel={onCancel}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* Sub-views                                                                   */
/* -------------------------------------------------------------------------- */

function RecordingView({
  elapsedMs,
  stopping,
  onStop,
  onCancel,
}: {
  elapsedMs: number;
  stopping: boolean;
  onStop: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="flex flex-col items-center gap-4 py-4"
      aria-live="polite"
    >
      <div className="relative flex h-24 w-24 items-center justify-center">
        <span
          aria-hidden
          className={cn(
            "absolute inset-0 rounded-full bg-destructive/15",
            !stopping &&
              "animate-ping motion-reduce:animate-none",
          )}
        />
        <span
          aria-hidden
          className="absolute inset-2 rounded-full bg-destructive/25"
        />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-md">
          <Mic className="size-6" aria-hidden />
        </span>
      </div>
      <div className="flex flex-col items-center gap-1">
        <span
          className="font-mono text-2xl tabular-nums text-foreground"
          aria-label={`Tiempo grabado ${formatElapsed(elapsedMs)}`}
        >
          {formatElapsed(elapsedMs)}
        </span>
        <span className="text-xs text-muted-foreground">
          {stopping ? "Deteniendo…" : "Grabando"}
        </span>
      </div>
      <div className="flex w-full max-w-sm gap-2">
        <Button
          type="button"
          variant="ghost"
          className="flex-1"
          onClick={onCancel}
          disabled={stopping}
        >
          <X aria-hidden />
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="flex-1"
          onClick={onStop}
          disabled={stopping}
          autoFocus
        >
          <Square aria-hidden />
          Detener
        </Button>
      </div>
    </div>
  );
}

function TranscribingView() {
  return (
    <div
      className="flex flex-col items-center gap-3 py-8"
      aria-live="polite"
    >
      <Loader2
        className="size-8 animate-spin text-muted-foreground motion-reduce:animate-none"
        aria-hidden
      />
      <span className="text-sm text-muted-foreground">Transcribiendo…</span>
    </div>
  );
}

function ReadyView({
  draft,
  onDraftChange,
  onSend,
  onRetry,
  onCancel,
  hideSend,
  onStructure,
  structuring = false,
}: {
  draft: string;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onRetry: () => void;
  onCancel: () => void;
  hideSend: boolean;
  /** Si se pasa, muestra el botón "Estructurar" (camino split dual-model). */
  onStructure?: () => void;
  structuring?: boolean;
}) {
  const canSend = draft.trim().length > 0;
  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        rows={4}
        className="font-mono text-sm"
        aria-label="Texto transcrito"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          size="sm"
        >
          <X aria-hidden />
          Cancelar
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onRetry}
          size="sm"
        >
          <RotateCcw aria-hidden />
          Volver a grabar
        </Button>
        {onStructure ? (
          <Button
            type="button"
            variant="outline"
            onClick={onStructure}
            size="sm"
            disabled={!canSend || structuring}
          >
            {structuring ? (
              <Loader2 aria-hidden className="animate-spin" />
            ) : (
              <ListTree aria-hidden />
            )}
            Estructurar
          </Button>
        ) : null}
        {hideSend ? null : (
          <Button
            type="button"
            onClick={onSend}
            size="sm"
            disabled={!canSend}
            autoFocus
          >
            <Check aria-hidden />
            Enviar
          </Button>
        )}
      </div>
    </div>
  );
}

function ErrorView({
  message,
  onRetry,
  onCancel,
}: {
  message: string;
  onRetry: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-3" role="alert">
      <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        {message}
      </p>
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          size="sm"
        >
          <X aria-hidden />
          Cerrar
        </Button>
        <Button
          type="button"
          onClick={onRetry}
          size="sm"
          autoFocus
        >
          <RotateCcw aria-hidden />
          Reintentar
        </Button>
      </div>
    </div>
  );
}
