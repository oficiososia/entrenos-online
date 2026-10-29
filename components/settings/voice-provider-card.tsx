"use client";

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  updateVoiceProvider,
  type VoiceProvider,
} from "@/app/(app)/settings/actions";

/**
 * LocalStorage key compartida con el VoiceButton. El componente cliente del
 * dictado lo lee para saber si usar Web Speech API o el endpoint server.
 * Mantener en sync con `components/voice/voice-button.tsx`.
 */
export const VOICE_PROVIDER_STORAGE_KEY = "entrenos.voice.provider";

interface VoiceProviderCardProps {
  initialValue: VoiceProvider;
}

const OPTIONS: Array<{
  value: VoiceProvider;
  label: string;
  description: string;
}> = [
  {
    value: "server",
    label: "Servidor (Whisper)",
    description:
      "Mejor calidad y soporte para español. Requiere conexión a internet.",
  },
  {
    value: "browser",
    label: "Navegador (Web Speech)",
    description:
      "Reconoce en el propio navegador, sin enviar audio. Calidad variable y solo disponible en Chromium o Safari modernos.",
  },
];

export function VoiceProviderCard({ initialValue }: VoiceProviderCardProps) {
  const [value, setValue] = React.useState<VoiceProvider>(initialValue);
  const [pending, startTransition] = React.useTransition();

  // Mirror the server value to localStorage on mount so the VoiceButton
  // (client component) can read the preference without an extra round-trip.
  React.useEffect(() => {
    try {
      window.localStorage.setItem(VOICE_PROVIDER_STORAGE_KEY, initialValue);
    } catch {
      /* noop */
    }
  }, [initialValue]);

  const handleChange = React.useCallback(
    (next: VoiceProvider) => {
      if (next === value) return;
      const previous = value;
      setValue(next);
      try {
        window.localStorage.setItem(VOICE_PROVIDER_STORAGE_KEY, next);
      } catch {
        /* noop */
      }
      startTransition(async () => {
        const res = await updateVoiceProvider(next);
        if (!res.ok) {
          setValue(previous);
          try {
            window.localStorage.setItem(
              VOICE_PROVIDER_STORAGE_KEY,
              previous,
            );
          } catch {
            /* noop */
          }
          toast.error(res.error);
          return;
        }
        toast.success("Preferencia guardada.");
      });
    },
    [value],
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        role="radiogroup"
        aria-label="Proveedor de dictado por voz"
        className="flex flex-col gap-2"
      >
        {OPTIONS.map((option) => {
          const isActive = value === option.value;
          return (
            <Button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isActive}
              variant={isActive ? "default" : "outline"}
              onClick={() => handleChange(option.value)}
              disabled={pending}
              className={cn(
                "h-auto min-h-11 justify-start whitespace-normal px-4 py-3 text-left",
              )}
            >
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{option.label}</span>
                <span
                  className={cn(
                    "text-xs",
                    isActive
                      ? "text-primary-foreground/80"
                      : "text-muted-foreground",
                  )}
                >
                  {option.description}
                </span>
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
