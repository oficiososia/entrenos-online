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
import { WEEKDAY_LABELS, WEEKDAY_NAMES, WEEKDAYS } from "@/lib/format";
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
        "inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors outline-none pointer-coarse:min-h-11 pointer-coarse:px-3.5 foco",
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
  /**
   * Los días marcados vienen del GRUPO, no de la ficha: tinte Tritón con
   * borde discontinuo (su marca propia) y «del grupo» en el nombre accesible.
   */
  heredados?: boolean;
}

/**
 * EL ASPECTO DE UN DÍA (pulido 3, 21-dic-2026), uno solo en toda la app:
 *   encendido  relleno Profundo/Tritón con su tinta (6,4:1 en los dos temas);
 *   apagado    hueco con filete de control (`--input`, 3:1) y texto gris;
 *   heredado   tinte Tritón, texto Tritón y borde DISCONTINUO: viene del grupo.
 * Antes, encendido era `bg-foreground` (blanco en oscuro: los siete días se
 * veían iguales) y el heredado era un gris al 10 % que parecía apagado.
 */
export function claseDeDia({
  encendido,
  heredado = false,
  size = "md",
}: {
  encendido: boolean;
  heredado?: boolean;
  size?: "sm" | "md";
}): string {
  return cn(
    "inline-flex items-center justify-center rounded-md border text-xs font-semibold outline-none foco",
    "transition-[background-color,color,border-color,transform] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.96]",
    size === "sm" ? "h-7 w-7" : "h-8 w-8",
    "pointer-coarse:size-11",
    encendido
      ? heredado
        ? "border-dashed border-primary bg-acento-tinte text-acento"
        : "border-primary bg-primary text-primary-foreground"
      : "border-input bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
  );
}

/** Los siete días como botones conmutables (L M X J V S D). */
export function DayToggles({
  days,
  onToggle,
  disabled,
  ariaLabel,
  size = "md",
  heredados = false,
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
            aria-label={selected && heredados ? `${WEEKDAY_NAMES[d - 1]}, del grupo` : WEEKDAY_NAMES[d - 1]}
            title={selected && heredados ? "Del grupo" : undefined}
            className={cn(
              claseDeDia({ encendido: selected, heredado: heredados, size }),
              // Lo que manda el grupo se lee entero aunque no se pueda tocar.
              disabled && (heredados ? "cursor-not-allowed active:scale-100" : "cursor-not-allowed opacity-50"),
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
  /** Todo en una línea, sin saltar (celdas de tabla: el historial al lado). */
  enLinea?: boolean;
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
  enLinea = false,
}: FieldHeaderProps) {
  return (
    <div
      className={cn(
        "flex min-h-6 items-center gap-x-1.5 gap-y-0.5 pointer-coarse:min-h-11",
        enLinea ? "flex-nowrap" : "flex-wrap",
      )}
    >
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
