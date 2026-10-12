"use client";

/**
 * Formulario de ALTA de un atleta (diálogo «Nuevo atleta»).
 *
 * La edición ya no pasa por aquí: vive en la ficha compacta
 * (`athlete-ficha.tsx`, pestaña Resumen), repartida en tarjetas. Las dos
 * comparten las piezas de `athlete-fields.tsx`, que son las que fijan los
 * `name` que lee el servidor.
 */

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
import { AthletePhotoPlaceholder } from "@/components/athletes/athlete-photo-uploader";
import {
  CLEAR_VALUE,
  DayToggles,
  GenderSelect,
  MODALITY_OPTIONS,
  OptionButton,
  PerformanceLimiterSelect,
  parseFloatOrNull,
  round1,
  volumeBandError,
} from "@/components/athletes/athlete-fields";

export interface AthleteFormValues {
  first_name: string;
  last_name: string;
  email: string;
  birthdate: string;
  /** Niveles iniciales. */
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

interface AthleteFormProps {
  defaultValues?: Partial<AthleteFormValues>;
  formId: string;
  disabled?: boolean;
}

const DISCIPLINES_FOR_LEVELS: DisciplineCode[] = [
  "natacion",
  "ciclismo",
  "carrera",
];

const LEVEL_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);

export function AthleteForm({
  defaultValues,
  formId,
  disabled,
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
  const minHint = parsedTarget != null ? round1(parsedTarget * 0.5) : null;
  const maxHint = parsedTarget != null ? round1(parsedTarget * 1.3) : null;
  const bandError = volumeBandError(weeklyHoursTarget, minHours, maxHours);

  return (
    <div id={formId} className="flex flex-col gap-4">
      <AthletePhotoPlaceholder
        firstName={defaultValues?.first_name ?? ""}
        lastName={defaultValues?.last_name ?? ""}
      />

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
          <Label htmlFor={`${formId}-birthdate`}>Fecha de nacimiento</Label>
          <Input
            id={`${formId}-birthdate`}
            name="birthdate"
            type="date"
            defaultValue={defaultValues?.birthdate ?? ""}
            disabled={disabled}
          />
        </div>
      </div>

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
                <LevelSelect name={name} defaultValue={def} disabled={disabled} />
              </div>
            );
          })}
        </div>
      </div>

      {/* ---------------------- Modalidad ---------------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Modalidad del atleta
        </span>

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

        <label className="flex items-center gap-2 text-sm text-foreground">
          {/* Checkbox nativo: el repo no tiene componente Checkbox en
              components/ui (sólo Switch). El value lo escribimos a un hidden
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

      {/* ---------------------- Preferencias de entrenamiento ---------------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Preferencias de entrenamiento (atleta)
        </span>

        <div className="flex flex-col gap-1.5">
          <Label>Días disponibles</Label>
          <DayToggles
            days={days}
            onToggle={toggleDay}
            disabled={disabled}
            ariaLabel="Días disponibles"
          />
          {/* Inputs ocultos para que FormData coleccione los días seleccionados. */}
          {days.map((d) => (
            <input key={d} type="hidden" name="available_days" value={String(d)} />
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

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-intervals_icu_athlete_id`}>
              Id de intervals.icu
            </Label>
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

        <div className="flex flex-col gap-1.5">
          <Label>Nivel de forma actual</Label>
          <input type="hidden" name="current_fitness_level" value={fitnessLevel} />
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

        <div className="flex flex-col gap-1.5">
          <Label>Ciclo de recuperación</Label>
          <input type="hidden" name="recovery_cycle_weeks" value={recoveryCycle} />
          <div
            role="radiogroup"
            aria-label="Ciclo de recuperación"
            className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap"
          >
            <OptionButton
              selected={recoveryCycle === "3"}
              disabled={disabled}
              onClick={() => setRecoveryCycle((curr) => (curr === "3" ? "" : "3"))}
            >
              Cada 3 semanas (inexpertos o &gt;40 años)
            </OptionButton>
            <OptionButton
              selected={recoveryCycle === "4"}
              disabled={disabled}
              onClick={() => setRecoveryCycle((curr) => (curr === "4" ? "" : "4"))}
            >
              Cada 4 semanas (veteranos o &lt;40 años)
            </OptionButton>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {`Una de cada ${recoveryCycle || "3 o 4"} semanas será de descarga.`}
          </p>
        </div>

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
              placeholder={minHint != null ? `Sugerido: ${minHint}` : "p.ej. 4"}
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
              placeholder={maxHint != null ? `Sugerido: ${maxHint}` : "p.ej. 10"}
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

      {/* ------- Vector rico del atleta (copiloto de individualización) ------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Perfil para individualización
        </span>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-body_weight_kg`}>Peso corporal (kg)</Label>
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
              <DisciplineBadge code="natacion" size="sm" />
              <PerformanceLimiterSelect
                name="performance_limiter_swim"
                value={limiterSwim}
                onValueChange={setLimiterSwim}
                disabled={disabled}
                ariaLabel="Limitador natación"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <DisciplineBadge code="ciclismo" size="sm" />
              <PerformanceLimiterSelect
                name="performance_limiter_bike"
                value={limiterBike}
                onValueChange={setLimiterBike}
                disabled={disabled}
                ariaLabel="Limitador ciclismo"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <DisciplineBadge code="carrera" size="sm" />
              <PerformanceLimiterSelect
                name="performance_limiter_run"
                value={limiterRun}
                onValueChange={setLimiterRun}
                disabled={disabled}
                ariaLabel="Limitador carrera"
              />
            </div>
          </div>
        </div>

        {/* D-F — género y seguimiento de ciclo menstrual (V1: solo captura) */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-foreground">Género</span>
          <div className="max-w-xs">
            <GenderSelect
              name="gender"
              value={gender}
              onValueChange={setGender}
              disabled={disabled}
              ariaLabel="Género"
            />
          </div>
          {gender === "female" ? (
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={menstrualCycleTracking}
                onChange={(e) => setMenstrualCycleTracking(e.currentTarget.checked)}
                disabled={disabled}
                aria-label="Seguimiento de ciclo menstrual"
                className="h-4 w-4 rounded border-border accent-foreground"
              />
              <span>Hacer seguimiento del ciclo menstrual</span>
            </label>
          ) : null}
          <input
            type="hidden"
            name="menstrual_cycle_tracking"
            value={gender === "female" && menstrualCycleTracking ? "true" : "false"}
          />
        </div>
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
          {/* Sin children explícitos, <SelectValue> cae a pintar el `value`
              crudo ("__clear__") en el estado CERRADO en vez del placeholder. */}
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
