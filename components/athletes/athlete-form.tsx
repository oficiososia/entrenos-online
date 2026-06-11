"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS, WEEKDAYS } from "@/lib/format";
import {
  AthletePhotoPlaceholder,
  AthletePhotoUploader,
} from "@/components/athletes/athlete-photo-uploader";
import {
  FieldOriginBadge,
  type FieldOriginInfo,
} from "@/components/athletes/field-origin-badge";
import { FieldHistoryModal } from "@/components/athletes/field-history-modal";

export interface AthleteFormValues {
  first_name: string;
  last_name: string;
  email: string;
  birthdate: string;
  notes: string;
  /** Initial levels for create mode. Ignored on edit. */
  level_natacion: string;
  level_ciclismo: string;
  level_carrera: string;
  /** Disponibilidad */
  available_days: number[];
  weekly_hours_target: string;
  constraints_notes: string;
  /** ATP — curva de volumen y recuperación (TrainingPeaks). */
  current_fitness_level: string; // "" | "weak" | "strong"
  recovery_cycle_weeks: string; // "" | "3" | "4"
  min_weekly_hours: string;
  max_weekly_hours: string;
  /** MM — modalidad y entrenamiento de fuerza. */
  modality: string; // triathlon | running_only | cycling_only | swimming_only
  includes_gym: boolean;
}

/**
 * Mapa `field_name -> origin info` que recibimos del server para mostrar los
 * badges "rellenado por X". Sólo nos interesa la forma mínima que usa
 * `FieldOriginBadge` — el shape completo vive en
 * `lib/athletes/field-actions.ts#FieldOrigin`.
 */
export type AthleteFieldOrigins = Record<string, FieldOriginInfo>;

interface AthleteFormProps {
  mode: "create" | "edit";
  defaultValues?: Partial<AthleteFormValues>;
  formId: string;
  disabled?: boolean;
  /** Solo se usa en modo edit — id del atleta para subir/borrar la foto. */
  athleteId?: string;
  /** URL pública actual de la foto (modo edit). */
  photoUrl?: string | null;
  /**
   * Mapa de orígenes por campo (BD.4). Si está presente, junto a cada campo
   * editable se renderiza `<FieldOriginBadge />` con quién/cuándo lo cambió.
   */
  fieldOrigins?: AthleteFieldOrigins;
}

const DISCIPLINES_FOR_LEVELS: DisciplineCode[] = [
  "natacion",
  "ciclismo",
  "carrera",
];

const LEVEL_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);

const CLEAR_VALUE = "__clear__";

const MODALITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "triathlon", label: "Triatleta (las 3 disciplinas)" },
  { value: "running_only", label: "Solo running" },
  { value: "cycling_only", label: "Solo ciclismo" },
  { value: "swimming_only", label: "Solo natación" },
];

