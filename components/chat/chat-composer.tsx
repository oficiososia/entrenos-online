"use client";

import * as React from "react";
import { Send, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface ChatComposerProps {
  disabled?: boolean;
  streaming?: boolean;
  onSubmit: (text: string) => void;
  onStop?: () => void;
}

export function ChatComposer({
  disabled,
  streaming,
  onSubmit,
  onStop,
}: ChatComposerProps) {
  const [value, setValue] = React.useState("");
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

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

  const submit = React.useCallback(() => {
    const text = value.trim();
    if (text.length === 0 || disabled) return;
    onSubmit(text);
    setValue("");
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.focus();
    }
  }, [value, disabled, onSubmit]);

  return (
    <div className="shrink-0 border-t border-border bg-background">
      <form
        className="mx-auto flex w-full max-w-3xl items-end gap-2 px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Textarea
          ref={textareaRef}
          rows={1}
          value={value}
          placeholder="Pregúntame por workouts, atletas o propuestas de asignación…"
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
