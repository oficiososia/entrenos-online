"use client";

/**
 * weekly-pattern-grid.tsx — F1 autoría-directa-entrenador
 * (docs/specs/autoria-directa-entrenador/diseno-plantilla-adaptador.md,
 * §L1 "el display de días"): rejilla 7 días × disciplina donde el coach fija
 * el día de la LARGA y los días de la CALIDAD de cada disciplina ("la larga de
 * bici va el domingo, la calidad de carrera martes Y jueves"). Persiste en
 * `periodization_day_preferences`; el scheduler (session-scheduler.ts,
 * ScheduleConstraints.pinnedDays) lo obedece en el PRÓXIMO Rellenar/Regenerar
 * — esta pantalla no dispara nada por sí sola.
 *
 * MULTI-CALIDAD (rediseño 2026-08-03): la larga sigue siendo ÚNICA por
 * disciplina (fijar otro día la MUEVE); la calidad admite hasta
 * MAX_QUALITY_PINS_PER_DISCIPLINE días por disciplina (fijar otro día AÑADE
 * un pin; clic sobre un día activo lo QUITA). Objetivo de UX: "martes+jueves
 * calidad de carrera" en 2 clics. Decisiones de la pasada de diseño
 * (skill ui-ux-pro-max, estilo data-dense dashboard):
 *  - celdas generosas (chips de 32×24px, área clicable real), cursor-pointer
 *    y hover con transición — feedback inmediato sin mover el layout;
 *  - La y Ca distinguibles por COLOR y por FORMA (La redonda cielo, Ca
 *    cuadrada ámbar): el color nunca es el único indicador;
 *  - estado multi-pin visible sin leer celdas: contador "×N" junto al nombre
 *    de la disciplina;
 *  - teclado: <button> nativos con aria-pressed + aria-label completo y
 *    focus-visible; el orden de tabulación sigue el visual;
 *  - leyenda mínima de una línea (muestra + regla de cada slot).
 *
 * Estado: recibe las preferencias iniciales ya cargadas por el Server
 * Component (objetivos/page.tsx) y hace optimistic update simple contra las
 * server actions finas (day-preferences-actions.ts), revirtiendo si fallan.
 * El fail-soft de la migración pendiente vive en la action (day-preferences.ts
 * devuelve MULTI_QUALITY_MIGRATION_PENDING_MESSAGE): aquí solo se pinta el
 * toast y se revierte — la página nunca rompe.
 *
 * Semana tipo del COACH (default reutilizable): la MISMA rejilla sirve para
 * editar el patrón por defecto del coach (`coach_week_pattern`) pasando un
 * `persist` alternativo (las actions de coach-week-pattern-actions.ts) en vez
 * de `periodizationId` — ver el chip "Semana tipo" del lienzo de /nueva
 * (conversational-periodization.tsx). En ese modo el pie de "Rellenar/
 * Regenerar" no aplica; el caller lo sustituye vía `footnote`. El contrato
 * `WeeklyPatternPersist` se conserva: solo gana un `dayOfWeek` OPCIONAL en
 * `remove` (multi-calidad borra UN día); el dialog de /nueva pasa el item
 * completo a sus actions, así que fluye sin tocar ese fichero.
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
import {
  MAX_QUALITY_PINS_PER_DISCIPLINE,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";

/**
 * Adaptador de persistencia de la rejilla: mismo contrato de resultado que las
 * server actions del plan ({ok} | {ok:false, error}). Permite reutilizar la
 * rejilla contra OTRO almacén (la semana tipo del coach) sin bifurcar la UI.
 * `remove.dayOfWeek` es opcional y SIEMPRE viaja desde la rejilla: acota el
 * borrado a un día (multi-calidad). Un adaptador antiguo que lo ignore borra
 * el par entero — para la larga es lo mismo; las actions propias del coach ya
 * lo honran (coach-week-pattern-actions.ts).
 */
