"use client";

/**
 * Fase 4 (D5, diseno.md): esta superficie standalone quedó DEPRECADA como
 * ruta principal. PlanningCopilotPanel es ahora la superficie única de
 * voz+texto+Cmd+K (misma conversación, mismo reducer de `chat-message.tsx`,
 * mismas cards). Este componente sobrevive únicamente como fallback en
 * viewports < lg, donde ese panel no se monta (`hidden lg:flex` en
 * PlanningPageShell). Ver PeriodizationVoiceFab: en >= lg el click delega en
 * `openPlanningCopilot()` y este drawer nunca se abre.
 *
 * NO añadir aquí parsers nuevos de tools (shape_foto_distribution,
 * adjust_plan_volume, adjust_microcycle_load); ese trabajo va en
 * chat-message.tsx (renderToolPart), que ya los cubre y es lo que usa el
 * panel unificado. Este reducer local (`applyStreamEvent` más abajo) solo
 * entiende propose_assignment/propose_microcycle_plan a propósito: es el
 * fallback móvil, no la superficie de referencia.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Loader2,
  Mic,
  Send,
  Sparkles,
  Square,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useVoiceRecorder } from "@/components/voice/use-voice-recorder";
import {
  ProposalCard,
  type ProposalCardData,
} from "@/components/chat/proposal-card";
import {
  ProposalBatchCard,
  type ProposalBatchCardData,
} from "@/components/chat/proposal-batch-card";
import {
  streamChat,
  type UIRequestMessage,
  type UIStreamEvent,
} from "@/lib/chat/sse-client";
import { getOrCreateScratchConversation } from "@/app/(app)/periodization/voice-actions";
import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

interface PeriodizationVoiceDrawerProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  periodizationId: string;
  athleteId: string;
  athleteName: string;
  currentWeekStart?: string;
  /** Zonas del atleta — para mostrar el ritmo real en las propuestas. */
  athleteZones: AthleteDisciplineZones[];
}

type Step =
  | "idle"
  | "recording"
  | "transcribed"
  | "thinking"
  | "tool"
  | "proposed"
  | "error";

interface ToolEvent {
  toolCallId: string;
  name: string;
  status: "running" | "ok" | "error";
  errorText?: string;
  timestamp: number;
}

type ProposalToRender =
  | { kind: "single"; payload: ProposalCardData }
  | { kind: "batch"; payload: ProposalBatchCardData };

/* -------------------------------------------------------------------------- */
/* Tool labels — etiquetas humanas para los chips                              */
/* -------------------------------------------------------------------------- */

const TOOL_LABELS: Record<string, string> = {
  search_workouts: "Buscando entrenos…",
  list_my_athletes: "Listando atletas…",
  get_athlete_profile: "Consultando perfil del atleta…",
  get_active_periodization: "Leyendo periodización activa…",
  summarize_microcycle: "Resumiendo microciclo…",
  propose_assignment: "Preparando propuesta…",
  propose_microcycle_plan: "Generando plan semanal…",
  list_recent_assignments: "Revisando histórico…",
  get_mesocycle_targets: "Consultando objetivos de fase…",
  cancel_proposals_in_batch: "Cancelando propuestas previas…",
};

function toolLabel(name: string): string {
  return TOOL_LABELS[name] ?? name.replace(/_/g, " ");
}

/* -------------------------------------------------------------------------- */
/* Parsers de tool-output (mismo shape que chat-message.tsx)                   */
/* -------------------------------------------------------------------------- */

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

interface ProposeAssignmentOutputShape {
  proposal_id: string;
  scheduled_date: string;
  rationale?: string | null;
  workout_summary: {
    id: number;
    description: string;
    variation_index?: number;
    discipline: string | null;
    zone: string | null;
    objective?: string | null;
    level: number | null;
    target_duration_seconds?: number | null;
    target_volume_meters?: number | null;
  };
}

interface ProposeBatchOutputShape {
  batch_id: string;
  proposals: Array<{
    proposal_id: string;
    scheduled_date: string;
    workout_id: number;
    rationale?: string | null;
  }>;
  hours_total: number;
  distribution_by_discipline: Record<string, number>;
  notes?: string | null;
  warnings?: string[] | null;
}

