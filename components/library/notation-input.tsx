"use client";

/**
 * NotationInput — shared component for live-parse notation in the library.
 *
 * Reuses the same parse preview logic as the session builder's FreeTextEditor /
 * ParsePreview (components/sessions/session-segment-row.tsx) without pulling in
 * dnd-kit or builder-specific deps.
 *
 * Props:
 *   value        — current raw text
 *   onChange     — called on every keystroke
 *   disciplineCode — needed by parseWorkoutDescription for metre/sec ambiguity
 *   placeholder  — optional textarea placeholder
 *   rows         — optional textarea row count (default 4)
 */

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  parseWorkoutDescription,
  type ParseResult,
} from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";
import { formatVolume } from "@/lib/format";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export type NotationDisciplineCode = "natacion" | "ciclismo" | "carrera";

export interface NotationInputProps {
  value: string;
  onChange: (text: string) => void;
  disciplineCode: NotationDisciplineCode;
  placeholder?: string;
  rows?: number;
  /**
   * Nombre accesible del campo. Por defecto "Descripción en notación de coach",
   * que basta cuando hay UNO en la pantalla. Cuando se pintan varios (las N
   * series de una pieza, `piece-series-editor.tsx`) hay que distinguirlos:
   * cinco campos llamados igual son cinco campos sin nombre para quien navega
   * con lector de pantalla.
   */
  ariaLabel?: string;
}

/* -------------------------------------------------------------------------- */
/* NotationInput                                                               */
/* -------------------------------------------------------------------------- */