export interface WeeklyPatternPersist {
  upsert: (item: DayPreferenceItem) => Promise<{ ok: true } | { ok: false; error: string }>;
  remove: (item: {
    disciplineCode: string;
    slotKind: SlotKind;
    dayOfWeek?: number;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
}

interface WeeklyPatternGridProps {
  /** Plan concreto: persiste en `periodization_day_preferences` (modo clásico). */
  periodizationId?: string;
  initialPreferences: DayPreferenceItem[];
  /**
   * Persistencia alternativa (p. ej. la semana tipo del coach). Si viene,
   * manda sobre `periodizationId`. Uno de los dos es obligatorio.
   */
  persist?: WeeklyPatternPersist;
  /** Notifica el estado completo tras cada cambio CONFIRMADO (no el optimista). */
  onChange?: (prefs: DayPreferenceItem[]) => void;
  /**
   * Pie de la rejilla. `undefined` = el texto del plan (se aplica en el
   * próximo Rellenar/Regenerar); `null` = sin pie; cualquier nodo lo sustituye.
   */
  footnote?: React.ReactNode;
}

/**
 * La = larga (1 día por disciplina, redonda cielo) · Ca = calidad (hasta
 * MAX_QUALITY_PINS_PER_DISCIPLINE días, cuadrada ámbar). Color Y forma:
 * distinguibles también sin percepción de color.
 */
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
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        // Área clicable generosa (32×24px) + cursor-pointer + transición corta:
        // el hover cambia color, nunca tamaño (sin saltos de layout).
        "inline-flex h-6 w-8 cursor-pointer items-center justify-center text-[10px] font-semibold uppercase tracking-wide outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
        // FORMA por slot (además del color): La redonda, Ca cuadrada.
        tone === "long" ? "rounded-full" : "rounded-sm",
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

export function WeeklyPatternGrid({
  periodizationId,
  initialPreferences,
  persist,
  onChange,
  footnote,
}: WeeklyPatternGridProps) {
  const [prefs, setPrefs] = React.useState<DayPreferenceItem[]>(initialPreferences);
  const [pendingKey, setPendingKey] = React.useState<string | null>(null);

  // Persistencia efectiva: el adaptador inyectado manda; sin él, las actions
  // clásicas del plan (exige periodizationId). El fallback de "ninguno de los
  // dos" no debería darse — error legible en vez de un throw en el click.
  const persistEffective = React.useMemo<WeeklyPatternPersist>(() => {
    if (persist) return persist;
    if (periodizationId) {
      return {
        upsert: (item) =>
          upsertDayPreference({
            periodizationId,
            disciplineCode: item.disciplineCode,
            slotKind: item.slotKind,
            dayOfWeek: item.dayOfWeek,
          }),
        remove: (item) =>
          deleteDayPreference({
            periodizationId,
            disciplineCode: item.disciplineCode,
            slotKind: item.slotKind,
            dayOfWeek: item.dayOfWeek,
          }),
      };
    }
    return {
      upsert: async () => ({ ok: false, error: "Rejilla sin destino de guardado." }),
      remove: async () => ({ ok: false, error: "Rejilla sin destino de guardado." }),
    };
  }, [persist, periodizationId]);

  /** Días activos de (disciplina, slot) — la larga tendrá 0 o 1; la calidad 0..3. */
  const daysFor = React.useCallback(
    (disc: string, kind: SlotKind): number[] =>
      prefs
        .filter((p) => p.disciplineCode === disc && p.slotKind === kind)
        .map((p) => p.dayOfWeek),
    [prefs],
  );

  async function toggle(disc: string, kind: SlotKind, day: number) {
    const key = `${disc}-${kind}`;
    const activeDays = daysFor(disc, kind);
    const isActive = activeDays.includes(day);
    const prevPrefs = prefs;

    // Tope de calidad: corta ANTES de tocar la red, con un mensaje que dice
    // cómo seguir (quitar un día). La larga nunca pasa por aquí (mueve).
    if (kind === "calidad" && !isActive && activeDays.length >= MAX_QUALITY_PINS_PER_DISCIPLINE) {
      toast.error(
        `Máximo ${MAX_QUALITY_PINS_PER_DISCIPLINE} días de calidad para ${disciplineLabel(disc)}. Quita uno (clic sobre un día activo) antes de fijar otro.`,
      );
      return;
    }

    setPendingKey(key);
    if (isActive) {
      // Clic sobre un día YA activo: quitar ESE pin (vuelve a la heurística).
      const next = prefs.filter(
        (p) => !(p.disciplineCode === disc && p.slotKind === kind && p.dayOfWeek === day),
      );
      setPrefs(next);
      const result = await persistEffective.remove({
        disciplineCode: disc,
        slotKind: kind,
        dayOfWeek: day,
      });
      if (!result.ok) {
        toast.error(result.error);
        setPrefs(prevPrefs);
      } else {
        onChange?.(next);
      }
    } else {
      // Fijar: la larga MUEVE su único día; la calidad AÑADE uno más.
      const next =
        kind === "larga"
          ? [
              ...prefs.filter((p) => !(p.disciplineCode === disc && p.slotKind === kind)),
              { disciplineCode: disc, slotKind: kind, dayOfWeek: day },
            ]
          : [...prefs, { disciplineCode: disc, slotKind: kind, dayOfWeek: day }];
      setPrefs(next);
      const result = await persistEffective.upsert({
        disciplineCode: disc,
        slotKind: kind,
        dayOfWeek: day,
      });
      if (!result.ok) {
        // Incluye el fail-soft de la migración pendiente (mensaje ya legible).
        toast.error(result.error);
        setPrefs(prevPrefs);
      } else {
        onChange?.(next);
      }
    }
    setPendingKey(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-xs">
          <thead>
            <tr>
              <th scope="col" className="w-32 p-1.5 text-left text-[11px] font-medium text-muted-foreground">
                Disciplina
              </th>
              {WEEKDAYS.map((day) => (
                <th key={day} scope="col" className="p-1.5 text-center text-[11px] font-medium text-muted-foreground">
                  {WEEKDAY_LABELS[day - 1]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ENDURANCE_DISCIPLINES.map((disc) => {
              const qualityCount = daysFor(disc, "calidad").length;
              return (
                <tr key={disc} className="border-t border-border/60">
                  <td className="p-1.5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[12px] font-medium text-foreground">
                        {disciplineLabel(disc)}
                      </span>
                      {/* Estado multi-pin de un vistazo, sin leer las celdas. */}
                      {qualityCount > 1 ? (
                        <span className="text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                          Ca ×{qualityCount}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  {WEEKDAYS.map((day) => (
                    <td key={day} className="p-1 text-center align-middle">
                      <div className="flex items-center justify-center gap-1">
                        {SLOTS.map((slot) => {
                          const key = `${disc}-${slot.kind}`;
                          const active = daysFor(disc, slot.kind).includes(day);
                          return (
                            <PinChip
                              key={slot.kind}
                              active={active}
                              label={slot.short}
                              title={`${slot.label} de ${disciplineLabel(disc)} — ${WEEKDAY_LABELS[day - 1]}${active ? " (fijado; clic para quitarlo)" : ""}`}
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
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block size-3 rounded-full bg-sky-500/20 ring-1 ring-inset ring-sky-500/40"
            aria-hidden="true"
          />
          La = larga · 1 día
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className="inline-block size-3 rounded-sm bg-amber-500/20 ring-1 ring-inset ring-amber-500/40"
            aria-hidden="true"
          />
          Ca = calidad · hasta {MAX_QUALITY_PINS_PER_DISCIPLINE} días
        </span>
        <span>Clic para fijar · clic en un día activo para quitarlo.</span>
      </div>

      {footnote !== undefined ? (
        footnote
      ) : (
        <p className="text-[10px] text-muted-foreground">
          Guardar aquí no recalcula nada al momento: el patrón se aplica en el próximo{" "}
          <span className="font-medium text-foreground">Rellenar foto</span> o{" "}
          <span className="font-medium text-foreground">Regenerar</span>.
        </p>
      )}
    </div>
  );
}
