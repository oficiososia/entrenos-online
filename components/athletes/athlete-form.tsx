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
import { isDisciplineCode } from "@/lib/workouts/codigos";
import {
  YEARS_EXPERIENCE_MAX,
  yearsExperienceFieldName,
} from "@/lib/athletes/experience";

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
  /** Fase 1 copiloto de individualizacion — vector rico del atleta. */
  body_weight_kg: string;
  performance_limiter_swim: string; // "" | vo2max | economy | strength | none
  performance_limiter_bike: string;
  performance_limiter_run: string;
  gender: string; // "" | male | female | other | prefer_not_to_say
  menstrual_cycle_tracking: boolean;
  /** Id del atleta en intervals.icu — para publicarle la semana en su reloj. */
  intervals_icu_athlete_id: string;
}

/**
 * Mapa `field_name -> origin info` que recibimos del server para mostrar los
 * badges "rellenado por X". Sólo nos interesa la forma mínima que usa
 * `FieldOriginBadge` — el shape completo vive en
 * `lib/athletes/field-actions.ts#FieldOrigin`.
 */
export type AthleteFieldOrigins = Record<string, FieldOriginInfo>;

/** Años de experiencia de una disciplina, tal y como los pinta la ficha. */
export interface DisciplineExperience {
  disciplineId: number;
  code: string;
  name: string;
  /** `null` = sin declarar. */
  years: number | null;
  /** `false` si el atleta no tiene nivel declarado en esa disciplina. */
  hasLevel: boolean;
}

export interface AthleteExperience {
  disciplines: DisciplineExperience[];
  /** `false` = `athlete_discipline_levels.years_experience` no existe en esta BD. */
  available: boolean;
}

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
  /**
   * Años de experiencia por disciplina (solo en edición: cuelgan de la fila de
   * nivel, que en el alta todavía no existe). Se envían con el mismo
   * formulario como `years_experience_<discipline_id>`.
   */
  experience?: AthleteExperience;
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

// D-A — limitador declarado por el coach, por disciplina.
const PERFORMANCE_LIMITER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "vo2max", label: "VO2max (potencia aeróbica)" },
  { value: "economy", label: "Economía de movimiento" },
  { value: "strength", label: "Fuerza" },
  { value: "none", label: "Sin limitador claro" },
];

// D-F — género (V1: solo captura el dato).
const GENDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "male", label: "Hombre" },
  { value: "female", label: "Mujer" },
  { value: "other", label: "Otro" },
  { value: "prefer_not_to_say", label: "Prefiere no decirlo" },
];

