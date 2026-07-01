"use client";

import * as React from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DictationOverlay } from "@/components/voice/dictation-overlay";
import {
  useVoiceRecorder,
  type RecorderState,
} from "@/components/voice/use-voice-recorder";
import { VOICE_PROVIDER_STORAGE_KEY } from "@/components/settings/voice-provider-card";

/**
 * Lee la preferencia "voice_provider" persistida por VoiceProviderCard. Por
 * defecto "server". Solo afecta a la decisión local del componente — el
 * fallback siempre es servidor.
 */
function readVoiceProvider(): "server" | "browser" {
  if (typeof window === "undefined") return "server";
  try {
    const v = window.localStorage.getItem(VOICE_PROVIDER_STORAGE_KEY);
    return v === "browser" ? "browser" : "server";
  } catch {
    return "server";
  }
}

interface WebSpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: Event) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onend: (() => void) | null;
}

interface WebSpeechCtor {
  new (): WebSpeechRecognitionLike;
}

function getWebSpeechCtor(): WebSpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: WebSpeechCtor;
    webkitSpeechRecognition?: WebSpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface VoiceButtonProps {
  variant: "inline" | "fab";
  conversationId?: string;
  /**
   * Llamado con el texto transcrito DESPUÉS de la confirmación del usuario
   * (botón "Enviar" en el overlay) en modo "fab", o inmediatamente al
   * obtenerse la transcripción en modo "inline".
   */
  onTranscript: (text: string) => void;
  onError?: (error: string) => void;
  disabled?: boolean;
  /**
   * Si true, mantiene el overlay abierto al recibir la transcripción y
   * exige confirmación explícita (botón "Enviar"). Default: depende del
   * variant — inline=false (entrega directa), fab=true (confirmación).
   */
  confirmBeforeSend?: boolean;
  /**
   * Token que, al cambiar (cualquier valor distinto del anterior), dispara
   * el inicio de grabación programáticamente, sin necesitar un clic. Usado
   * por el push-to-talk de PlanningCopilotPanel (Fase 4, §3.2 diseno.md):
   * el coach mantiene pulsada la barra espaciadora y el panel incrementa
   * este token en vez de simular un clic en el botón.
   */
  startSignal?: number;
  /** Igual que `startSignal` pero para detener la grabación (al soltar la tecla). */
  stopSignal?: number;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function isOverlayState(s: RecorderState): boolean {
  return (
    s === "recording" ||
    s === "stopping" ||
    s === "transcribing" ||
    s === "ready" ||
    s === "error"
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function VoiceButton({
  variant,
  conversationId,
  onTranscript,
  onError,
  disabled,
  confirmBeforeSend,
  startSignal,
  stopSignal,
}: VoiceButtonProps) {
  const requireConfirm = confirmBeforeSend ?? variant === "fab";

  // For inline mode without confirm, we deliver immediately to onTranscript
  // and auto-close the overlay. For fab/confirm mode, we hold at "ready" and
  // wait for the user to press Send.
  const recorder = useVoiceRecorder({
    conversationId,
    onTranscript: (text) => {
      if (!requireConfirm) {
        onTranscript(text);
      }
      // else: handled by DictationOverlay onSend below.
    },
    onError: (msg) => {
      toast.error(msg);
      onError?.(msg);
    },
  });

  // Auto-close overlay after a successful inline transcript.
  React.useEffect(() => {
    if (!requireConfirm && recorder.state === "ready") {
      // Give a brief moment so the user sees the transition; reset cleanly.
      const t = setTimeout(() => recorder.reset(), 50);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [requireConfirm, recorder]);

  const overlayOpen = isOverlayState(recorder.state);

  // Web Speech ref (solo se inicializa si el usuario eligió "browser").
  const webSpeechRef = React.useRef<WebSpeechRecognitionLike | null>(null);
  const [webSpeechActive, setWebSpeechActive] = React.useState(false);

  const stopWebSpeech = React.useCallback(() => {
    const sr = webSpeechRef.current;
    if (!sr) return;
    try {
      sr.stop();
    } catch {
      /* noop */
    }
  }, []);

  const startWebSpeech = React.useCallback((): boolean => {
    const Ctor = getWebSpeechCtor();
    if (!Ctor) return false;
    try {
      const sr = new Ctor();
      sr.lang = "es-ES";
      sr.interimResults = false;
      sr.continuous = false;
      let finalText = "";
      sr.onresult = (event: Event) => {
        const ev = event as unknown as {
          results: ArrayLike<ArrayLike<{ transcript: string }>>;
        };
        const results = ev.results;
        for (let i = 0; i < results.length; i++) {
          const alt = results[i][0];
          if (alt?.transcript) finalText += alt.transcript;
        }
      };
      sr.onerror = (event: Event) => {
        const ev = event as unknown as { error?: string };
        console.error("[VoiceButton] web speech error", ev.error);
        toast.error("No hemos podido reconocer la voz en el navegador.");
        setWebSpeechActive(false);
        webSpeechRef.current = null;
      };
      sr.onend = () => {
        setWebSpeechActive(false);
        webSpeechRef.current = null;
        const trimmed = finalText.trim();
        if (trimmed.length > 0) {
          onTranscript(trimmed);
        }
      };
      webSpeechRef.current = sr;
      setWebSpeechActive(true);
      sr.start();
      return true;
    } catch (err) {
      console.error("[VoiceButton] web speech start failed", err);
      webSpeechRef.current = null;
      setWebSpeechActive(false);
      return false;
    }
  }, [onTranscript]);

  const handleClick = React.useCallback(() => {
    if (disabled) return;
    if (webSpeechActive) {
      stopWebSpeech();
      return;
    }
    if (recorder.state === "recording") {
      recorder.stop();
      return;
    }
    if (recorder.state === "idle" || recorder.state === "error") {
      const provider = readVoiceProvider();
      if (provider === "browser") {
        const ok = startWebSpeech();
        if (ok) return;
        toast.warning(
          "Tu navegador no soporta Web Speech. Usamos el servidor.",
        );
        // fallthrough to server recorder
      }
      void recorder.start();
    }
  }, [
    disabled,
    recorder,
    startWebSpeech,
    stopWebSpeech,
    webSpeechActive,
  ]);

  // Push-to-talk programático: cuando `startSignal` cambia, arranca la
  // grabación como si el coach hubiera pulsado el botón (sin duplicar la
  // lógica de arranque de handleClick). Ignora el primer render (evita
  // arrancar solo porque el prop pasó de undefined a 0).
  const lastStartSignalRef = React.useRef<number | undefined>(startSignal);
  React.useEffect(() => {
    if (startSignal === undefined) return;
    if (lastStartSignalRef.current === startSignal) return;
    lastStartSignalRef.current = startSignal;
    if (disabled || webSpeechActive || recorder.state !== "idle") return;
    const provider = readVoiceProvider();
    if (provider === "browser") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacciona al token externo startSignal (push-to-talk), no a un cambio de props derivable en render
      const ok = startWebSpeech();
      if (ok) return;
    }
    void recorder.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startSignal]);

  const lastStopSignalRef = React.useRef<number | undefined>(stopSignal);
  React.useEffect(() => {
    if (stopSignal === undefined) return;
    if (lastStopSignalRef.current === stopSignal) return;
    lastStopSignalRef.current = stopSignal;
    if (webSpeechActive) {
      stopWebSpeech();
      return;
    }
    if (recorder.state === "recording") recorder.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopSignal]);

  // Limpieza al desmontar — no dejes el SpeechRecognition vivo.
  React.useEffect(() => {
    return () => {
      const sr = webSpeechRef.current;
      if (sr) {
        try {
          sr.abort();
        } catch {
          /* noop */
        }
      }
    };
  }, []);

  const handleSend = React.useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return;
      onTranscript(trimmed);
      recorder.reset();
    },
    [onTranscript, recorder],
  );

  const handleRetry = React.useCallback(() => {
    recorder.reset();
    void recorder.start();
  }, [recorder]);

  const recording = recorder.state === "recording" || webSpeechActive;
  const busy =
    recorder.state === "requesting-permission" ||
    recorder.state === "transcribing" ||
    recorder.state === "stopping";

  if (variant === "inline") {
    return (
      <>
        <Button
          type="button"
          variant={recording ? "destructive" : "ghost"}
          size="icon"
          aria-label={recording ? "Detener dictado" : "Dictar mensaje"}
          aria-pressed={recording}
          aria-live="polite"
          onClick={handleClick}
          disabled={disabled || busy}
          className={cn(
            recording &&
              "relative animate-pulse motion-reduce:animate-none",
          )}
        >
          {recording ? (
            <Square className="size-4" aria-hidden />
          ) : (
            <Mic className="size-4" aria-hidden />
          )}
        </Button>
        <DictationOverlay
          open={overlayOpen}
          state={
            recorder.state === "requesting-permission"
              ? "recording"
              : (recorder.state as Exclude<
                  RecorderState,
                  "idle" | "requesting-permission"
                >)
          }
          transcript={recorder.transcript}
          error={recorder.error}
          elapsedMs={recorder.elapsedMs}
          onSend={handleSend}
          onCancel={() => recorder.cancel()}
          onStop={() => recorder.stop()}
          onRetry={handleRetry}
          hideSend={!requireConfirm}
        />
      </>
    );
  }

  // FAB
  return (
    <>
      <Button
        type="button"
        size="icon-lg"
        aria-label={recording ? "Detener dictado" : "Dictar a la IA"}
        aria-pressed={recording}
        aria-live="polite"
        onClick={handleClick}
        disabled={disabled || busy}
        className={cn(
          "fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full shadow-lg transition-transform hover:scale-105 focus-visible:scale-105",
          recording &&
            "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        )}
      >
        <span className="relative inline-flex items-center justify-center">
          {recording ? (
            <>
              <span
                aria-hidden
                className="absolute inset-[-8px] rounded-full bg-destructive/30 motion-reduce:hidden animate-ping"
              />
              <Square className="size-6" aria-hidden />
            </>
          ) : (
            <Mic className="size-6" aria-hidden />
          )}
        </span>
      </Button>
      <DictationOverlay
        open={overlayOpen}
        state={
          recorder.state === "requesting-permission"
            ? "recording"
            : (recorder.state as Exclude<
                RecorderState,
                "idle" | "requesting-permission"
              >)
        }
        transcript={recorder.transcript}
        error={recorder.error}
        elapsedMs={recorder.elapsedMs}
        onSend={handleSend}
        onCancel={() => recorder.cancel()}
        onStop={() => recorder.stop()}
        onRetry={handleRetry}
        hideSend={!requireConfirm}
      />
    </>
  );
}