function parseSingleProposal(
  output: unknown,
): ProposeAssignmentOutputShape | null {
  if (!isObject(output)) return null;
  if (typeof output.proposal_id !== "string") return null;
  if (typeof output.scheduled_date !== "string") return null;
  if (!isObject(output.workout_summary)) return null;
  const w = output.workout_summary;
  if (typeof w.id !== "number") return null;
  if (typeof w.description !== "string") return null;
  return output as unknown as ProposeAssignmentOutputShape;
}

function parseBatchProposal(
  output: unknown,
): ProposeBatchOutputShape | null {
  if (!isObject(output)) return null;
  if (typeof output.batch_id !== "string") return null;
  if (!Array.isArray(output.proposals)) return null;
  if (typeof output.hours_total !== "number") return null;
  if (!isObject(output.distribution_by_discipline)) return null;
  return output as unknown as ProposeBatchOutputShape;
}

function toProposalCardData(
  out: ProposeAssignmentOutputShape,
): ProposalCardData {
  return {
    proposal_id: out.proposal_id,
    scheduled_date: out.scheduled_date,
    rationale: out.rationale ?? null,
    workout_summary: {
      id: out.workout_summary.id,
      description: out.workout_summary.description,
      discipline: out.workout_summary.discipline,
      zone: out.workout_summary.zone,
      objective: out.workout_summary.objective ?? null,
      level: out.workout_summary.level,
      variation_index: out.workout_summary.variation_index,
      target_duration_seconds:
        out.workout_summary.target_duration_seconds ?? null,
      target_volume_meters:
        out.workout_summary.target_volume_meters ?? null,
    },
  };
}

