"use client";

/**
 * Piezas de campo del atleta que comparten el ALTA (`athlete-form.tsx`, dentro
 * del diálogo «Nuevo atleta») y la FICHA (`athlete-ficha.tsx`, la pestaña
 * Resumen). Cada una pinta lo suyo y deja un `<input type="hidden">` con el
 * `name` que lee `updateAthlete`/`createAthlete`: el contrato con el servidor
 * vive aquí una sola vez, y ninguna de las dos pantallas lo puede desviar.
 *
 * `form`: en la ficha los campos están repartidos por varias tarjetas y el
 * `<form>` vive en la barra pegada de abajo, así que cada input se asocia a él
 * por el atributo HTML `form` (no por estar dentro). En el alta no hace falta.
 */

import * as React from "react";
import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS, WEEKDAYS } from "@/lib/format";
import {
  FieldOriginBadge,
  type FieldOriginInfo,
} from "@/components/athletes/field-origin-badge";
import { FieldHistoryModal } from "@/components/athletes/field-history-modal";
import { OPCIONES_MODALIDAD_FICHA } from "@/lib/periodization/vocabulario-modalidad";

export const CLEAR_VALUE = "__clear__";

/** Las modalidades de la ficha, de su único sitio (vocabulario-modalidad.ts). */
export const MODALITY_OPTIONS = OPCIONES_MODALIDAD_FICHA;

// D-A — limitador declarado por el coach, por disciplina.
export const PERFORMANCE_LIMITER_OPTIONS: Array<{
  value: string;
  label: string;
}> = [
  { value: "vo2max", label: "VO2max (potencia aeróbica)" },
  { value: "economy", label: "Economía de movimiento" },
  { value: "strength", label: "Fuerza" },
  { value: "none", label: "Sin limitador claro" },
];

// D-F — género (V1: solo captura el dato).
export const GENDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "male", label: "Hombre" },
  { value: "female", label: "Mujer" },
  { value: "other", label: "Otro" },
  { value: "prefer_not_to_say", label: "Prefiere no decirlo" },
];

