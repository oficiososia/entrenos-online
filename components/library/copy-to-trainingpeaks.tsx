"use client";

import * as React from "react";
import { ClipboardCheck, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  composeTrainingPeaksSession,
  describeTrainingPeaksScope,
  workoutToTrainingPeaks,
  type DisciplineCode,
  type TrainingPeaksDual,
} from "@/lib/workouts/trainingpeaks-format";
import { workoutStructureToZwo } from "@/lib/workouts/zwo";
import { structuredCoverageNote } from "@/lib/library/structured-coverage-note";
import { VistaPreviaEnvio } from "@/components/library/vista-previa-envio";

interface CopyToTrainingPeaksProps {
  /** Esqueleto de laps del entreno (jsonb crudo; puede ser null/parcial). */
  structure: unknown;
  /** Prosa rica del entreno (drills, técnica, material). */
  description: string | null | undefined;
  /** Disciplina del bloque, para formatear los laps (natación incluye material). */
  disciplineCode: DisciplineCode;
  className?: string;
  /**
   * Calentamiento/vuelta a la calma POR DEFECTO del bloque (resueltos a texto
   * server-side, `workout_blocks.default_warmup_session_id`/`_cooldown_*`).
   * `null`/`undefined` = el bloque no tiene uno asociado — NUNCA se inventa
   * uno de relleno, los botones copian solo lo que hay.
   */
  warmup?: TrainingPeaksDual | null;
  cooldown?: TrainingPeaksDual | null;
  /**
   * CONTEXTO DE EJECUCIÓN del entreno principal («subiendo puerto»): lo que el
   * entrenador escribe pegado a la serie y no es medida. El parser lo aparta a
   * `workouts.execution_notes` para que no contamine el volumen, y hasta el
   * 2026-08-17 se quedaba ahí: el atleta recibía `6x8'` en Z4 sin enterarse de
   * que era subiendo un puerto.
   *
   * Llega ya resuelto por props, NUNCA derivado aquí: derivarlo necesita el
   * parser (~2.900 líneas) y este componente es de cliente. Lo calcula
   * `contextoDeEjecucion` en servidor.
   */
  contexto?: string | null;
}

type CopyKey = "laps" | "description";

/**
 * Dos botones "Copiar para TrainingPeaks" del modelo dual de un entreno:
 * - "Copiar bloques": la ESTRUCTURA (laps) formateada y pegable en el builder.
 * - "Copiar descripción": la PROSA (drills, técnica, material) tal cual.
 *
 * Copian la SESIÓN COMPLETA cuando el bloque tiene calentamiento/vuelta a la
 * calma asociados (`warmup`/`cooldown`): "la idea sería que se copiara con su
 * calentamiento y su suelto" (encargo del coach) — lo completo es el
 * comportamiento POR DEFECTO, no un modo aparte, así que un bloque sin
 * asociación simplemente copia lo mismo que copiaba antes (sin hueco).
 *
 * Cada botón copia al portapapeles con feedback "Copiado ✓" temporal. El de
 * bloques se deshabilita si no hay NADA de laps que copiar (ni main ni
 * warmup/cooldown). El de descripción se deshabilita si no hay prosa.
 *
 * Generalizable a todas las disciplinas, pero el caso fuerte es NATACIÓN: TP
 * modela mal la piscina, así que el coach pega texto con estilo/material inline.
 */
export function CopyToTrainingPeaks({
  structure,
  description,
  disciplineCode,
  className,
  warmup,
  cooldown,
  contexto,
}: CopyToTrainingPeaksProps) {
  const mainDual = React.useMemo(
    () => workoutToTrainingPeaks(structure, description, disciplineCode, { contexto }),
    [structure, description, disciplineCode, contexto],
  );
  const { laps, description: prose } = React.useMemo(
    () => composeTrainingPeaksSession({ main: mainDual, warmup, cooldown }),
    [mainDual, warmup, cooldown],
  );

  // Predicción PURA (sin round-trip) de si el BLOQUE PRINCIPAL llegaría a TP
  // como gráfica real (.zwo) o solo como texto — para avisar ANTES de copiar,
  // no al descubrirlo al exportar. Ver lib/library/structured-coverage-note.ts.
  const zwo = React.useMemo(
    () => workoutStructureToZwo(structure, { name: "", discipline: disciplineCode }),
    [structure, disciplineCode],
  );
  const coverageNote = structuredCoverageNote(zwo);
  const scopeLabel = describeTrainingPeaksScope(warmup, cooldown);

  const [copied, setCopied] = React.useState<CopyKey | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copy(key: CopyKey, text: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 1800);
    } catch {
      // Silencioso: si el portapapeles falla, no rompemos la página. El coach
      // puede reintentar; un toast aquí sería ruido en una acción tan menor.
    }
  }

  const hasLaps = laps.length > 0;
  const hasProse = prose.length > 0;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => copy("laps", laps)}
          disabled={!hasLaps}
          title={
            hasLaps
              ? `Copia ${scopeLabel} para pegar en TrainingPeaks`
              : "Sin estructura que copiar"
          }
        >
          {copied === "laps" ? (
            <ClipboardCheck aria-hidden="true" />
          ) : (
            <Copy aria-hidden="true" />
          )}
          {copied === "laps" ? "Copiado ✓" : "Copiar bloques"}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => copy("description", prose)}
          disabled={!hasProse}
          title={
            hasProse
              ? "Copiar la descripción (drills, técnica, material) para TrainingPeaks"
              : "Sin descripción que copiar"
          }
        >
          {copied === "description" ? (
            <ClipboardCheck aria-hidden="true" />
          ) : (
            <Copy aria-hidden="true" />
          )}
          {copied === "description" ? "Copiado ✓" : "Copiar descripción"}
        </Button>
      </div>
      {/* Señal discreta: lo que NO cruzará estructurado a TP, dicho ANTES de
          copiar/exportar — no al descubrirlo después. Tipografía + color, sin
          caja nueva (mismo criterio que docs/ui-review). */}
      {coverageNote ? (
        <p className="text-xs text-muted-foreground">{coverageNote}</p>
      ) : null}

      {/* LAS DOS COSAS, VISIBLES. Hasta ahora los dos botones de arriba se
          llevaban `laps` y `prose` al portapapeles sin que se pudieran ver: la
          única forma de saber qué salía era pegarlo en TrainingPeaks. Se
          enseñan con los MISMOS rótulos que los botones, para que se vea cuál
          se lleva cada uno. */}
      <VistaPreviaEnvio
        bloques={laps}
        descripcion={prose}
        contexto={contexto}
        resumen={`Mira lo que se copia (${scopeLabel})`}
      />
    </div>
  );
}