export function AthleteForm({
  mode,
  defaultValues,
  formId,
  disabled,
  athleteId,
  photoUrl,
  fieldOrigins,
  experience,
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

  // ---- Fase 1 copiloto de individualizacion — vector rico del atleta ----
  const [bodyWeightKg, setBodyWeightKg] = React.useState<string>(
    defaultValues?.body_weight_kg ?? "",
  );
  const [limiterSwim, setLimiterSwim] = React.useState<string>(
    defaultValues?.performance_limiter_swim ?? "",
  );
  const [limiterBike, setLimiterBike] = React.useState<string>(
    defaultValues?.performance_limiter_bike ?? "",
  );
  const [limiterRun, setLimiterRun] = React.useState<string>(
    defaultValues?.performance_limiter_run ?? "",
  );
  const [gender, setGender] = React.useState<string>(
    defaultValues?.gender ?? "",
  );
  const [menstrualCycleTracking, setMenstrualCycleTracking] =
    React.useState<boolean>(defaultValues?.menstrual_cycle_tracking ?? false);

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

  // Sólo mostramos el botón "Historial" si estamos en edit y hay athleteId.
  // En create no hay historial que mostrar. El componente vive fuera del
  // render (top-level) para no recrearse en cada pasada.
  const showHistory = mode === "edit" && athleteId != null;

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
          <FieldHeader
            origin={fieldOrigins?.birthdate}
            showHistory={showHistory}
            athleteId={athleteId}
            field="birthdate"
            label="Fecha de nacimiento"
          >
            <Label htmlFor={`${formId}-birthdate`}>Fecha de nacimiento</Label>
          </FieldHeader>
          <Input
            id={`${formId}-birthdate`}
            name="birthdate"
            type="date"
            defaultValue={defaultValues?.birthdate ?? ""}
            disabled={disabled}
          />
        </div>
      </div>

      {mode === "edit" && defaultValues?.notes ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-notes`}>
            Notas antiguas (solo lectura)
          </Label>
          <Textarea
            id={`${formId}-notes`}
            rows={3}
            defaultValue={defaultValues.notes}
            disabled
          />
        </div>
      ) : null}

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
        <FieldHeader
          origin={fieldOrigins?.modality}
          showHistory={showHistory}
          athleteId={athleteId}
          field="modality"
          label="Modalidad"
        >
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Modalidad del atleta
          </span>
        </FieldHeader>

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

        <FieldHeader
          origin={fieldOrigins?.includes_gym}
          showHistory={showHistory}
          athleteId={athleteId}
          field="includes_gym"
          label="Entrenamiento de fuerza"
        >
          <label className="flex items-center gap-2 text-sm text-foreground">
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
        </FieldHeader>
        <input
          type="hidden"
          name="includes_gym"
          value={includesGym ? "true" : "false"}
        />
      </div>

      {/* ---------------------- Preferencias de entrenamiento ---------------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Preferencias de entrenamiento (atleta)
        </span>

        <div className="flex flex-col gap-1.5">
          <FieldHeader
            origin={fieldOrigins?.available_days}
            showHistory={showHistory}
            athleteId={athleteId}
            field="available_days"
            label="Días disponibles"
          >
            <Label>Días disponibles</Label>
          </FieldHeader>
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
            <FieldHeader
              origin={fieldOrigins?.weekly_hours_target}
              showHistory={showHistory}
              athleteId={athleteId}
              field="weekly_hours_target"
              label="Horas/semana objetivo"
            >
              <Label htmlFor={`${formId}-weekly_hours_target`}>
                Horas/semana objetivo
              </Label>
            </FieldHeader>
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

          <div className="flex flex-col gap-1.5">
            <div className="flex min-h-7 items-center">
              <Label htmlFor={`${formId}-intervals_icu_athlete_id`}>
                Id de intervals.icu
              </Label>
            </div>
            <Input
              id={`${formId}-intervals_icu_athlete_id`}
              name="intervals_icu_athlete_id"
              inputMode="numeric"
              placeholder="p.ej. i664334"
              defaultValue={defaultValues?.intervals_icu_athlete_id ?? ""}
              disabled={disabled}
            />
            <p className="text-muted-foreground text-xs">
              Para publicarle la semana en su calendario y que le baje al reloj.
              Lo ve en intervals.icu → Ajustes. Necesita haberte aceptado como
              entrenador allí.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-constraints_notes`}>
            Notas de restricciones (atleta)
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
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Curva de volumen y recuperación
        </span>

        {/* current_fitness_level */}
        <div className="flex flex-col gap-1.5">
          <FieldHeader
            origin={fieldOrigins?.current_fitness_level}
            showHistory={showHistory}
            athleteId={athleteId}
            field="current_fitness_level"
            label="Nivel de forma actual"
          >
            <Label>Nivel de forma actual</Label>
          </FieldHeader>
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
            Afecta cuánta base extra se añade entre carreras objetivo.
          </p>
        </div>

        {/* recovery_cycle_weeks */}
        <div className="flex flex-col gap-1.5">
          <FieldHeader
            origin={fieldOrigins?.recovery_cycle_weeks}
            showHistory={showHistory}
            athleteId={athleteId}
            field="recovery_cycle_weeks"
            label="Ciclo de recuperación"
          >
            <Label>Ciclo de recuperación</Label>
          </FieldHeader>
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
            {`Una de cada ${recoveryCycle || "3 o 4"} semanas será de descarga.`}
          </p>
        </div>

        {/* min / max weekly hours */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <FieldHeader
              origin={fieldOrigins?.min_weekly_hours}
              showHistory={showHistory}
              athleteId={athleteId}
              field="min_weekly_hours"
              label="Semana más fácil (horas)"
            >
              <Label htmlFor={`${formId}-min_weekly_hours`}>
                Semana más fácil (horas)
              </Label>
            </FieldHeader>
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
              Referencia: ~40-50% del promedio semanal.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <FieldHeader
              origin={fieldOrigins?.max_weekly_hours}
              showHistory={showHistory}
              athleteId={athleteId}
              field="max_weekly_hours"
              label="Semana más difícil (horas)"
            >
              <Label htmlFor={`${formId}-max_weekly_hours`}>
                Semana más difícil (horas)
              </Label>
            </FieldHeader>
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
              Referencia: ~120-150% del promedio semanal.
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

      {/* ---------------- Experiencia: años por disciplina ---------------- */}
      {mode === "edit" && experience ? (
        <ExperienceBlock
          formId={formId}
          experience={experience}
          disabled={disabled}
        />
      ) : null}

      {/* ------- Vector rico del atleta (copiloto de individualización) ------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Perfil para individualización
        </span>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <FieldHeader
              origin={fieldOrigins?.body_weight_kg}
              showHistory={showHistory}
              athleteId={athleteId}
              field="body_weight_kg"
              label="Peso corporal"
            >
              <Label htmlFor={`${formId}-body_weight_kg`}>
                Peso corporal (kg)
              </Label>
            </FieldHeader>
            <Input
              id={`${formId}-body_weight_kg`}
              name="body_weight_kg"
              type="number"
              inputMode="decimal"
              min={20}
              max={200}
              step={0.1}
              placeholder="p.ej. 68.5"
              value={bodyWeightKg}
              onChange={(e) => setBodyWeightKg(e.target.value)}
              disabled={disabled}
            />
          </div>
        </div>

        {/* D-A — limitador declarado por el coach, por disciplina */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-foreground">
            Limitador de rendimiento por disciplina
          </span>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <FieldHeader
                origin={fieldOrigins?.performance_limiter_swim}
                showHistory={showHistory}
                athleteId={athleteId}
                field="performance_limiter_swim"
                label="Limitador natación"
              >
                <DisciplineBadge code="natacion" size="sm" />
              </FieldHeader>
              <PerformanceLimiterSelect
                name="performance_limiter_swim"
                value={limiterSwim}
                onValueChange={setLimiterSwim}
                disabled={disabled}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldHeader
                origin={fieldOrigins?.performance_limiter_bike}
                showHistory={showHistory}
                athleteId={athleteId}
                field="performance_limiter_bike"
                label="Limitador ciclismo"
              >
                <DisciplineBadge code="ciclismo" size="sm" />
              </FieldHeader>
              <PerformanceLimiterSelect
                name="performance_limiter_bike"
                value={limiterBike}
                onValueChange={setLimiterBike}
                disabled={disabled}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldHeader
                origin={fieldOrigins?.performance_limiter_run}
                showHistory={showHistory}
                athleteId={athleteId}
                field="performance_limiter_run"
                label="Limitador carrera"
              >
                <DisciplineBadge code="carrera" size="sm" />
              </FieldHeader>
              <PerformanceLimiterSelect
                name="performance_limiter_run"
                value={limiterRun}
                onValueChange={setLimiterRun}
                disabled={disabled}
              />
            </div>
          </div>
        </div>

        {/* D-F — género y seguimiento de ciclo menstrual (V1: solo captura) */}
        <div className="flex flex-col gap-2">
          <FieldHeader
            origin={fieldOrigins?.gender}
            showHistory={showHistory}
            athleteId={athleteId}
            field="gender"
            label="Género"
          >
            <span className="text-xs font-medium text-foreground">
              Género
            </span>
          </FieldHeader>
          <div className="max-w-xs">
            <GenderSelect
              name="gender"
              value={gender}
              onValueChange={setGender}
              disabled={disabled}
            />
          </div>
          {gender === "female" ? (
            <FieldHeader
              origin={fieldOrigins?.menstrual_cycle_tracking}
              showHistory={showHistory}
              athleteId={athleteId}
              field="menstrual_cycle_tracking"
              label="Seguimiento de ciclo menstrual"
            >
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={menstrualCycleTracking}
                  onChange={(e) =>
                    setMenstrualCycleTracking(e.currentTarget.checked)
                  }
                  disabled={disabled}
                  aria-label="Seguimiento de ciclo menstrual"
                  className="h-4 w-4 rounded border-border accent-foreground"
                />
                <span>Hacer seguimiento del ciclo menstrual</span>
              </label>
            </FieldHeader>
          ) : null}
          <input
            type="hidden"
            name="menstrual_cycle_tracking"
            value={
              gender === "female" && menstrualCycleTracking ? "true" : "false"
            }
          />
        </div>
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

interface ExperienceBlockProps {
  formId: string;
  experience: AthleteExperience;
  disabled?: boolean;
}

/**
 * Bloque «Experiencia»: los años del atleta EN cada deporte. Es la única forma
 * de pedir los años (el global «Años de entrenamiento» salió de la ficha) y se
 * guarda con el «Guardar cambios» de la ficha, no con un botón por fila.
 */
function ExperienceBlock({ formId, experience, disabled }: ExperienceBlockProps) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Experiencia
        </span>
        <p className="text-[11px] text-muted-foreground">
          Años que lleva en cada deporte: no es lo mismo 12 años de natación y 2
          de carrera que al revés.
        </p>
      </div>
      {!experience.available ? (
        <p className="text-xs text-muted-foreground">
          Los años por disciplina todavía no están disponibles: falta aplicar su
          migración en esta base de datos.
        </p>
      ) : experience.disciplines.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No hay disciplinas configuradas.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {experience.disciplines.map((d) => {
            const id = `${formId}-${yearsExperienceFieldName(d.disciplineId)}`;
            return (
              <div key={d.disciplineId} className="flex flex-col gap-1.5">
                <div className="flex min-h-7 items-center">
                  {isDisciplineCode(d.code) ? (
                    <DisciplineBadge code={d.code} size="sm" />
                  ) : (
                    <Label htmlFor={id}>{d.name}</Label>
                  )}
                </div>
                {d.hasLevel ? (
                  <div className="flex items-center gap-2">
                    <Input
                      id={id}
                      name={yearsExperienceFieldName(d.disciplineId)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={YEARS_EXPERIENCE_MAX}
                      step={1}
                      placeholder="—"
                      defaultValue={d.years != null ? String(d.years) : ""}
                      aria-label={`Años de experiencia en ${d.name}`}
                      disabled={disabled}
                      className="w-24"
                    />
                    <span className="text-xs text-muted-foreground">años</span>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Declara antes su nivel en «Niveles por disciplina».
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface HistoryBtnProps {
  field: string;
  label: string;
  showHistory: boolean;
  athleteId?: string;
}

/**
 * Botón "Historial" — sólo se muestra en modo edit con athleteId conocido.
 * Componente top-level (no definido dentro del render de AthleteForm) para
 * que no se recree en cada pasada.
 */
function HistoryBtn({ field, label, showHistory, athleteId }: HistoryBtnProps) {
  if (!showHistory || athleteId == null) return null;
  return (
    <FieldHistoryModal
      athleteId={athleteId}
      field={field}
      fieldLabelEs={label}
    />
  );
}

interface FieldHeaderProps extends HistoryBtnProps {
  /** La etiqueta del campo (un `<Label>`, una insignia de disciplina…). */
  children: React.ReactNode;
  origin?: FieldOriginInfo | null;
}

/**
 * Fila de etiqueta de UN campo: la etiqueta a la izquierda y, a su derecha,
 * quién lo rellenó y su botón «Historial». Antes los botones de varios campos
 * se amontonaban en la cabecera del bloque (dos, tres, cuatro «Historial»
 * seguidos) y no se sabía cuál era de qué campo: aquí cada uno va pegado a la
 * etiqueta del suyo.
 */
function FieldHeader({
  children,
  origin,
  field,
  label,
  showHistory,
  athleteId,
}: FieldHeaderProps) {
  return (
    <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-2 gap-y-1">
      {children}
      <div className="flex items-center gap-1.5">
        <FieldOriginBadge origin={origin} />
        <HistoryBtn
          showHistory={showHistory}
          athleteId={athleteId}
          field={field}
          label={label}
        />
      </div>
    </div>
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
          {/* Mismo gotcha ya arreglado en athlete-levels-editor.tsx: sin
              children explícitos, <SelectValue> cae a pintar el `value` crudo
              ("__clear__") en el estado CERRADO en vez del placeholder. */}
          <SelectValue placeholder="Sin nivel">
            {value === CLEAR_VALUE || value === "" ? (
              <span className="text-muted-foreground">Sin nivel</span>
            ) : (
              <LevelBadge n={Number(value)} size="sm" />
            )}
          </SelectValue>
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

interface PerformanceLimiterSelectProps {
  name: string;
  value: string;
  onValueChange: (v: string) => void;
  disabled?: boolean;
}

/** D-A — select de limitador (vo2max/economy/strength/none) por disciplina. */
function PerformanceLimiterSelect({
  name,
  value,
  onValueChange,
  disabled,
}: PerformanceLimiterSelectProps) {
  const selectedLabel = PERFORMANCE_LIMITER_OPTIONS.find(
    (opt) => opt.value === value,
  )?.label;

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <Select
        value={value === "" ? CLEAR_VALUE : value}
        onValueChange={(v: string | null) =>
          onValueChange(!v || v === CLEAR_VALUE ? "" : v)
        }
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          {/* Mismo gotcha ya arreglado en athlete-levels-editor.tsx: sin
              children explícitos, <SelectValue> cae a pintar el `value` crudo
              ("__clear__") en el estado CERRADO en vez del placeholder. */}
          <SelectValue placeholder="Sin declarar">
            {selectedLabel ?? (
              <span className="text-muted-foreground">Sin declarar</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CLEAR_VALUE}>
            <span className="text-muted-foreground">Sin declarar</span>
          </SelectItem>
          {PERFORMANCE_LIMITER_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

interface GenderSelectProps {
  name: string;
  value: string;
  onValueChange: (v: string) => void;
  disabled?: boolean;
}

/** D-F — select de género (V1: solo captura el dato). */
function GenderSelect({ name, value, onValueChange, disabled }: GenderSelectProps) {
  const selectedLabel = GENDER_OPTIONS.find((opt) => opt.value === value)?.label;

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <Select
        value={value === "" ? CLEAR_VALUE : value}
        onValueChange={(v: string | null) =>
          onValueChange(!v || v === CLEAR_VALUE ? "" : v)
        }
        disabled={disabled}
      >
        <SelectTrigger className="w-full">
          {/* Mismo gotcha ya arreglado en athlete-levels-editor.tsx: sin
              children explícitos, <SelectValue> cae a pintar el `value` crudo
              ("__clear__") en el estado CERRADO en vez del placeholder. */}
          <SelectValue placeholder="Sin especificar">
            {selectedLabel ?? (
              <span className="text-muted-foreground">Sin especificar</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CLEAR_VALUE}>
            <span className="text-muted-foreground">Sin especificar</span>
          </SelectItem>
          {GENDER_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
