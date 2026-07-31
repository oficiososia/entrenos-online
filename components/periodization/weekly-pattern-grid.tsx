"use client";

/**
 * weekly-pattern-grid.tsx — F1 autoría-directa-entrenador
 * (docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md,
 * §L1 "el display de días"): rejilla 7 días × disciplina donde el coach fija el día de la LARGA y de la
 * CALIDAD de cada disciplina ("la larga de bici va el domingo, la calidad de
 * carrera el martes"). Persiste en `periodization_day_preferences`; el
 * scheduler (session-scheduler.ts, ScheduleConstraints.pinnedDays) lo obedece
 * en el PRÓXIMO Rellenar/Regenerar — esta pantalla no dispara nada por sí sola.
 *
 * Estado: recibe las preferencias iniciales ya cargadas por el Server
 * Component (objetivos/page.tsx) y hace optimistic update simple contra las
 * server actions finas (day-preferences-actions.ts), revirtiendo si fallan.
 */

import * as React from "react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS, WEEKDAYS, disciplineLabel } from "@/lib/format";
import { ENDURANCE_DISCIPLINES } from "@/lib/periodization/foto-fill";
import {
  upsertDayPreference,
  deleteDayPreference,
} from "@/app/(app)/periodization/[id]/day-preferences-actions";
import type { DayPreferenceItem, SlotKind } from "@/lib/periodization/day-preferences";

interface WeeklyPatternGridProps {
  periodizationId: string;
  initialPreferences: DayPreferenceItem[];
}

const SLOTS: Array<{ kind: SlotKind; label: string; short: string; tone: "long" | "hard" }> = [
  { kind: "larga", label: "Larga", short: "La", tone: "long" },
  { kind: "calidad", label: "Calidad", short: "Ca", tone: "hard" },
];

function PinChip({
  active,
  label,
  title,
  tone,
  disabled,
  onClick,
}: {
  active: boolean;
  label: string;
  title: string;
  tone: "long" | "hard";
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-5 w-6 items-center justify-center rounded text-[9px] font-semibold uppercase tracking-wide outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? tone === "long"
            ? "bg-sky-500/20 text-sky-700 ring-1 ring-inset ring-sky-500/40 dark:text-sky-300"
            : "bg-amber-500/20 text-amber-700 ring-1 ring-inset ring-amber-500/40 dark:text-amber-300"
          : "text-muted-foreground/40 hover:bg-muted hover:text-muted-foreground",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      {label}
    </button>
  );
}

export function WeeklyPatternGrid({ periodizationId, initialPreferences }: WeeklyPatternGridProps) {
  const [prefs, setPrefs] = React.useState<DayPreferenceItem[]>(initialPreferences);
  const [pendingKey, setPendingKey] = React.useState<string | null>(null);

  const dayFor = React.useCallback(
    (disc: string, kind: SlotKind): number | null =>
      prefs.find((p) => p.disciplineCode === disc && p.slotKind === kind)?.dayOfWeek ?? null,
    [prefs],
  );

  async function toggle(disc: string, kind: SlotKind, day: number) {
    const key = `${disc}-${kind}`;
    const current = dayFor(disc, kind);
    const prevPrefs = prefs;
    setPendingKey(key);

    if (current === day) {
      // Click sobre el chip YA activo: quitar el pin (vuelve a la heurística).
      setPrefs((prev) => prev.filter((p) => !(p.disciplineCode === disc && p.slotKind === kind)));
      const result = await deleteDayPreference({ periodizationId, disciplineCode: disc, slotKind: kind });
      if (!result.ok) {
        toast.error(result.error);
        setPrefs(prevPrefs);
      }
    } else {
      // Fijar (o MOVER si ya había un día distinto — el upsert reemplaza).
      setPrefs((prev) => [
        ...prev.filter((p) => !(p.disciplineCode === disc && p.slotKind === kind)),
        { disciplineCode: disc, slotKind: kind, dayOfWeek: day },
      ]);
      const result = await upsertDayPreference({
        periodizationId,
        disciplineCode: disc,
        slotKind: kind,
        dayOfWeek: day,
      });
      if (!result.ok) {
        toast.error(result.error);
        setPrefs(prevPrefs);
      }
    }
    setPendingKey(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-xs">
          <thead>
            <tr>
              <th className="w-28 p-1.5 text-left text-[11px] font-medium text-muted-foreground">
                Disciplina
              </th>
              {WEEKDAYS.map((day) => (
                <th key={day} className="p-1.5 text-center text-[11px] font-medium text-muted-foreground">
                  {WEEKDAY_LABELS[day - 1]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ENDURANCE_DISCIPLINES.map((disc) => (
              <tr key={disc} className="border-t border-border/60">
                <td className="p-1.5 text-[12px] font-medium text-foreground">{disciplineLabel(disc)}</td>
                {WEEKDAYS.map((day) => (
                  <td key={day} className="p-1 text-center align-middle">
                    <div className="flex items-center justify-center gap-1">
                      {SLOTS.map((slot) => {
                        const key = `${disc}-${slot.kind}`;
                        return (
                          <PinChip
                            key={slot.kind}
                            active={dayFor(disc, slot.kind) === day}
                            label={slot.short}
                            title={`${slot.label} de ${disciplineLabel(disc)} — ${WEEKDAY_LABELS[day - 1]}`}
                            tone={slot.tone}
                            disabled={pendingKey === key}
                            onClick={() => toggle(disc, slot.kind, day)}
                          />
                        );
                      })}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block h-3 w-3 rounded bg-sky-500/20 ring-1 ring-inset ring-sky-500/40"
            aria-hidden="true"
          />
          La = Larga
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block h-3 w-3 rounded bg-amber-500/20 ring-1 ring-inset ring-amber-500/40"
            aria-hidden="true"
          />
          Ca = Calidad
        </span>
        <span>Click para fijar el día · click otra vez para quitarlo.</span>
      </div>

      <p className="text-[10px] text-muted-foreground">
        Guardar aquí no recalcula nada al momento: el patrón se aplica en el próximo{" "}
        <span className="font-medium text-foreground">Rellenar foto</span> o{" "}
        <span className="font-medium text-foreground">Regenerar</span>.
      </p>
    </div>
  );
}