export function NotationInput({
  value,
  onChange,
  disciplineCode,
  placeholder = "Ej: 4×8' Z4 r=2' o 2x(3x200Z6 r=100Z1)",
  rows = 4,
  ariaLabel = "Descripción en notación de coach",
}: NotationInputProps) {
  // `id` propio por instancia: el de la vista previa estaba CABLEADO a
  // "notation-parse-preview", así que dos NotationInput en la misma pantalla
  // (las N series de una pieza) producían ids duplicados y el
  // `aria-describedby` de todos apuntaba al primero.
  const previewId = React.useId();

  const parseResult = React.useMemo<ParseResult | null>(() => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    return parseWorkoutDescription(trimmed, disciplineCode);
  }, [value, disciplineCode]);

  const isUnparsed =
    parseResult != null && parseResult.status === "unparsed";

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        className={cn(
          "font-mono text-sm leading-relaxed",
          isUnparsed && value.trim()
            ? "border-destructive ring-1 ring-destructive"
            : "",
        )}
        aria-label={ariaLabel}
        aria-describedby={parseResult ? previewId : undefined}
      />

      {parseResult != null ? (
        <NotationParsePreview id={previewId} parseResult={parseResult} />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* NotationParsePreview                                                        */
/* -------------------------------------------------------------------------- */

function formatStep(step: Step, key: string): React.ReactNode {
  const zone = step.target?.zone ?? step.ramp_from?.zone;

  // Metros crudos: esto le devuelve lo que ACABA de teclear. Escribía `1800` y
  // el preview le contestaba `1.8 km`.
  function fmtDist(m?: number) {
    if (!m) return "";
    return formatVolume(m);
  }
  function fmtTime(s?: number) {
    if (!s) return "";
    if (s < 60) return `${s}"`;
    const min = Math.floor(s / 60);
    const sec = s % 60;
    return sec ? `${min}'${sec}"` : `${min}'`;
  }
  function fmtMeasure(step: Step) {
    if (step.distance_m) return fmtDist(step.distance_m);
    if (step.duration_s) return fmtTime(step.duration_s);
    return "";
  }

  if (step.type === "repeat" && step.children) {
    return (
      <li key={key} className="flex flex-col gap-0.5">
        <span className="font-medium text-foreground">× {step.reps}</span>
        <ul className="ml-3 flex flex-col gap-0.5 border-l border-border pl-2">
          {step.children.map((child, i) =>
            formatStep(child, `${key}-${i}`),
          )}
        </ul>
      </li>
    );
  }

  if (step.type === "rest") {
    return (
      <li key={key} className="text-muted-foreground">
        <span className="mr-1 font-mono">↩</span>
        Recuperación {fmtMeasure(step)}
        {zone ? (
          <span className="ml-1 font-mono text-xs">{zone}</span>
        ) : null}
        {step.note ? (
          <span className="ml-1 text-xs text-muted-foreground">
            ({step.note})
          </span>
        ) : null}
      </li>
    );
  }

  if (step.type === "ramp") {
    return (
      <li key={key}>
        <span className="mr-1">↗</span>
        Rampa {step.ramp_from?.zone ?? "?"} → {step.ramp_to?.zone ?? "?"}
        {step.duration_s ? (
          <span className="ml-1 text-muted-foreground">
            {fmtTime(step.duration_s)}
          </span>
        ) : null}
      </li>
    );
  }

  // interval (default)
  return (
    <li key={key}>
      {fmtMeasure(step)}
      {zone ? (
        <span className="ml-1 inline-block rounded bg-muted px-1 font-mono text-xs">
          {zone}
        </span>
      ) : null}
      {step.note ? (
        <span className="ml-1 text-xs text-amber-600">({step.note})</span>
      ) : null}
      {step.send_off_s ? (
        <span className="ml-1 text-xs text-muted-foreground">
          c/{step.send_off_s}&quot;
        </span>
      ) : null}
    </li>
  );
}

function estimateTotalSeconds(steps: Step[]): number {
  let total = 0;
  for (const step of steps) {
    if (step.type === "repeat" && step.children && step.reps) {
      total += step.reps * estimateTotalSeconds(step.children);
    } else if (step.type === "rest" || step.type === "interval") {
      total += step.duration_s ?? 0;
    } else if (step.type === "ramp") {
      total += step.duration_s ?? 0;
    }
  }
  return total;
}

function NotationParsePreview({
  id,
  parseResult,
}: {
  id?: string;
  parseResult: ParseResult;
}) {
  const { status, structure, unparsedRemainder, warnings } = parseResult;

  if (status === "unparsed") {
    return (
      <div
        id={id}
        role="alert"
        aria-live="polite"
        className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/5 px-3 py-2 text-xs text-destructive"
      >
        <AlertCircle
          className="mt-0.5 size-3.5 shrink-0"
          aria-hidden="true"
        />
        <div>
          <p className="font-medium">Notación no reconocida</p>
          {unparsedRemainder ? (
            <p className="mt-0.5 break-all font-mono text-xs opacity-80">
              {unparsedRemainder}
            </p>
          ) : null}
          {warnings.length > 0 ? (
            <p className="mt-0.5 text-xs opacity-70">{warnings[0]}</p>
          ) : null}
          <p className="mt-1 text-xs opacity-60">
            El texto se guardará como descripción libre.
          </p>
        </div>
      </div>
    );
  }

  if (!structure) return null;

  const totalSeconds = estimateTotalSeconds(structure.steps);
  const totalMin = totalSeconds > 0 ? Math.round(totalSeconds / 60) : null;

  return (
    <div
      id={id}
      aria-live="polite"
      className={cn(
        "rounded-md border px-3 py-2 text-xs",
        status === "parsed"
          ? "border-border bg-muted/40"
          : "border-amber-400/50 bg-amber-50/40 dark:bg-amber-950/20",
      )}
    >
      {/* Status header */}
      <div className="mb-1.5 flex items-center gap-1.5">
        {status === "parsed" ? (
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            ✓ Estructura reconocida
          </span>
        ) : (
          <>
            <AlertCircle
              className="size-3 text-amber-500"
              aria-hidden="true"
            />
            <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
              Reconocido parcialmente
            </span>
          </>
        )}
        {totalMin != null && totalMin > 0 ? (
          <span className="ml-auto font-mono text-xs text-muted-foreground">
            ~{totalMin} min
          </span>
        ) : null}
      </div>

      {/* Step list */}
      <ul className="flex flex-col gap-0.5 text-foreground">
        {structure.steps.map((step, i) => formatStep(step, String(i)))}
      </ul>

      {/* Warnings (partial) */}
      {status === "partial" && warnings.length > 0 ? (
        <div className="mt-2 border-t border-amber-300/50 pt-1.5">
          {unparsedRemainder ? (
            <p className="break-all font-mono text-xs text-destructive">
              No reconocido:{" "}
              <span className="rounded bg-destructive/10 px-0.5">
                {unparsedRemainder}
              </span>
            </p>
          ) : null}
          {warnings.map((w, i) => (
            <p
              key={i}
              className="text-xs text-amber-700 dark:text-amber-400"
            >
              ⚠ {w}
            </p>
          ))}
          <p className="mt-0.5 text-xs text-muted-foreground">
            El texto se guardará como está.
          </p>
        </div>
      ) : null}
    </div>
  );
}
