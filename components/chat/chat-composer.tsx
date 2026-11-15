"use client";

import * as React from "react";
import { Send, Square } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { VoiceButton } from "@/components/voice/voice-button";

/**
 * Key shared with `PeriodizationVoiceFab`. When the FAB stashes a dictated
 * message here, the composer picks it up on mount and pre-fills the textarea
 * so the coach can review and send it.
 */
const VOICE_PREFILL_STORAGE_KEY = "entrenos.voice.prefill";

interface ChatComposerProps {
  conversationId?: string;
  disabled?: boolean;
  streaming?: boolean;
  onSubmit: (text: string) => void;
  onStop?: () => void;
  /**
   * Texto a precargar en el textarea (controlado por el padre). Cuando cambia
   * y no está vacío, sustituye el valor actual y enfoca. Útil para los
   * starter prompts del empty state.
   */
  prefill?: string;
  /**
   * Push-to-talk (Fase 4, §3.2 diseno.md): tokens que, al cambiar, arrancan
   * o detienen la grabación del VoiceButton inline sin pasar por un clic.
   * El padre (PlanningCopilotPanel) los incrementa en keydown/keyup de
   * `Espacio` cuando el panel tiene el foco.
   */
  voiceStartSignal?: number;
  voiceStopSignal?: number;
}

export function ChatComposer({
  conversationId,
  disabled,
  streaming,
  onSubmit,
  onStop,
  prefill,
  voiceStartSignal,
  voiceStopSignal,
}: ChatComposerProps) {
  const [value, setValue] = React.useState("");
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  // Último valor de `prefill` visto, y último aplicado (este se limpia al enviar).
  const [prefillVisto, setPrefillVisto] = React.useState<string | undefined>(undefined);
  const [lastPrefill, setLastPrefill] = React.useState<string | undefined>(undefined);
  // Cuenta de veces que hay que enfocar el textarea tras un prefill.
  const [enfocar, setEnfocar] = React.useState(0);

  // Auto-grow up to ~6 lines.
  const autoResize = React.useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = 200;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  }, []);

  React.useEffect(() => {
    autoResize();
  }, [value, autoResize]);

  // Prefill controlado por el padre (starter prompts). Solo aplica cuando el
  // valor cambia y es no vacío. Sustituye el valor actual y enfoca. Se ajusta
  // durante el render (estado que depende de una prop), no en un efecto.
  if (prefill !== prefillVisto) {
    setPrefillVisto(prefill);
    if (prefill !== undefined && prefill !== lastPrefill) {
      setLastPrefill(prefill);
      if (prefill.trim().length > 0) {
        setValue(prefill);
        setEnfocar((n) => n + 1);
      }
    }
  }
  React.useEffect(() => {
    if (enfocar === 0) return;
    const marco = requestAnimationFrame(() => textareaRef.current?.focus());
    return () => cancelAnimationFrame(marco);
  }, [enfocar]);

  // One-time: pick up any voice dictation parked in sessionStorage by the
  // periodization FAB. We clear the key so it doesn't leak across pages.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stashed = sessionStorage.getItem(VOICE_PREFILL_STORAGE_KEY);
      if (stashed && stashed.trim().length > 0) {
        sessionStorage.removeItem(VOICE_PREFILL_STORAGE_KEY);
        sessionStorage.removeItem("entrenos.voice.prefill.context");
        // El texto entra y se enfoca el textarea en el siguiente fotograma
        // (no de forma síncrona en el efecto): el usuario queda a un Enter de enviar.
        requestAnimationFrame(() => {
          setValue((prev) => (prev.length > 0 ? prev : stashed));
          textareaRef.current?.focus();
        });
      }
    } catch (err) {
      console.warn("[ChatComposer] prefill read failed", err);
    }
  }, []);

  const submit = React.useCallback(() => {
    const text = value.trim();
    if (text.length === 0) return;
    // El copiloto todavía está respondiendo: no encolamos un segundo turno,
    // pero el texto NO se pierde (se queda en el textarea) y avisamos al coach
    // de por qué su Enter no ha enviado. Antes, este caso era un `return` mudo:
    // parecía que el mensaje se había ido cuando en realidad se ignoró.
    if (streaming) {
      toast.info("Espera a que termine la respuesta o pulsa «Detener».");
      return;
    }
    if (disabled) return;
    onSubmit(text);
    setValue("");
    // Permite repetir el mismo prefill después de enviar.
    setLastPrefill(undefined);
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.focus();
    }
  }, [value, disabled, streaming, onSubmit]);

  const handleVoiceTranscript = React.useCallback((text: string) => {
    setValue((prev) => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return prev;
      return prev.length > 0 ? `${prev} ${trimmed}` : trimmed;
    });
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  return (
    <div className="shrink-0 border-t border-border bg-background">
      <form
        className="mx-auto flex w-full max-w-3xl items-end gap-2 px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <VoiceButton
          variant="inline"
          conversationId={conversationId}
          onTranscript={handleVoiceTranscript}
          disabled={disabled && !streaming}
          startSignal={voiceStartSignal}
          stopSignal={voiceStopSignal}
        />
        <Textarea
          ref={textareaRef}
          rows={1}
          value={value}
          placeholder="Pregúntame por entrenos, atletas o qué ponerle a alguien…"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          disabled={disabled && !streaming}
          className={cn(
            "max-h-[200px] min-h-[40px] resize-none",
          )}
        />
        {streaming ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Detener"
            onClick={() => onStop?.()}
          >
            <Square className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            disabled={disabled || value.trim().length === 0}
            aria-label="Enviar"
          >
            <Send className="size-4" aria-hidden />
          </Button>
        )}
      </form>
      <p className="pb-3 text-center text-[10px] text-muted-foreground">
        Enter para enviar · Shift + Enter para salto de línea
      </p>
    </div>
  );
}