export function AthleteForm({
  mode,
  defaultValues,
  formId,
  disabled,
  athleteId,
  photoUrl,
  fieldOrigins,
}: AthleteFormProps) {
  const initialDays =
    defaultValues?.available_days && defaultValues.available_days.length > 0
      ? defaultValues.available_days
      : [1, 2, 3, 4, 5, 6, 7];
  const [days, setDays] = React.useState<number[]>(initialDays);

  function toggleDay(d: number) {
    setDays((curr) =>
      curr.includes(d) ? curr.filter((x) => x !== d) : [...curr, d].sort(),
    );
  }

  // ---- ATP — curva de volumen y recuperación ----
  const [weeklyHoursTarget, setWeeklyHoursTarget] = React.useState<string>(
    defaultValues?.weekly_hours_target ?? "",
  );
  const [fitnessLevel, setFitnessLevel] = React.useState<string>(
    defaultValues?.current_fitness_level ?? "",
  );
  const [recoveryCycle, setRecoveryCycle] = React.useState<string>(
    defaultValues?.recovery_cycle_weeks ?? "",
  );
  const [minHours, setMinHours] = React.useState<string>(
    defaultValues?.min_weekly_hours ?? "",
  );
  const [maxHours, setMaxHours] = React.useState<string>(
    defaultValues?.max_weekly_hours ?? "",
  );

  // ---- MM — modalidad / gimnasio ----
  const [modality, setModality] = React.useState<string>(
    defaultValues?.modality ?? "triathlon",
  );
  const [includesGym, setIncludesGym] = React.useState<boolean>(
    defaultValues?.includes_gym ?? false,
  );

  const parsedTarget = parseFloatOrNull(weeklyHoursTarget);
  const parsedMin = parseFloatOrNull(minHours);
  const parsedMax = parseFloatOrNull(maxHours);

  const minHint =
    parsedTarget != null ? round1(parsedTarget * 0.5) : null;
  const maxHint =
    parsedTarget != null ? round1(parsedTarget * 1.3) : null;

  let bandError: string | null = null;
  if (
    parsedMin != null &&
    parsedTarget != null &&
    parsedMin > parsedTarget
  ) {
    bandError = "La semana más fácil no puede superar a las horas objetivo.";
  } else if (
    parsedMax != null &&
    parsedTarget != null &&
    parsedMax < parsedTarget
  ) {
    bandError =
      "La semana más difícil no puede ser menor que las horas objetivo.";
  } else if (
    parsedMin != null &&
    parsedMax != null &&
    parsedMin > parsedMax
  ) {
    bandError = "La semana más fácil no puede superar a la más difícil.";
  }

  // Helper local: muestra el botón "Historial" sólo si estamos en edit y hay
  // athleteId. En create no hay historial que mostrar.
  const showHistory = mode === "edit" && athleteId != null;
  function HistoryBtn({ field, label }: { field: string; label: string }) {
    if (!showHistory) return null;
    return (
      <FieldHistoryModal
        athleteId={athleteId!}
        field={field}
        fieldLabelEs={label}
      />
    );
  }

  return (
    <div id={formId} className="flex flex-col gap-4">
      {mode === "edit" && athleteId ? (
        <AthletePhotoUploader
          athleteId={athleteId}
          firstName={defaultValues?.first_name ?? ""}
          lastName={defaultValues?.last_name ?? ""}
          initialPhotoUrl={photoUrl ?? null}
        />
      ) : mode === "create" ? (
        <AthletePhotoPlaceholder
          firstName={defaultValues?.first_name ?? ""}
          lastName={defaultValues?.last_name ?? ""}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-first_name`}>Nombre</Label>
          <Input
            id={`${formId}-first_name`}
            name="first_name"
            type="text"
            required
            autoComplete="given-name"
            defaultValue={defaultValues?.first_name ?? ""}
            disabled={disabled}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-last_name`}>Apellidos</Label>
          <Input
            id={`${formId}-last_name`}
            name="last_name"
            type="text"
            required
            autoComplete="family-name"
            defaultValue={defaultValues?.last_name ?? ""}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-email`}>Email</Label>
          <Input
            id={`${formId}-email`}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="opcional"
            defaultValue={defaultValues?.email ?? ""}
            disabled={disabled}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${formId}-birthdate`}>Fecha de nacimiento</Label>
            <div className="flex items-center gap-1.5">
              <FieldOriginBadge origin={fieldOrigins?.birthdate} />
              <HistoryBtn field="birthdate" label="Fecha de nacimiento" />
            </div>
          </div>
          <Input
            id={`${formId}-birthdate`}
            name="birthdate"
            type="date"
            defaultValue={defaultValues?.birthdate ?? ""}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${formId}-notes`}>Notas</Label>
        <Textarea
          id={`${formId}-notes`}
          name="notes"
          rows={3}
          placeholder="Observaciones, lesiones, preferencias…"
          defaultValue={defaultValues?.notes ?? ""}
          disabled={disabled}
        />
      </div>

      {mode === "create" ? (
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Niveles iniciales (opcional)
          </span>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {DISCIPLINES_FOR_LEVELS.map((code) => {
              const name = `level_${code}`;
              const defaultKey =
                code === "natacion"
                  ? "level_natacion"
                  : code === "ciclismo"
                    ? "level_ciclismo"
                    : "level_carrera";
              const def = defaultValues?.[defaultKey] ?? "";
              return (
                <div key={code} className="flex flex-col gap-1.5">
                  <DisciplineBadge code={code} size="sm" />
                  <LevelSelect
                    name={name}
                    defaultValue={def}
                    disabled={disabled}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* ---------------------- Modalidad ---------------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Modalidad del atleta
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <FieldOriginBadge origin={fieldOrigins?.modality} />
            <FieldOriginBadge origin={fieldOrigins?.includes_gym} />
            <HistoryBtn field="modality" label="Modalidad" />
            <HistoryBtn field="includes_gym" label="Entrenamiento de fuerza" />
          </div>
        </div>

        <input type="hidden" name="modality" value={modality} />
        <div
          role="radiogroup"
          aria-label="Modalidad del atleta"
          className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
        >
          {MODALITY_OPTIONS.map((opt) => (
            <OptionButton
              key={opt.value}
              selected={modality === opt.value}
              disabled={disabled}
              onClick={() => setModality(opt.value)}
            >
              {opt.label}
            </OptionButton>
          ))}
        </div>

        <label className="mt-1 flex items-center gap-2 text-sm text-foreground">
          {/* Mantenemos un checkbox nativo: el repo no tiene componente Checkbox
              en components/ui (sólo Switch). El value lo escribimos a un hidden
              field para que el FormData siempre lleve "true"/"false". */}
          <input
            type="checkbox"
            checked={includesGym}
            onChange={(e) => setIncludesGym(e.currentTarget.checked)}
            disabled={disabled}
            aria-label="Incluye entrenamiento de fuerza"
            className="h-4 w-4 rounded border-border accent-foreground"
          />
          <span>Incluye entrenamiento de fuerza / gimnasio</span>
        </label>
        <input
          type="hidden"
          name="includes_gym"
          value={includesGym ? "true" : "false"}
        />
      </div>

      {/* ---------------------- Disponibilidad ---------------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Disponibilidad
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <FieldOriginBadge origin={fieldOrigins?.available_days} />
            <FieldOriginBadge origin={fieldOrigins?.weekly_hours_target} />
            <HistoryBtn field="available_days" label="Días disponibles" />
            <HistoryBtn
              field="weekly_hours_target"
              label="Horas/semana objetivo"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Días disponibles</Label>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Días disponibles"
          >
            {WEEKDAYS.map((d) => {
              const selected = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(d)}
                  disabled={disabled}
                  aria-pressed={selected}
                  className={cn(
                    "inline-flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
          {/* Inputs ocultos para que FormData coleccione los días seleccionados. */}
          {days.map((d) => (
            <input
              key={d}
              type="hidden"
              name="available_days"
              value={String(d)}
            />
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-weekly_hours_target`}>
              Horas/semana objetivo
            </Label>
            <Input
              id={`${formId}-weekly_hours_target`}
              name="weekly_hours_target"
              type="number"
              inputMode="decimal"
              min={0}
              max={40}
              step={0.5}
              placeholder="p.ej. 8"
              value={weeklyHoursTarget}
              onChange={(e) => setWeeklyHoursTarget(e.target.value)}
              disabled={disabled}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-constraints_notes`}>
            Restricciones / notas físicas
          </Label>
          <Textarea
            id={`${formId}-constraints_notes`}
            name="constraints_notes"
            rows={3}
            placeholder="Lesiones, restricciones, comentarios para tener en cuenta…"
            defaultValue={defaultValues?.constraints_notes ?? ""}
            disabled={disabled}
          />
        </div>
      </div>

      {/* ------------- ATP — curva de volumen y recuperación ------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Curva de volumen y recuperación (ATP)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <FieldOriginBadge origin={fieldOrigins?.current_fitness_level} />
            <FieldOriginBadge origin={fieldOrigins?.recovery_cycle_weeks} />
            <FieldOriginBadge origin={fieldOrigins?.min_weekly_hours} />
            <FieldOriginBadge origin={fieldOrigins?.max_weekly_hours} />
            <HistoryBtn
              field="current_fitness_level"
              label="Nivel de forma actual"
            />
            <HistoryBtn
              field="recovery_cycle_weeks"
              label="Ciclo de recuperación"
            />
            <HistoryBtn
              field="min_weekly_hours"
              label="Semana más fácil (horas)"
            />
            <HistoryBtn
              field="max_weekly_hours"
              label="Semana más difícil (horas)"
            />
          </div>
        </div>

        {/* current_fitness_level */}
        <div className="flex flex-col gap-1.5">
          <Label>Nivel de forma actual</Label>
          <input
            type="hidden"
            name="current_fitness_level"
            value={fitnessLevel}
          />
          <div
            role="radiogroup"
            aria-label="Nivel de forma actual"
            className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap"
          >
            <OptionButton
              selected={fitnessLevel === "weak"}
              disabled={disabled}
              onClick={() =>
                setFitnessLevel((curr) => (curr === "weak" ? "" : "weak"))
              }
            >
              Principiante o sin historial reciente
            </OptionButton>
            <OptionButton
              selected={fitnessLevel === "strong"}
              disabled={disabled}
              onClick={() =>
                setFitnessLevel((curr) => (curr === "strong" ? "" : "strong"))
              }
            >
              Veterano con base sólida
            </OptionButton>
          </div>
          <p className="text-[11px] text-muted-foreground">
            TP-style: afecta cuánta base extra se añade entre carreras objetivo.
          </p>
        </div>

        {/* recovery_cycle_weeks */}
        <div className="flex flex-col gap-1.5">
          <Label>Ciclo de recuperación</Label>
          <input
            type="hidden"
            name="recovery_cycle_weeks"
            value={recoveryCycle}
          />
          <div
            role="radiogroup"
            aria-label="Ciclo de recuperación"
            className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap"
          >
            <OptionButton
              selected={recoveryCycle === "3"}
              disabled={disabled}
              onClick={() =>
                setRecoveryCycle((curr) => (curr === "3" ? "" : "3"))
              }
            >
              Cada 3 semanas (inexpertos o &gt;40 años)
            </OptionButton>
            <OptionButton
              selected={recoveryCycle === "4"}
              disabled={disabled}
              onClick={() =>
                setRecoveryCycle((curr) => (curr === "4" ? "" : "4"))
              }
            >
              Cada 4 semanas (veteranos o &lt;40 años)
            </OptionButton>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Cada N semanas, una será de descarga (deload).
          </p>
        </div>

        {/* min / max weekly hours */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-min_weekly_hours`}>
              Semana más fácil (horas)
            </Label>
            <Input
              id={`${formId}-min_weekly_hours`}
              name="min_weekly_hours"
              type="number"
              inputMode="decimal"
              min={0}
              max={40}
              step={0.5}
              placeholder={
                minHint != null ? `Sugerido: ${minHint}` : "p.ej. 4"
              }
              value={minHours}
              onChange={(e) => setMinHours(e.target.value)}
              disabled={disabled}
              aria-invalid={bandError ? true : undefined}
            />
            <p className="text-[11px] text-muted-foreground">
              TP recomienda ~40-50% del promedio semanal.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-max_weekly_hours`}>
              Semana más difícil (horas)
            </Label>
            <Input
              id={`${formId}-max_weekly_hours`}
              name="max_weekly_hours"
              type="number"
              inputMode="decimal"
              min={0}
              max={40}
              step={0.5}
              placeholder={
                maxHint != null ? `Sugerido: ${maxHint}` : "p.ej. 10"
              }
              value={maxHours}
              onChange={(e) => setMaxHours(e.target.value)}
              disabled={disabled}
              aria-invalid={bandError ? true : undefined}
            />
            <p className="text-[11px] text-muted-foreground">
              TP recomienda ~120-150% del promedio semanal.
            </p>
          </div>
        </div>

        {bandError ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
          >
            {bandError}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function parseFloatOrNull(s: string): number | null {
  if (s == null || s.trim() === "") return null;
  const n = Number.parseFloat(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function round1(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

interface OptionButtonProps {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function OptionButton({
  selected,
  disabled,
  onClick,
  children,
}: OptionButtonProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-foreground/30 bg-foreground text-background"
          : "border-border bg-background text-muted-foreground hover:text-foreground",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      {children}
    </button>
  );
}

interface LevelSelectProps {
  name: string;
  defaultValue: string;
  disabled?: boolean;
}

function LevelSelect({ name, defaultValue, disabled }: LevelSelectProps) {
  const [value, setValue] = React.useState<string>(defaultValue);
  const submitted = value === CLEAR_VALUE || value === "" ? "" : value;

  return (
    <>
      {/* Hidden input that mirrors selected value for FormData consumption. */}
      <input type="hidden" name={name} value={submitted} />
      <Select
        value={value || ""}
        onValueChange={(v: string | null) => setValue(v ?? "")}
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Sin nivel" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CLEAR_VALUE}>
            <span className="text-muted-foreground">Sin nivel</span>
          </SelectItem>
          {LEVEL_OPTIONS.map((n) => (
            <SelectItem key={n} value={String(n)}>
              <LevelBadge n={n} size="sm" />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
