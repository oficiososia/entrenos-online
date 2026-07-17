"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";
import type { BlockMode } from "@/lib/periodization/block-modes";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MesocycleModePanel } from "./mesocycle-mode-panel";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";

interface MesocycleBarProps {
  phase: TrainingPhaseRow;
  start: string;
  end: string;
  /** Width percentage relative to its container. */
  widthPct: number;
  /** Horas/semana objetivo (override por mesociclo). Si null, hereda del atleta. */
  weeklyHoursTarget?: number | null;
  /** Horas/semana del atleta (para mostrar herencia). */
  athleteWeeklyHoursTarget?: number | null;
  /**
   * Modo de bloque actual del mesociclo (Increment 2,
   * mesocycles.coach_block_mode — ver lib/periodization/block-modes.ts).
   * Objetivo 3 (revision-diseno-entrenador.md): el modo deja de estar
   * enterrado en Individualización y se hace visible aquí, en la barra.
   * Opcional/nullable porque el badge es puramente informativo cuando no hay
   * modo declarado (NULL = hereda los diales del plan) — periodization-timeline.tsx
   * pasa `m.coach_block_mode as BlockMode | null` desde su `MesocycleRow`
   * (lib/periodization/queries.ts).
   */
  coachBlockMode?: BlockMode | null;
  /**
   * UUID de la periodización. Habilita el acceso DIRECTO: pulsar el badge (o
   * el control "Sin modo" cuando el mesociclo no tiene ninguno declarado)
   * abre <MesocycleModePanel> — el MISMO selector que ya vive en
   * Individualización (coach-dials-panel.tsx), sin duplicar su lógica.
   * Sin este prop, el badge queda de solo lectura.
   */
  periodizationId?: string;
  /**
   * UUID de ESTE mesociclo (mesocycles.id). Se reenvía a MesocycleModePanel
   * como `initialMesocycleId` para que el popover abra directamente en el
   * mesociclo cuyo badge pulsó el coach, en vez de siempre el primero del
   * plan. Opcional: sin este prop, MesocycleModePanel cae a su comportamiento
   * previo (primer mesociclo del plan que devuelva fetchMesocyclesForModePicker).
   */
  mesocycleId?: string;
}

/** Etiqueta + acento de color por modo, para el badge de esta barra. Copia
 * local intencional: ni BLOCK_MODE_LABELS (periodization-timeline.tsx) ni
 * MODE_META (mesocycle-mode-panel.tsx) se exportan hoy, así que no hay una
 * fuente única reutilizable sin tocar esos ficheros (fuera de alcance aquí;
 * candidato a extraer a block-modes.ts en un futuro pase). */
const MODE_BADGE_META: Record<BlockMode, { label: string; className: string }> = {
  base: {
    label: "Base",
    className: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  calidad: {
    label: "Calidad",
    className: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  descarga: {
    label: "Descarga",
    className: "border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300",
  },
  afinamiento: {
    label: "Afinamiento",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
};

const MODE_BADGE_BASE =
  "shrink-0 rounded-full border px-1.5 py-0.5 text-xs font-medium leading-none transition-colors";

export function MesocycleBar({
  phase,
  start,
  end,
  widthPct,
  weeklyHoursTarget,
  athleteWeeklyHoursTarget,
  coachBlockMode,
  periodizationId,
  mesocycleId,
}: MesocycleBarProps) {
  // Valor efectivo: override del mesociclo o herencia del atleta.
  const effectiveHours =
    weeklyHoursTarget != null
      ? weeklyHoursTarget
      : athleteWeeklyHoursTarget ?? null;
  const isInherited =
    weeklyHoursTarget == null && athleteWeeklyHoursTarget != null;

  // TODO: edición inline de weekly_hours_target del mesociclo desde aquí.
  // De momento, sólo lectura — el override se gestiona vía updateMesocycle.

  const [modeOpen, setModeOpen] = React.useState(false);
  const [inverseActive, setInverseActive] = React.useState(false);

  // Self-fetch al abrir el popover (mismo patrón que CoachDialsPanel.loadInverse
  // en coach-dials-panel.tsx): evita exigir un prop `inverseActive` aparte solo
  // para este acceso directo.
  React.useEffect(() => {
    if (!modeOpen || !periodizationId) return;
    void fetchPeriodizationInverse(periodizationId).then(setInverseActive);
  }, [modeOpen, periodizationId]);

  const modeMeta = coachBlockMode ? MODE_BADGE_META[coachBlockMode] : null;

  let modeControl: React.ReactNode = null;
  if (periodizationId) {
    // Acceso directo: con periodizationId disponible, CUALQUIER mesociclo
    // (tenga modo declarado o no) puede abrir el selector desde aquí.
    modeControl = (
      <Popover open={modeOpen} onOpenChange={setModeOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              className={cn(
                MODE_BADGE_BASE,
                "hover:opacity-80",
                modeMeta ? modeMeta.className : "border-dashed border-border text-muted-foreground",
              )}
              title="Modo de bloque — pulsa para verlo o cambiarlo"
            >
              {modeMeta ? modeMeta.label : "Sin modo"}
            </button>
          }
        />
        <PopoverContent className="w-80 max-h-[70vh] overflow-y-auto p-3" align="start">
          <MesocycleModePanel
            periodizationId={periodizationId}
            inverseActive={inverseActive}
            initialMesocycleId={mesocycleId}
          />
        </PopoverContent>
      </Popover>
    );
  } else if (modeMeta) {
    // Sin periodizationId no se puede montar MesocycleModePanel (necesita el
    // id para su propio fetch) — el badge queda visible pero solo-lectura.
    modeControl = (
      <span
        className={cn(MODE_BADGE_BASE, modeMeta.className)}
        title="Modo de bloque (edítalo en Individualización)"
      >
        {modeMeta.label}
      </span>
    );
  }

  return (
    <div
      className="relative flex items-center gap-2 rounded-md border px-2 py-1 text-xs"
      style={{
        backgroundColor: `${phase.color_hex}1a`,
        borderColor: `${phase.color_hex}55`,
        width: `${Math.max(8, widthPct)}%`,
        minWidth: "fit-content",
      }}
    >
      <span
        className="inline-block size-2 shrink-0 rounded-full"
        style={{ backgroundColor: phase.color_hex }}
        aria-hidden="true"
      />
      <span className="truncate font-medium" style={{ color: phase.color_hex }}>
        {phase.name}
      </span>
      {modeControl}
      {effectiveHours != null ? (
        <span
          className="hidden font-mono text-[10px] tabular-nums text-muted-foreground sm:inline"
          title={
            isInherited
              ? "Heredado del atleta"
              : "Sobrescrito en el mesociclo"
          }
        >
          {effectiveHours}h{isInherited ? " (herencia)" : ""}
        </span>
      ) : null}
      <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
        {formatShortDate(start)} — {formatShortDate(end)}
      </span>
    </div>
  );
}
