"use client";

/**
 * Guía "qué decir por voz" del alta conversacional de periodización.
 *
 * El entrenador puede dictar el plan ENTERO de una sola vez; esta tarjeta le da
 * el patrón mental (un ejemplo real completo, copiable) y la lista de campos que
 * el copiloto entiende, para que sepa qué mencionar. Pensada para VOZ: el ejemplo
 * son frases naturales, no `campo: valor`.
 *
 * Es un acompañante del chat (columna izquierda de conversational-periodization),
 * colapsable para no robar espacio a la conversación.
 */

import * as React from "react";
import {
  ChevronDown,
  ClipboardCheck,
  Copy,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Ejemplo canónico: una sola frase natural que rellena TODOS los campos del
 * borrador. Es la fuente única (se muestra y se copia). Cubre, en orden:
 * atleta, prueba (deduce deporte + distancia), prioridad, inicio, fin, horas,
 * metodología, días de entrenamiento y preferencias.
 */
export const VOICE_EXAMPLE =
  "Para Miguel Benito, prepara el Ironman de Vitoria como prueba principal. " +
  "Empieza el 1 de septiembre de 2026 y compite el 30 de mayo de 2027. " +
  "Serán unas 15 horas a la semana con metodología Cejuela. " +
  "Entrena martes, jueves, sábado y domingo; tiene poco tiempo entre semana, " +
  "así que prioriza el rodillo en casa.";

/** Campos que el copiloto entiende, en idioma de entrenador. */
const UNDERSTOOD_FIELDS: Array<{ label: string; hint: string }> = [
  { label: "Atleta", hint: "por su nombre" },
  { label: "Prueba y fecha", hint: "deduce deporte y distancia (Ironman, 70.3, maratón...)" },
  { label: "Prioridad", hint: "principal, secundaria o de entrenamiento (A / B / C)" },
  { label: "Inicio y fin", hint: "fechas del plan" },
  { label: "Horas por semana", hint: "en la semana pico" },
  { label: "Metodología", hint: "Cejuela, polarizada..." },
  { label: "Días que entrena", hint: "p. ej. martes, jueves y sábado" },
  { label: "Preferencias", hint: "restricciones, material, gustos" },
];

export function VoiceInputGuide({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(true);
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(VOICE_EXAMPLE);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Silencioso: si el portapapeles falla no rompemos la página; el ejemplo
      // sigue visible para leerlo o seleccionarlo a mano.
    }
  }

  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-muted/40",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-lg px-4 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="flex-1 text-sm font-medium text-foreground">
          Dímelo todo de una vez
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div className="space-y-3 px-4 pb-4 pt-0.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Habla natural, sin pausas, y el copiloto rellena el borrador entero.
            No hace falta ir campo por campo. Por ejemplo:
          </p>

          <blockquote className="rounded-md border border-border bg-background/70 px-3 py-2.5 text-sm italic leading-relaxed text-foreground">
            &ldquo;{VOICE_EXAMPLE}&rdquo;
          </blockquote>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={copyExample}
              title="Copiar el ejemplo para pegarlo en el chat"
            >
              {copied ? (
                <ClipboardCheck aria-hidden="true" />
              ) : (
                <Copy aria-hidden="true" />
              )}
              {copied ? "Copiado ✓" : "Copiar ejemplo"}
            </Button>
            <span className="text-xs text-muted-foreground">
              o pulsa el micro y dilo con tus palabras.
            </span>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Lo que entiende
            </p>
            <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {UNDERSTOOD_FIELDS.map((f) => (
                <li
                  key={f.label}
                  className="flex items-baseline gap-1.5 text-xs text-muted-foreground"
                >
                  <span
                    className="mt-1 size-1 shrink-0 rounded-full bg-primary/60"
                    aria-hidden="true"
                  />
                  <span>
                    <span className="font-medium text-foreground">
                      {f.label}
                    </span>{" "}
                    <span className="text-muted-foreground">— {f.hint}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