function toBatchCardData(
  out: ProposeBatchOutputShape,
): ProposalBatchCardData {
  return {
    batch_id: out.batch_id,
    proposals: out.proposals.map((p) => ({
      proposal_id: p.proposal_id,
      scheduled_date: p.scheduled_date,
      workout_id: p.workout_id,
      rationale: p.rationale ?? null,
    })),
    hours_total: out.hours_total,
    distribution_by_discipline: out.distribution_by_discipline,
    warnings: out.warnings ?? null,
    notes: out.notes ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Contexto -> prefijo del mensaje                                             */
/* -------------------------------------------------------------------------- */

function buildContextualMessage(opts: {
  athleteName: string;
  athleteId: string;
  periodizationId: string;
  currentWeekStart?: string;
  transcript: string;
}): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const lines = [
    "[Contexto]",
    `- Atleta: ${opts.athleteName} (id ${opts.athleteId})`,
    `- Periodización: ${opts.periodizationId}` +
      (opts.currentWeekStart
        ? `, semana visible: ${opts.currentWeekStart}`
        : ""),
    `- Hoy es: ${todayIso}`,
    "",
    "[Orden]",
    opts.transcript,
  ];
  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/* Componente                                                                  */
/* -------------------------------------------------------------------------- */

export function PeriodizationVoiceDrawer({
  open,
  onOpenChange,
  periodizationId,
  athleteId,
  athleteName,
  currentWeekStart,
  athleteZones,
}: PeriodizationVoiceDrawerProps) {
  const router = useRouter();

  const [step, setStep] = React.useState<Step>("idle");
  const [transcriptDraft, setTranscriptDraft] = React.useState<string>("");
  const [toolEvents, setToolEvents] = React.useState<ToolEvent[]>([]);
  const [assistantText, setAssistantText] = React.useState<string>("");
  const [proposalToRender, setProposalToRender] =
    React.useState<ProposalToRender | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);

  // Voice recorder — solo lo usamos para grabar/transcribir. La transcripción
  // pasa al estado local; NO se envía directo a la IA.
  const recorder = useVoiceRecorder({
    onTranscript: (text) => {
      setTranscriptDraft(text);
      setStep("transcribed");
    },
    onError: (msg) => {
      setErrorMsg(msg);
      setStep("error");
    },
  });

  /* ---------------------------- reset al abrir/cerrar --------------------- */

  React.useEffect(() => {
    if (!open) {
      // Al cerrar, cancela cualquier stream y limpia.
      abortRef.current?.abort();
      abortRef.current = null;
      recorder.cancel();
      setStep("idle");
      setTranscriptDraft("");
      setToolEvents([]);
      setAssistantText("");
      setProposalToRender(null);
      setErrorMsg(null);
    }
    // Depend ONLY on `open`. The `recorder` object is a fresh reference every
    // render (its `state`/`elapsedMs` change), and recorder.cancel() itself sets
    // recorder state — so listing `recorder` here caused an infinite
    // render → cancel → setState → render loop ("Maximum update depth exceeded")
    // that pegged the CPU on every /periodization load (drawer closed by default).
    // recorder.cancel is a stable useCallback, so the closure is safe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /* ---------------------------- grabación --------------------------------- */

  const handleStartRecording = React.useCallback(() => {
    setErrorMsg(null);
    setStep("recording");
    void recorder.start();
  }, [recorder]);

  const handleStopRecording = React.useCallback(() => {
    recorder.stop();
  }, [recorder]);

  const handleCancelRecording = React.useCallback(() => {
    recorder.cancel();
    setStep("idle");
  }, [recorder]);

  /* ---------------------------- envío a la IA ----------------------------- */

  const handleSendToAI = React.useCallback(async () => {
    const order = transcriptDraft.trim();
    if (order.length === 0) return;

    setStep("thinking");
    setToolEvents([]);
    setAssistantText("");
    setProposalToRender(null);
    setErrorMsg(null);

    // 1. Obtén conversación (reutilizable por atleta).
    const conv = await getOrCreateScratchConversation({ athleteName });
    if (!conv.ok) {
      setErrorMsg(conv.error);
      setStep("error");
      return;
    }

    // 2. Construye el mensaje con contexto.
    const finalText = buildContextualMessage({
      athleteName,
      athleteId,
      periodizationId,
      currentWeekStart,
      transcript: order,
    });

    const requestMessages: UIRequestMessage[] = [
      {
        id: `local-${Date.now()}`,
        role: "user",
        parts: [{ type: "text", text: finalText }],
      },
    ];

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const stream = streamChat({
        conversationId: conv.conversation_id,
        messages: requestMessages,
        signal: controller.signal,
        // EL CONTEXTO VIAJA APARTE, no solo dentro del texto. El preámbulo
        // `[Contexto]` de arriba lo lee el MODELO; esto lo lee el SERVIDOR, que
        // es quien decide con ello tres cosas que el texto no puede tocar:
        // resolver la metodología activa del plan, declararle el atleta al
        // agente, y dejar abierta la rama que desvía un turno de natación a
        // Swim Pro. Sin esto el cajón caía en el último `else` de la ruta:
        // planificación a secas, sin metodología y sin desvío posible.
        planningContext: {
          surface: "planning",
          athleteId,
          athleteName,
          periodizationId,
        },
      });

      for await (const ev of stream) {
        applyStreamEvent(ev, {
          setStep,
          setAssistantText,
          setToolEvents,
          setProposalToRender,
          setErrorMsg,
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // Esperado al cerrar.
      } else {
        const msg = mensajeParaElCoach(err, "No he podido procesar lo que has dictado");
        setErrorMsg(msg);
        setStep("error");
      }
    } finally {
      abortRef.current = null;
    }
  }, [
    transcriptDraft,
    athleteName,
    athleteId,
    periodizationId,
    currentWeekStart,
  ]);

  /* ---------------------------- reset post-acción ------------------------- */

  const handleNewOrder = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStep("idle");
    setTranscriptDraft("");
    setToolEvents([]);
    setAssistantText("");
    setProposalToRender(null);
    setErrorMsg(null);
  }, []);

  // Tras aceptar/rechazar dentro del drawer, queremos que el timeline RSC
  // se rehidrate. Las server actions ya hacen revalidatePath; con esto
  // forzamos también el refresh en el router cliente.
  const refreshTimeline = React.useCallback(() => {
    router.refresh();
  }, [router]);

  /* ---------------------------- render ------------------------------------ */

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[80vh] gap-0 overflow-y-auto px-4 pb-6 pt-5 sm:mx-auto sm:max-w-2xl sm:rounded-t-2xl"
      >
        <SheetHeader className="p-0">
          <SheetTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-muted-foreground" aria-hidden />
            Asistente de planificación
          </SheetTitle>
          <SheetDescription>
            {athleteName}
            {currentWeekStart ? ` · semana ${currentWeekStart}` : null}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 flex flex-col gap-4">
          {step === "idle" ? (
            <IdleView onStart={handleStartRecording} />
          ) : null}

          {step === "recording" ? (
            <RecordingView
              elapsedMs={recorder.elapsedMs}
              transcribing={recorder.state === "transcribing"}
              onStop={handleStopRecording}
              onCancel={handleCancelRecording}
            />
          ) : null}

          {step === "transcribed" ? (
            <TranscribedView
              draft={transcriptDraft}
              onDraftChange={setTranscriptDraft}
              onRetry={handleStartRecording}
              onSend={() => {
                void handleSendToAI();
              }}
            />
          ) : null}

          {step === "thinking" || step === "tool" ? (
            <ThinkingView
              toolEvents={toolEvents}
              assistantText={assistantText}
            />
          ) : null}

          {step === "proposed" ? (
            <ProposedView
              assistantText={assistantText}
              toolEvents={toolEvents}
              proposal={proposalToRender}
              athleteZones={athleteZones}
              onNewOrder={handleNewOrder}
              onAfterAction={refreshTimeline}
            />
          ) : null}

          {step === "error" ? (
            <ErrorView
              message={errorMsg ?? "Algo ha fallado."}
              onRetry={() => {
                if (transcriptDraft.trim().length > 0) {
                  void handleSendToAI();
                } else {
                  handleStartRecording();
                }
              }}
              onCancel={() => onOpenChange(false)}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* applyStreamEvent — reducer compartido entre el async loop y el state       */
/* -------------------------------------------------------------------------- */

interface StreamHandlers {
  setStep: React.Dispatch<React.SetStateAction<Step>>;
  setAssistantText: React.Dispatch<React.SetStateAction<string>>;
  setToolEvents: React.Dispatch<React.SetStateAction<ToolEvent[]>>;
  setProposalToRender: React.Dispatch<
    React.SetStateAction<ProposalToRender | null>
  >;
  setErrorMsg: React.Dispatch<React.SetStateAction<string | null>>;
}

function applyStreamEvent(ev: UIStreamEvent, h: StreamHandlers): void {
  switch (ev.type) {
    case "text-start":
      // nada que hacer aún; el texto se acumula en deltas.
      return;
    case "text-delta":
      h.setAssistantText((prev) => prev + ev.delta);
      return;
    case "text-end":
      return;
    case "tool-start": {
      h.setStep((prev) => (prev === "proposed" ? prev : "tool"));
      h.setToolEvents((prev) => {
        if (prev.some((t) => t.toolCallId === ev.toolCallId)) return prev;
        return [
          ...prev,
          {
            toolCallId: ev.toolCallId,
            name: ev.toolName,
            status: "running",
            timestamp: Date.now(),
          },
        ];
      });
      return;
    }
    case "tool-input-available": {
      // Asegura que el chip exista y que su nombre esté presente (algunos
      // chunks llegan con el name solo en input-available).
      h.setToolEvents((prev) => {
        const idx = prev.findIndex(
          (t) => t.toolCallId === ev.toolCallId,
        );
        if (idx === -1) {
          return [
            ...prev,
            {
              toolCallId: ev.toolCallId,
              name: ev.toolName,
              status: "running",
              timestamp: Date.now(),
            },
          ];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], name: ev.toolName };
        return next;
      });
      return;
    }
    case "tool-output": {
      h.setToolEvents((prev) =>
        prev.map((t) =>
          t.toolCallId === ev.toolCallId ? { ...t, status: "ok" } : t,
        ),
      );

      // Si es propose_assignment o propose_microcycle_plan -> propuesta.
      if (ev.toolName === "propose_assignment") {
        const parsed = parseSingleProposal(ev.output);
        if (parsed) {
          h.setProposalToRender({
            kind: "single",
            payload: toProposalCardData(parsed),
          });
          h.setStep("proposed");
        }
      } else if (ev.toolName === "propose_microcycle_plan") {
        const parsed = parseBatchProposal(ev.output);
        if (parsed) {
          h.setProposalToRender({
            kind: "batch",
            payload: toBatchCardData(parsed),
          });
          h.setStep("proposed");
        }
      }
      return;
    }
    case "tool-error": {
      h.setToolEvents((prev) =>
        prev.map((t) =>
          t.toolCallId === ev.toolCallId
            ? { ...t, status: "error", errorText: ev.error }
            : t,
        ),
      );
      return;
    }
    case "stream-error": {
      h.setErrorMsg(ev.error);
      h.setStep("error");
      return;
    }
    case "finish": {
      // Si no hubo propuesta, cae a un estado terminal "proposed" con solo
      // texto del asistente para que el coach pueda leer la respuesta.
      h.setStep((prev) =>
        prev === "thinking" || prev === "tool" ? "proposed" : prev,
      );
      return;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Vistas                                                                      */
/* -------------------------------------------------------------------------- */

function IdleView({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
        <Mic className="size-8 text-muted-foreground" aria-hidden />
      </div>
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-sm font-medium text-foreground">
          ¿Qué quieres planificar?
        </p>
        <p className="text-xs text-muted-foreground">
          Dicta una orden, por ejemplo: &ldquo;Añade un rodaje suave el
          viernes&rdquo;.
        </p>
      </div>
      <Button type="button" onClick={onStart} autoFocus>
        <Mic aria-hidden />
        Empezar dictado
      </Button>
    </div>
  );
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(total / 60)
    .toString()
    .padStart(2, "0");
  const ss = (total % 60).toString().padStart(2, "0");
  return `${mm}:${ss}`;
}

function RecordingView({
  elapsedMs,
  transcribing,
  onStop,
  onCancel,
}: {
  elapsedMs: number;
  transcribing: boolean;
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
            !transcribing && "animate-ping motion-reduce:animate-none",
          )}
        />
        <span
          aria-hidden
          className="absolute inset-2 rounded-full bg-destructive/25"
        />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-md">
          {transcribing ? (
            <Loader2 className="size-6 animate-spin" aria-hidden />
          ) : (
            <Mic className="size-6" aria-hidden />
          )}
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
          {transcribing ? "Transcribiendo…" : "Grabando"}
        </span>
      </div>
      <div className="flex w-full max-w-sm gap-2">
        <Button
          type="button"
          variant="ghost"
          className="flex-1"
          onClick={onCancel}
          disabled={transcribing}
        >
          <X aria-hidden />
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="flex-1"
          onClick={onStop}
          disabled={transcribing}
          autoFocus
        >
          <Square aria-hidden />
          Detener
        </Button>
      </div>
    </div>
  );
}

function TranscribedView({
  draft,
  onDraftChange,
  onRetry,
  onSend,
}: {
  draft: string;
  onDraftChange: (v: string) => void;
  onRetry: () => void;
  onSend: () => void;
}) {
  const canSend = draft.trim().length > 0;
  return (
    <div className="flex flex-col gap-3">
      <label
        htmlFor="periodization-voice-draft"
        className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
      >
        Tu orden
      </label>
      <Textarea
        id="periodization-voice-draft"
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        rows={4}
        className="font-mono text-sm"
        aria-label="Texto transcrito"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetry}
        >
          <Mic aria-hidden />
          Volver a grabar
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onSend}
          disabled={!canSend}
          autoFocus
        >
          <Send aria-hidden />
          Enviar a la IA
        </Button>
      </div>
    </div>
  );
}

function ThinkingView({
  toolEvents,
  assistantText,
}: {
  toolEvents: ToolEvent[];
  assistantText: string;
}) {
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2
          className="size-3.5 animate-spin motion-reduce:animate-none"
          aria-hidden
        />
        <span>La IA está pensando…</span>
      </div>

      {toolEvents.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {toolEvents.map((t) => (
            <li key={t.toolCallId}>
              <ToolChip event={t} />
            </li>
          ))}
        </ul>
      ) : null}

      {assistantText.length > 0 ? (
        <div className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
          <p className="whitespace-pre-wrap break-words">{assistantText}</p>
        </div>
      ) : null}
    </div>
  );
}

function ToolChip({ event }: { event: ToolEvent }) {
  const label = toolLabel(event.name);
  return (
    <div
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
        event.status === "running" &&
          "border-border bg-muted text-muted-foreground",
        event.status === "ok" &&
          "border-border bg-card text-foreground",
        event.status === "error" &&
          "border-destructive/40 bg-destructive/10 text-destructive",
      )}
    >
      {event.status === "running" ? (
        <Loader2
          className="size-3 animate-spin motion-reduce:animate-none"
          aria-hidden
        />
      ) : event.status === "ok" ? (
        <Check className="size-3" aria-hidden />
      ) : (
        <AlertTriangle className="size-3" aria-hidden />
      )}
      <span>{label}</span>
      {event.status === "error" && event.errorText ? (
        <span className="text-xs opacity-70">— {event.errorText}</span>
      ) : null}
    </div>
  );
}

