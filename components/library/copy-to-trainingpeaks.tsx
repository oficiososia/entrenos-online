"use client";

import * as React from "react";
import { ClipboardCheck, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  workoutToTrainingPeaks,
  type DisciplineCode,
} from "@/lib/workouts/trainingpeaks-format";

interface CopyToTrainingPeaksProps {
  /** Esqueleto de laps del entreno (jsonb crudo; puede ser null/parcial). */
  structure: unknown;
  /** Prosa rica del entreno (drills, técnica, material). */
  description: string | null | undefined;
  /** Disciplina del bloque, para formatear los laps (natación incluye material). */
  disciplineCode: DisciplineCode;
  className?: string;
}

type CopyKey = "laps" | "description";

/**
 * Dos botones "Copiar para TrainingPeaks" del modelo dual de un entreno:
 * - "Copiar bloques": la ESTRUCTURA (laps) formateada y pegable en el builder.
 * - "Copiar descripción": la PROSA (drills, técnica, material) tal cual.
 *
 * Cada botón copia al portapapeles con feedback "Copiado ✓" temporal. El de
 * bloques se deshabilita si la estructura no produce laps (null / sin pasos).
 * El de descripción se deshabilita si no hay prosa.
 *
 * Generalizable a todas las disciplinas, pero el caso fuerte es NATACIÓN: TP
 * modela mal la piscina, así que el coach pega texto con estilo/material inline.
 */
export function CopyToTrainingPeaks({
  structure,
  description,
  disciplineCode,
  className,
}: CopyToTrainingPeaksProps) {
  const { laps, description: prose } = React.useMemo(
    () => workoutToTrainingPeaks(structure, description, disciplineCode),
    [structure, description, disciplineCode],
  );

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
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Button
        type="button"
        variant="outline"
        size="xs"
        onClick={() => copy("laps", laps)}
        disabled={!hasLaps}
        title={
          hasLaps
            ? "Copiar la estructura (laps) para pegar en TrainingPeaks"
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
  );
}