export function parseFloatOrNull(s: string): number | null {
  if (s == null || s.trim() === "") return null;
  const n = Number.parseFloat(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function round1(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

/**
 * La banda de volumen (semana más fácil ≤ objetivo ≤ más difícil), en el
 * cliente para avisar antes de enviar. El servidor la vuelve a validar
 * (`validateAtpVolumeBand`): esto solo adelanta el aviso.
 */
export function volumeBandError(
  target: string,
  min: string,
  max: string,
): string | null {
  const t = parseFloatOrNull(target);
  const lo = parseFloatOrNull(min);
  const hi = parseFloatOrNull(max);
  if (lo != null && t != null && lo > t) {
    return "La semana más fácil no puede superar a las horas objetivo.";
  }
  if (hi != null && t != null && hi < t) {
    return "La semana más difícil no puede ser menor que las horas objetivo.";
  }
  if (lo != null && hi != null && lo > hi) {
    return "La semana más fácil no puede superar a la más difícil.";
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Botones de opción y de día                                                  */
/* -------------------------------------------------------------------------- */

interface OptionButtonProps {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  /** Nota corta al pasar o mantener (la referencia que no cabe en la etiqueta). */
  title?: string;
}

/** Una opción de un grupo `radiogroup` pintada como botón. */
export function OptionButton({
  selected,
  disabled,
  onClick,
  children,
  className,
  title,
}: OptionButtonProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors outline-none pointer-coarse:min-h-11 pointer-coarse:px-3.5 focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-foreground/30 bg-foreground text-background"
          : "border-border bg-background text-muted-foreground hover:text-foreground",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}

interface DayTogglesProps {
  days: number[];
  onToggle: (d: number) => void;
  disabled?: boolean;
  ariaLabel: string;
  /** Tamaño del botón: `md` = 32 px (alta), `sm` = 28 px (ficha densa). */
  size?: "sm" | "md";
}

/** Los siete días como botones conmutables (L M X J V S D). */
export function DayToggles({
  days,
  onToggle,
  disabled,
  ariaLabel,
  size = "md",
}: DayTogglesProps) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={ariaLabel}>
      {WEEKDAYS.map((d) => {
        const selected = days.includes(d);
        return (
          <button
            key={d}
            type="button"
            onClick={() => onToggle(d)}
            disabled={disabled}
            aria-pressed={selected}
            className={cn(
              "inline-flex items-center justify-center rounded-md border text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              size === "sm" ? "h-7 w-7" : "h-8 w-8",
              "pointer-coarse:size-11",
              selected
                ? "border-foreground/30 bg-foreground text-background"
                : "border-border bg-background text-muted-foreground hover:text-foreground",
              disabled && "cursor-not-allowed opacity-50",
            )}
          >
            {WEEKDAY_LABELS[d - 1]}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Etiqueta de campo con origen e historial                                    */
/* -------------------------------------------------------------------------- */

interface HistoryBtnProps {
  field: string;
  label: string;
  showHistory: boolean;
  athleteId?: string;
}

/**
 * Botón de historial de UN campo: un icono pequeño con su nombre accesible
 * («Ver historial de cambios de …»). Solo existe en edición: en el alta no hay
 * historial que enseñar.
 */
export function HistoryBtn({
  field,
  label,
  showHistory,
  athleteId,
}: HistoryBtnProps) {
  if (!showHistory || athleteId == null) return null;
  return (
    <FieldHistoryModal
      athleteId={athleteId}
      field={field}
      fieldLabelEs={label}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground pointer-coarse:size-11 hover:text-foreground"
          aria-label={`Ver historial de cambios de ${label}`}
          title={`Historial de ${label}`}
          data-testid="field-history-trigger"
        >
          <History aria-hidden="true" />
        </Button>
      }
    />
  );
}

interface FieldHeaderProps extends HistoryBtnProps {
  /** La etiqueta del campo (un `<Label>`, una insignia de disciplina…). */
  children: React.ReactNode;
  origin?: FieldOriginInfo | null;
}

/**
 * Fila de etiqueta de UN campo: la etiqueta, y pegados a ella quién lo
 * rellenó y su icono de historial. Antes los botones de varios campos se
 * amontonaban en la cabecera del bloque y no se sabía cuál era de qué campo:
 * aquí cada uno va junto a la etiqueta del suyo.
 */
export function FieldHeader({
  children,
  origin,
  field,
  label,
  showHistory,
  athleteId,
}: FieldHeaderProps) {
  return (
    <div className="flex min-h-6 flex-wrap items-center gap-x-1.5 gap-y-0.5 pointer-coarse:min-h-11">
      {children}
      <div className="flex items-center gap-1">
        <HistoryBtn
          showHistory={showHistory}
          athleteId={athleteId}
          field={field}
          label={label}
        />
        <FieldOriginBadge origin={origin} compact />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Selects con su input oculto                                                 */
/* -------------------------------------------------------------------------- */

interface HiddenSelectProps {
  name: string;
  value: string;
  onValueChange: (v: string) => void;
  disabled?: boolean;
  /** Id del `<form>` al que se asocia el input oculto (atributo HTML `form`). */
  form?: string;
  /** Nombre accesible del disparador. */
  ariaLabel?: string;
  size?: "sm" | "default";
  className?: string;
}

/** D-A — select de limitador (vo2max/economy/strength/none) por disciplina. */
export function PerformanceLimiterSelect(props: HiddenSelectProps) {
  return (
    <OptionsSelect
      {...props}
      options={PERFORMANCE_LIMITER_OPTIONS}
      emptyLabel="Sin declarar"
    />
  );
}

/** D-F — select de género (V1: solo captura el dato). */
export function GenderSelect(props: HiddenSelectProps) {
  return (
    <OptionsSelect
      {...props}
      options={GENDER_OPTIONS}
      emptyLabel="Sin especificar"
    />
  );
}

function OptionsSelect({
  name,
  value,
  onValueChange,
  disabled,
  form,
  ariaLabel,
  size,
  className,
  options,
  emptyLabel,
}: HiddenSelectProps & {
  options: Array<{ value: string; label: string }>;
  emptyLabel: string;
}) {
  const selectedLabel = options.find((opt) => opt.value === value)?.label;

  return (
    <>
      <input type="hidden" name={name} value={value} form={form} />
      <Select
        value={value === "" ? CLEAR_VALUE : value}
        onValueChange={(v: string | null) =>
          onValueChange(!v || v === CLEAR_VALUE ? "" : v)
        }
        disabled={disabled}
      >
        <SelectTrigger
          className={cn("w-full", className)}
          size={size}
          aria-label={ariaLabel}
        >
          {/* Sin children explícitos, <SelectValue> cae a pintar el `value`
              crudo ("__clear__") en el estado CERRADO en vez del placeholder
              (mismo gotcha ya arreglado en los selects de nivel). */}
          <SelectValue placeholder={emptyLabel}>
            {selectedLabel ?? (
              <span className="text-muted-foreground">{emptyLabel}</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CLEAR_VALUE}>
            <span className="text-muted-foreground">{emptyLabel}</span>
          </SelectItem>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