function ProposedView({
  assistantText,
  toolEvents,
  proposal,
  athleteZones,
  onNewOrder,
  onAfterAction,
}: {
  assistantText: string;
  toolEvents: ToolEvent[];
  proposal: ProposalToRender | null;
  athleteZones: AthleteDisciplineZones[];
  onNewOrder: () => void;
  onAfterAction: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {/* Resumen de tools en colapsable */}
      {toolEvents.length > 0 ? (
        <details className="group rounded-md border border-border bg-card text-xs">
          <summary className="flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-muted-foreground hover:text-foreground">
            <ChevronDown
              aria-hidden
              className="size-3 transition-transform group-open:rotate-180"
            />
            <span>
              {toolEvents.length} paso{toolEvents.length === 1 ? "" : "s"} de
              la IA
            </span>
          </summary>
          <ul className="flex flex-col gap-1 px-3 pb-2.5 pt-1">
            {toolEvents.map((t) => (
              <li key={t.toolCallId}>
                <ToolChip event={t} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* Texto del asistente (si lo hay) */}
      {assistantText.length > 0 ? (
        <div className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
          <p className="whitespace-pre-wrap break-words">{assistantText}</p>
        </div>
      ) : null}

      {/* Render de la propuesta */}
      {proposal?.kind === "single" ? (
        <ProposalActionWrapper onActionDone={onAfterAction}>
          <ProposalCard proposal={proposal.payload} athleteZones={athleteZones} />
        </ProposalActionWrapper>
      ) : null}
      {proposal?.kind === "batch" ? (
        <ProposalActionWrapper onActionDone={onAfterAction}>
          <ProposalBatchCard batch={proposal.payload} athleteZones={athleteZones} />
        </ProposalActionWrapper>
      ) : null}

      {proposal === null && assistantText.length === 0 ? (
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
          La IA no propuso ninguna asignación. Prueba con otra orden.
        </p>
      ) : null}

      {/* Pie: nueva orden */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onNewOrder}
        >
          <Wand2 aria-hidden />
          Nueva orden
        </Button>
      </div>
    </div>
  );
}

/**
 * Wrapper para refrescar el RSC del timeline tras una acción accept/reject/
 * undo dentro de las cards. Las cards de F5 llaman a server actions que ya
 * hacen `revalidatePath`, pero el `router.refresh()` cliente es lo que
 * fuerza a Next a re-renderizar la página actual con datos frescos.
 *
 * Detectamos la acción observando los toasts de Sonner: el ProposalCard
 * dispara `toast.success("Propuesta aceptada.")` o similares. Sonner no
 * expone hooks de "después del toast", así que en su lugar refrescamos en
 * un `MutationObserver` ligero del DOM. Más simple: refrescamos cada vez
 * que el wrapper detecta un click en uno de los botones de acción dentro
 * de las cards.
 */
function ProposalActionWrapper({
  children,
  onActionDone,
}: {
  children: React.ReactNode;
  onActionDone: () => void;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // Cuando el usuario pulsa Aceptar/Rechazar/Deshacer en cualquier botón
    // interno, programamos un refresh con un pequeño debounce para dar
    // tiempo a que la server action termine y revalide.
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest("button");
      if (!btn) return;
      const label = (btn.getAttribute("aria-label") ?? btn.textContent ?? "")
        .toLowerCase();
      if (
        label.includes("aceptar") ||
        label.includes("rechazar") ||
        label.includes("confirmar") ||
        label.includes("deshacer")
      ) {
        // Pequeño delay para dejar que la mutación se confirme.
        window.setTimeout(() => {
          onActionDone();
        }, 600);
      }
    };
    root.addEventListener("click", handler);
    return () => {
      root.removeEventListener("click", handler);
    };
  }, [onActionDone]);

  return <div ref={ref}>{children}</div>;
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
      <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{message}</span>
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
        <Button type="button" onClick={onRetry} size="sm" autoFocus>
          <Undo2 aria-hidden />
          Reintentar
        </Button>
      </div>
    </div>
  );
}
