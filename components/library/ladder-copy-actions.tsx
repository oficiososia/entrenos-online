"use client";

/**
 * LadderCopyActions — versión DENSA (icono) de `CopyToTrainingPeaks` para las
 * filas de la escalera de peldaños (`block-ladder-view.tsx`).
 *
 * Mismo contrato y misma fuente de verdad (`composeTrainingPeaksSession` +
 * `workoutToTrainingPeaks`): dos acciones del modelo dual de un entreno
 * —"Copiar bloques" (laps) y "Copiar descripción" (prosa)— con feedback
 * "Copiado ✓" temporal. Cuando el bloque tiene calentamiento/vuelta a la
 * calma por defecto (`warmup`/`cooldown`), los botones copian la SESIÓN
 * COMPLETA (calentamiento + este peldaño + vuelta a la calma) — es el
 * comportamiento por defecto, no un modo aparte (encargo del coach: "que se
 * copiara con su calentamiento y su suelto").
 *
 * La ÚNICA diferencia con `CopyToTrainingPeaks` es la presentación: aquí el
 * texto vive en `aria-label` + `title` en vez de dentro del botón, para que las
 * dos acciones quepan en una fila de ~28px sin romper la densidad de la tabla.
 * El NOMBRE ACCESIBLE se conserva exactamente ("Copiar bloques" / "Copiar
 * descripción" → "Copiado ✓"), así que lectores de pantalla y los tests e2e
 * (`tests/e2e/export-lineage-books.spec.ts`, que consulta por rol+nombre) siguen
 * viendo lo mismo que antes. La señal de "esto no cruzará estructurado" y el
 * alcance del copiado (con/sin calentamiento) viajan en el `title` — no hay
 * sitio para texto persistente en 28px sin romper la densidad de la tabla.
 *
 * La ficha sigue usando `CopyToTrainingPeaks` con texto completo en la sección
 * "Estructura" (fallback sin peldaños), donde sí hay sitio.
 */

import * as React from "react";
import { ClipboardCheck, Copy, FileText } from "lucide-react";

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

interface LadderCopyActionsProps {
  /** Esqueleto de laps del entreno (jsonb crudo; puede ser null/parcial). */
  structure: unknown;
  /** Prosa rica del entreno (drills, técnica, material). */
  description: string | null | undefined;
  /** Disciplina del bloque, para formatear los laps. */
  disciplineCode: DisciplineCode;
  className?: string;
  /** Calentamiento/vuelta a la calma por defecto del bloque, ya resueltos a
   *  texto. `null`/`undefined` = sin asociar — no se inventa ninguno. */
  warmup?: TrainingPeaksDual | null;
  cooldown?: TrainingPeaksDual | null;
}

type CopyKey = "laps" | "description";

const COPIED_LABEL = "Copiado ✓";

export function LadderCopyActions({
  structure,
  description,
  disciplineCode,
  className,
  warmup,
  cooldown,
}: LadderCopyActionsProps) {
  const mainDual = React.useMemo(
    () => workoutToTrainingPeaks(structure, description, disciplineCode),
    [structure, description, disciplineCode],
  );
  const { laps, description: prose } = React.useMemo(
    () => composeTrainingPeaksSession({ main: mainDual, warmup, cooldown }),
    [mainDual, warmup, cooldown],
  );
  const zwo = React.useMemo(
    () => workoutStructureToZwo(structure, { name: "", discipline: disciplineCode }),
    [structure, disciplineCode],
  );
  const coverageNote = structuredCoverageNote(zwo);
  const scopeLabel = describeTrainingPeaksScope(warmup, cooldown);
  const lapsTitleBase = `Copiar la estructura (laps) — ${scopeLabel} — para pegar en TrainingPeaks`;
  const lapsTitle = coverageNote ? `${lapsTitleBase}. ${coverageNote}` : lapsTitleBase;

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
      // Silencioso: si el portapapeles falla no rompemos la fila. Mismo criterio
      // que CopyToTrainingPeaks — un toast aquí sería ruido.
    }
  }

  const hasLaps = laps.length > 0;
  const hasProse = prose.length > 0;

  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="pointer-coarse:size-11"
        onClick={() => copy("laps", laps)}
        disabled={!hasLaps}
        aria-label={copied === "laps" ? COPIED_LABEL : "Copiar bloques"}
        title={hasLaps ? lapsTitle : "Sin estructura que copiar"}
      >
        {copied === "laps" ? (
          <ClipboardCheck aria-hidden="true" />
        ) : (
          <Copy aria-hidden="true" />
        )}
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="pointer-coarse:size-11"
        onClick={() => copy("description", prose)}
        disabled={!hasProse}
        aria-label={copied === "description" ? COPIED_LABEL : "Copiar descripción"}
        title={
          hasProse
            ? "Copiar la descripción (drills, técnica, material) para TrainingPeaks"
            : "Sin descripción que copiar"
        }
      >
        {copied === "description" ? (
          <ClipboardCheck aria-hidden="true" />
        ) : (
          <FileText aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}
