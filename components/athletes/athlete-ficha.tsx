"use client";

/**
 * La ficha del atleta (pestaña Resumen), compacta: cabe casi entera en una
 * pantalla de portátil y no esconde nada — todo a la vista, ordenado en una
 * rejilla de dos columnas de tarjetas densas y una tabla «Por disciplina».
 *
 * Un formulario, varias tarjetas. Los campos de la ficha (los que guarda
 * `updateAthlete`) están repartidos entre «Datos», «Disponibilidad», la tabla,
 * «Lesiones» (notas de restricciones) y «Conexiones» (id de intervals.icu); el
 * `<form>` vive en la barra pegada de abajo y cada input se le asocia con el
 * atributo HTML `form`. Así las tarjetas que se guardan SOLAS (lesiones,
 * material, notas privadas, niveles) pueden ir intercaladas sin anidar
 * formularios ni colarse en el envío de la ficha.
 *
 * OJO con el contrato: `updateAthlete` escribe `null` en todo campo que NO
 * llegue en el FormData. Si un input pierde su `form={formId}`, guardar la
 * ficha BORRA ese dato. El test `athlete-ficha.test.tsx` fija la lista entera.
 */

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { cn } from "@/lib/utils";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import {
  YEARS_EXPERIENCE_MAX,
  yearsExperienceFieldName,
} from "@/lib/athletes/experience";
import { updateAthlete } from "@/app/(app)/athletes/actions";
import { AthletePhotoUploader } from "@/components/athletes/athlete-photo-uploader";
import { AthleteLevelSelect } from "@/components/athletes/athlete-levels-editor";
import type { FieldOriginInfo } from "@/components/athletes/field-origin-badge";
import {
  DayToggles,
  FieldHeader,
  GenderSelect,
  MODALITY_OPTIONS,
  OptionButton,
  PerformanceLimiterSelect,
  parseFloatOrNull,
  round1,
  volumeBandError,
} from "@/components/athletes/athlete-fields";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/** Mapa `field_name -> origen del último cambio` (BD.4). */
export type AthleteFieldOrigins = Record<string, FieldOriginInfo>;

/** Valores de la ficha tal y como llegan del servidor (todo en texto). */
export interface AthleteFichaValues {
  first_name: string;
  last_name: string;
  email: string;
  birthdate: string;
  /** Notas antiguas: solo lectura, no se envían. */
  notes: string;
  available_days: number[];
  weekly_hours_target: string;
  constraints_notes: string;
  current_fitness_level: string; // "" | "weak" | "strong"
  recovery_cycle_weeks: string; // "" | "3" | "4"
  min_weekly_hours: string;
  max_weekly_hours: string;
  modality: string;
  includes_gym: boolean;
  body_weight_kg: string;
  performance_limiter_swim: string;
  performance_limiter_bike: string;
  performance_limiter_run: string;
  gender: string;
  menstrual_cycle_tracking: boolean;
  intervals_icu_athlete_id: string;
}

type LimiterField =
  | "performance_limiter_swim"
  | "performance_limiter_bike"
  | "performance_limiter_run";

/** Una fila de la tabla «Por disciplina», ya resuelta en el servidor. */
export interface FichaDisciplineRow {
  disciplineId: number;
  code: string;
  name: string;
  /** Nivel actual (1..10) o `null`. Se edita en la propia celda. */
  levelN: number | null;
  /**
   * Umbral actual: qué es («CSS», «FTP», «Ritmo umbral») y su valor ya
   * formateado. `null` en disciplinas sin umbral (gimnasio).
   */
  threshold: { kind: string; label: string | null } | null;
  /** Ritmos/potencias de referencia del NIVEL (Z4 · Z6), solo lectura. */
  levelRef: { z4: string; z6: string } | null;
  /** Años de experiencia; `null` = la disciplina no los lleva (gimnasio). */
  experience: { years: number | null; hasLevel: boolean } | null;
  /** Campo de limitador de la disciplina; `null` = no tiene (gimnasio). */
  limiterField: LimiterField | null;
  /** Propuesta de umbral pendiente del atleta, si la hay. */
  proposal: { proposedLabel: string; currentLabel: string | null } | null;
}

interface AthleteFichaProps {
  athleteId: string;
  photoUrl: string | null;
  fieldOrigins: AthleteFieldOrigins;
  defaultValues: AthleteFichaValues;
  disciplines: FichaDisciplineRow[];
  /** `false` = la columna de años por disciplina no existe en esta BD. */
  experienceAvailable: boolean;
  /** Adónde lleva «editar umbral» / «decidir propuesta» (pestaña Zonas). */
  zonesHref: string;
  /** Tarjetas que se guardan solas, ya montadas por la página. */
  lesiones: React.ReactNode;
  material: React.ReactNode;
  notasPrivadas: React.ReactNode;
  conexiones: React.ReactNode;
  /**
   * Herencia del GRUPO del atleta (lib/grupos/quien-manda.ts), ya montada por
   * la página. `ciclo.nota` se pinta junto al ciclo de recuperación y, si
   * `ciclo.mandaElGrupo`, sus opciones se bloquean (el valor de la ficha se
   * sigue enviando: guardar no lo borra). `disponibilidad` es la nota de días
   * y horas de referencia del grupo.
   */
  grupo?: {
    ciclo?: { nota: React.ReactNode; mandaElGrupo: boolean };
    disponibilidad?: React.ReactNode;
  };
}

/* -------------------------------------------------------------------------- */
/* Contexto del formulario                                                     */
/* -------------------------------------------------------------------------- */

interface FichaFormContextValue {
  formId: string;
  disabled: boolean;
  markDirty: () => void;
  athleteId: string;
  fieldOrigins: AthleteFieldOrigins;
}

const FichaFormContext = React.createContext<FichaFormContextValue | null>(
  null,
);

function useFicha(): FichaFormContextValue {
  const ctx = React.useContext(FichaFormContext);
  if (!ctx) throw new Error("useFicha fuera de <AthleteFicha>");
  return ctx;
}

const FORM_ID = "ficha-atleta";

/* -------------------------------------------------------------------------- */
/* Componente principal                                                        */
/* -------------------------------------------------------------------------- */

export function AthleteFicha({
  athleteId,
  photoUrl,
  fieldOrigins,
  defaultValues: dv,
  disciplines,
  experienceAvailable,
  zonesHref,
  lesiones,
  material,
  notasPrivadas,
  conexiones,
  grupo,
}: AthleteFichaProps) {
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const markDirty = React.useCallback(() => setDirty(true), []);

  // Los inputs no son hijos del <form> (están en las tarjetas), así que su
  // `onChange` no burbujea hasta él: se escucha en el documento y se filtra
  // por el formulario al que pertenece cada control.
  React.useEffect(() => {
    function onEdit(event: Event) {
      const target = event.target as HTMLInputElement | null;
      if (target?.form?.id === FORM_ID) setDirty(true);
    }
    document.addEventListener("input", onEdit);
    document.addEventListener("change", onEdit);
    return () => {
      document.removeEventListener("input", onEdit);
      document.removeEventListener("change", onEdit);
    };
  }, []);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateAthlete(athleteId, formData);
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Ficha guardada");
      setDirty(false);
    });
  }

  const ctx = React.useMemo<FichaFormContextValue>(
    () => ({
      formId: FORM_ID,
      disabled: isPending,
      markDirty,
      athleteId,
      fieldOrigins,
    }),
    [isPending, markDirty, athleteId, fieldOrigins],
  );

  return (
    <FichaFormContext.Provider value={ctx}>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <DatosCard dv={dv} photoUrl={photoUrl} />
        <DisponibilidadCard dv={dv} grupo={grupo} />

        <PorDisciplinaCard
          dv={dv}
          disciplines={disciplines}
          experienceAvailable={experienceAvailable}
          zonesHref={zonesHref}
        />
      </div>

      {/* Abajo, dos COLUMNAS (no filas): cada tarjeta mide lo suyo y no deja
          un hueco a su lado esperando a la vecina más alta. A la izquierda lo
          del cuerpo y el entorno; a la derecha lo del entrenador y el reloj. */}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <FichaCard
            title="Lesiones y restricciones"
            description="Lo que marques como restricción llega al plan: disciplina excluida, tope de zona y sin gimnasio ya se aplican al generar; duración, bloque y terreno todavía solo avisan. El atleta ve sus lesiones en su app."
          >
            {lesiones}
            <Campo
              label="Notas de restricciones (atleta)"
              htmlFor={`${FORM_ID}-constraints_notes`}
            >
              <Textarea
                id={`${FORM_ID}-constraints_notes`}
                name="constraints_notes"
                form={FORM_ID}
                rows={2}
                className="min-h-14"
                placeholder="Lesiones, restricciones, comentarios para tener en cuenta…"
                defaultValue={dv.constraints_notes}
                disabled={isPending}
              />
            </Campo>
          </FichaCard>

          <FichaCard
            title="Material y entorno"
            description="Los días de piscina y su largo tienen efecto directo sobre el plan; el resto da contexto a los copilotos."
          >
            {material}
          </FichaCard>
        </div>

        <div className="flex flex-col gap-3">
          <FichaCard
            title="Notas privadas del entrenador"
            description="El atleta nunca las ve."
          >
            {notasPrivadas}
            {dv.notes ? (
              <Campo
                label="Notas antiguas (solo lectura)"
                htmlFor={`${FORM_ID}-notes`}
              >
                <Textarea
                  id={`${FORM_ID}-notes`}
                  rows={2}
                  className="min-h-14"
                  defaultValue={dv.notes}
                  disabled
                />
              </Campo>
            ) : null}
          </FichaCard>

          <FichaCard
            title="Conexiones · intervals.icu"
            description="El puente hasta su reloj: lo que publicas llega a su calendario de intervals.icu, y por el mismo puente vuelve lo que entrena."
          >
            <Campo
              label="Id de intervals.icu"
              htmlFor={`${FORM_ID}-intervals_icu_athlete_id`}
              hint="Lo ve en intervals.icu → Ajustes. Necesita haberte aceptado como entrenador allí."
            >
              <Input
                id={`${FORM_ID}-intervals_icu_athlete_id`}
                name="intervals_icu_athlete_id"
                form={FORM_ID}
                inputMode="numeric"
                placeholder="p.ej. i664334"
                defaultValue={dv.intervals_icu_athlete_id}
                disabled={isPending}
                className="max-w-48"
              />
            </Campo>
            {conexiones}
          </FichaCard>
        </div>
      </div>

      {/* Pegada abajo: el botón de la ficha siempre a mano, sin volver arriba
          ni bajar del todo. El <form> está AQUÍ; los campos se le asocian por
          su atributo `form`. */}
      <div className="sticky bottom-0 z-20 mt-3 border-t bg-background/95 py-2 backdrop-blur">
        <form
          id={FORM_ID}
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1"
        >
          <p className="mr-auto text-[11px] text-muted-foreground">
            Niveles, lesiones, material y notas privadas se guardan aparte, en
            su tarjeta.
          </p>
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          {dirty && !isPending ? (
            <span className="text-xs text-muted-foreground">
              Hay cambios sin guardar
            </span>
          ) : null}
          <Button type="submit" disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Guardando…
              </>
            ) : (
              "Guardar cambios"
            )}
          </Button>
        </form>
      </div>
    </FichaFormContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Tarjeta y campo densos                                                      */
/* -------------------------------------------------------------------------- */

function FichaCard({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm" className={cn("gap-2", className)} aria-label={title}>
      <CardHeader className="gap-0.5">
        <CardTitle className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          {title}
        </CardTitle>
        {description ? (
          <CardDescription className="text-xs leading-snug">
            {description}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

interface CampoProps {
  label: string;
  htmlFor?: string;
  /** Campo con historial (`athlete_field_history`): pinta su icono y origen. */
  field?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}

/** Etiqueta pequeña (con su historial, si lo tiene) + control + pista. */
function Campo({
  label,
  htmlFor,
  field,
  hint,
  className,
  children,
}: CampoProps) {
  const { athleteId, fieldOrigins } = useFicha();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <FieldHeader
        field={field ?? ""}
        label={label}
        showHistory={field != null}
        athleteId={athleteId}
        origin={field ? fieldOrigins[field] : null}
      >
        <Label
          htmlFor={htmlFor}
          className="text-xs font-normal text-muted-foreground"
        >
          {label}
        </Label>
      </FieldHeader>
      {children}
      {hint ? (
        <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Datos                                                                       */
/* -------------------------------------------------------------------------- */

function DatosCard({
  dv,
  photoUrl,
}: {
  dv: AthleteFichaValues;
  photoUrl: string | null;
}) {
  const { formId, disabled, markDirty, athleteId, fieldOrigins } = useFicha();
  const [modality, setModality] = React.useState(dv.modality || "triathlon");
  const [bodyWeightKg, setBodyWeightKg] = React.useState(dv.body_weight_kg);
  const [gender, setGender] = React.useState(dv.gender);
  const [menstrual, setMenstrual] = React.useState(dv.menstrual_cycle_tracking);
  const [includesGym, setIncludesGym] = React.useState(dv.includes_gym);

  return (
    <FichaCard title="Datos">
      <AthletePhotoUploader
        athleteId={athleteId}
        firstName={dv.first_name}
        lastName={dv.last_name}
        initialPhotoUrl={photoUrl}
      />

      <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2 sm:grid-cols-3">
        <Campo label="Nombre" htmlFor={`${formId}-first_name`}>
          <Input
            id={`${formId}-first_name`}
            name="first_name"
            form={formId}
            type="text"
            required
            autoComplete="given-name"
            defaultValue={dv.first_name}
            disabled={disabled}
          />
        </Campo>
        <Campo label="Apellidos" htmlFor={`${formId}-last_name`}>
          <Input
            id={`${formId}-last_name`}
            name="last_name"
            form={formId}
            type="text"
            required
            autoComplete="family-name"
            defaultValue={dv.last_name}
            disabled={disabled}
          />
        </Campo>
        <Campo
          label="Email"
          htmlFor={`${formId}-email`}
          className="col-span-2 sm:col-span-1"
        >
          <Input
            id={`${formId}-email`}
            name="email"
            form={formId}
            type="email"
            autoComplete="email"
            placeholder="opcional"
            defaultValue={dv.email}
            disabled={disabled}
          />
        </Campo>
        <Campo
          label="Nacimiento"
          htmlFor={`${formId}-birthdate`}
          field="birthdate"
        >
          <Input
            id={`${formId}-birthdate`}
            name="birthdate"
            form={formId}
            type="date"
            defaultValue={dv.birthdate}
            disabled={disabled}
          />
        </Campo>
        <Campo
          label="Peso (kg)"
          htmlFor={`${formId}-body_weight_kg`}
          field="body_weight_kg"
        >
          <Input
            id={`${formId}-body_weight_kg`}
            name="body_weight_kg"
            form={formId}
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
        </Campo>
        <Campo label="Género" field="gender">
          <GenderSelect
            name="gender"
            form={formId}
            value={gender}
            onValueChange={(v) => {
              setGender(v);
              markDirty();
            }}
            disabled={disabled}
            ariaLabel="Género"
          />
        </Campo>
      </div>

      {gender === "female" ? (
        <FieldHeader
          field="menstrual_cycle_tracking"
          label="Seguimiento de ciclo menstrual"
          showHistory
          athleteId={athleteId}
          origin={fieldOrigins.menstrual_cycle_tracking}
        >
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={menstrual}
              onChange={(e) => {
                setMenstrual(e.currentTarget.checked);
                markDirty();
              }}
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
        form={formId}
        value={gender === "female" && menstrual ? "true" : "false"}
      />

      <Campo label="Modalidad" field="modality">
        <input type="hidden" name="modality" form={formId} value={modality} />
        <div
          role="radiogroup"
          aria-label="Modalidad del atleta"
          className="flex flex-wrap gap-1.5"
        >
          {MODALITY_OPTIONS.map((opt) => (
            <OptionButton
              key={opt.value}
              selected={modality === opt.value}
              disabled={disabled}
              onClick={() => {
                setModality(opt.value);
                markDirty();
              }}
              className="py-1"
            >
              {opt.label}
            </OptionButton>
          ))}
        </div>
      </Campo>

      <FieldHeader
        field="includes_gym"
        label="Entrenamiento de fuerza"
        showHistory
        athleteId={athleteId}
        origin={fieldOrigins.includes_gym}
      >
        <label className="flex items-center gap-2 text-sm text-foreground">
          {/* Checkbox nativo: el repo no tiene componente Checkbox en
              components/ui (sólo Switch). El valor viaja en el hidden de
              abajo para que el FormData lleve siempre "true"/"false". */}
          <input
            type="checkbox"
            checked={includesGym}
            onChange={(e) => {
              setIncludesGym(e.currentTarget.checked);
              markDirty();
            }}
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
        form={formId}
        value={includesGym ? "true" : "false"}
      />
    </FichaCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Disponibilidad                                                              */
/* -------------------------------------------------------------------------- */

function DisponibilidadCard({
  dv,
  grupo,
}: {
  dv: AthleteFichaValues;
  grupo?: AthleteFichaProps["grupo"];
}) {
  const { formId, disabled, markDirty } = useFicha();
  const [days, setDays] = React.useState<number[]>(
    dv.available_days.length > 0 ? dv.available_days : [1, 2, 3, 4, 5, 6, 7],
  );
  const [target, setTarget] = React.useState(dv.weekly_hours_target);
  const [minHours, setMinHours] = React.useState(dv.min_weekly_hours);
  const [maxHours, setMaxHours] = React.useState(dv.max_weekly_hours);
  const [fitnessLevel, setFitnessLevel] = React.useState(
    dv.current_fitness_level,
  );
  const [recoveryCycle, setRecoveryCycle] = React.useState(
    dv.recovery_cycle_weeks,
  );

  const parsedTarget = parseFloatOrNull(target);
  const minHint = parsedTarget != null ? round1(parsedTarget * 0.5) : null;
  const maxHint = parsedTarget != null ? round1(parsedTarget * 1.3) : null;
  const bandError = volumeBandError(target, minHours, maxHours);

  function toggleDay(d: number) {
    setDays((curr) =>
      curr.includes(d) ? curr.filter((x) => x !== d) : [...curr, d].sort(),
    );
    markDirty();
  }

  return (
    <FichaCard title="Disponibilidad y volumen">
      {grupo?.disponibilidad ?? null}
      <Campo label="Días disponibles" field="available_days">
        <DayToggles
          days={days}
          onToggle={toggleDay}
          disabled={disabled}
          ariaLabel="Días disponibles"
          size="sm"
        />
        {/* Inputs ocultos para que FormData coleccione los días seleccionados. */}
        {days.map((d) => (
          <input
            key={d}
            type="hidden"
            name="available_days"
            form={formId}
            value={String(d)}
          />
        ))}
      </Campo>

      <div className="grid grid-cols-3 items-end gap-x-3 gap-y-2">
        <Campo
          label="Horas/semana"
          htmlFor={`${formId}-weekly_hours_target`}
          field="weekly_hours_target"
        >
          <Input
            id={`${formId}-weekly_hours_target`}
            name="weekly_hours_target"
            form={formId}
            type="number"
            inputMode="decimal"
            min={0}
            max={40}
            step={0.5}
            placeholder="p.ej. 8"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={disabled}
          />
        </Campo>
        <Campo
          label="Semana más fácil"
          htmlFor={`${formId}-min_weekly_hours`}
          field="min_weekly_hours"
        >
          <Input
            id={`${formId}-min_weekly_hours`}
            name="min_weekly_hours"
            form={formId}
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
        </Campo>
        <Campo
          label="Semana más difícil"
          htmlFor={`${formId}-max_weekly_hours`}
          field="max_weekly_hours"
        >
          <Input
            id={`${formId}-max_weekly_hours`}
            name="max_weekly_hours"
            form={formId}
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
        </Campo>
      </div>
      <p className="-mt-1.5 text-[11px] text-muted-foreground">
        Referencia: la más fácil ~40-50% y la más difícil ~120-150% del promedio
        semanal (horas/semana).
      </p>
      {bandError ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
        >
          {bandError}
        </p>
      ) : null}

      <Campo
        label="Nivel de forma actual"
        field="current_fitness_level"
        hint="Afecta cuánta base extra se añade entre carreras objetivo."
      >
        <input
          type="hidden"
          name="current_fitness_level"
          form={formId}
          value={fitnessLevel}
        />
        <div
          role="radiogroup"
          aria-label="Nivel de forma actual"
          className="flex flex-wrap gap-1.5"
        >
          {(
            [
              ["weak", "Principiante o sin historial reciente"],
              ["strong", "Veterano con base sólida"],
            ] as const
          ).map(([value, label]) => (
            <OptionButton
              key={value}
              selected={fitnessLevel === value}
              disabled={disabled}
              onClick={() => {
                setFitnessLevel((curr) => (curr === value ? "" : value));
                markDirty();
              }}
              className="py-1"
            >
              {label}
            </OptionButton>
          ))}
        </div>
      </Campo>

      <Campo
        label="Ciclo de recuperación"
        field="recovery_cycle_weeks"
        hint={`Una de cada ${recoveryCycle || "3 o 4"} semanas será de descarga.`}
      >
        <input
          type="hidden"
          name="recovery_cycle_weeks"
          form={formId}
          value={recoveryCycle}
        />
        {grupo?.ciclo?.nota ?? null}
        <div
          role="radiogroup"
          aria-label="Ciclo de recuperación"
          className="flex flex-wrap gap-1.5"
        >
          {(
            [
              ["3", "Cada 3 semanas (inexpertos o >40 años)"],
              ["4", "Cada 4 semanas (veteranos o <40 años)"],
            ] as const
          ).map(([value, label]) => (
            <OptionButton
              key={value}
              selected={recoveryCycle === value}
              disabled={disabled || grupo?.ciclo?.mandaElGrupo === true}
              onClick={() => {
                setRecoveryCycle((curr) => (curr === value ? "" : value));
                markDirty();
              }}
              className="py-1"
            >
              {label}
            </OptionButton>
          ))}
        </div>
      </Campo>
    </FichaCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Por disciplina                                                              */
/* -------------------------------------------------------------------------- */

function PorDisciplinaCard({
  dv,
  disciplines,
  experienceAvailable,
  zonesHref,
}: {
  dv: AthleteFichaValues;
  disciplines: FichaDisciplineRow[];
  experienceAvailable: boolean;
  zonesHref: string;
}) {
  const { formId, disabled, markDirty, athleteId, fieldOrigins } = useFicha();
  const [limiters, setLimiters] = React.useState<Record<LimiterField, string>>({
    performance_limiter_swim: dv.performance_limiter_swim,
    performance_limiter_bike: dv.performance_limiter_bike,
    performance_limiter_run: dv.performance_limiter_run,
  });

  return (
    <FichaCard
      title="Por disciplina"
      className="lg:col-span-2"
      description="El nivel se guarda al elegirlo. El umbral se edita en Zonas (de ahí salen las zonas Z1-Z8 y el TSS). El limitador es el valor por defecto de cada bloque del plan."
    >
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 text-xs">Disciplina</TableHead>
            <TableHead className="h-8 text-xs">Nivel</TableHead>
            <TableHead className="h-8 text-xs">Umbral</TableHead>
            <TableHead className="h-8 text-xs">
              Ref. del nivel (Z4 · Z6)
            </TableHead>
            <TableHead className="h-8 text-xs">Años</TableHead>
            <TableHead className="h-8 text-xs">Limitador</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {disciplines.map((d) => (
            <TableRow key={d.disciplineId}>
              <TableCell className="py-1.5">
                {isDisciplineCode(d.code) ? (
                  <DisciplineBadge code={d.code} size="sm" />
                ) : (
                  <span className="text-sm">{d.name}</span>
                )}
              </TableCell>

              <TableCell className="py-1.5">
                <AthleteLevelSelect
                  athleteId={athleteId}
                  disciplineId={d.disciplineId}
                  disciplineName={d.name}
                  initialN={d.levelN ?? undefined}
                />
              </TableCell>

              <TableCell className="py-1.5">
                <ThresholdCell row={d} zonesHref={zonesHref} />
              </TableCell>

              <TableCell className="py-1.5 font-mono text-xs tabular-nums text-muted-foreground">
                {d.levelRef ? `${d.levelRef.z4} · ${d.levelRef.z6}` : "—"}
              </TableCell>

              <TableCell className="py-1.5">
                {d.experience == null ? (
                  <Dash />
                ) : !experienceAvailable ? (
                  <span
                    className="text-[11px] text-muted-foreground"
                    title="Falta aplicar su migración en esta base de datos."
                  >
                    No disponible
                  </span>
                ) : d.experience.hasLevel ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      name={yearsExperienceFieldName(d.disciplineId)}
                      form={formId}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={YEARS_EXPERIENCE_MAX}
                      step={1}
                      placeholder="—"
                      defaultValue={
                        d.experience.years != null
                          ? String(d.experience.years)
                          : ""
                      }
                      aria-label={`Años de experiencia en ${d.name}`}
                      disabled={disabled}
                      className="h-7 w-16"
                    />
                    <span className="text-xs text-muted-foreground">años</span>
                  </div>
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    Declara antes su nivel
                  </span>
                )}
              </TableCell>

              <TableCell className="py-1.5">
                {d.limiterField == null ? (
                  <Dash />
                ) : (
                  <LimiterCell
                    field={d.limiterField}
                    name={d.name}
                    value={limiters[d.limiterField]}
                    onChange={(v) => {
                      const field = d.limiterField as LimiterField;
                      setLimiters((curr) => ({ ...curr, [field]: v }));
                      markDirty();
                    }}
                    formId={formId}
                    disabled={disabled}
                    athleteId={athleteId}
                    origin={fieldOrigins[d.limiterField]}
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </FichaCard>
  );
}

function Dash() {
  return <span className="font-mono text-xs text-muted-foreground">—</span>;
}

function ThresholdCell({
  row,
  zonesHref,
}: {
  row: FichaDisciplineRow;
  zonesHref: string;
}) {
  if (row.threshold == null) return <Dash />;
  const { kind, label } = row.threshold;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Link
        href={zonesHref}
        className="inline-flex items-center gap-1 rounded-sm text-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={
          label
            ? `${kind} de ${row.name}: ${label}. Editar en Zonas`
            : `Fijar ${kind} de ${row.name} en Zonas`
        }
      >
        <span className="text-[11px] text-muted-foreground">{kind}</span>
        {label ? (
          <span className="font-mono tabular-nums">{label}</span>
        ) : (
          <span className="text-xs text-muted-foreground">sin fijar</span>
        )}
        <ArrowUpRight className="size-3 text-muted-foreground" aria-hidden />
      </Link>
      {row.proposal ? (
        <Link
          href={zonesHref}
          data-testid="ficha-threshold-proposal"
          className="inline-flex items-center gap-1 rounded-sm bg-amber-500/10 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-amber-700 outline-none hover:bg-amber-500/20 focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-300"
          title={
            row.proposal.currentLabel
              ? `El atleta propone ${row.proposal.proposedLabel} (tuyo ahora: ${row.proposal.currentLabel}). Se adopta o descarta en Zonas.`
              : `El atleta propone ${row.proposal.proposedLabel}. Se adopta o descarta en Zonas.`
          }
        >
          Propuesta:{" "}
          <span className="font-mono">{row.proposal.proposedLabel}</span> ·
          decidir
        </Link>
      ) : null}
    </div>
  );
}

function LimiterCell({
  field,
  name,
  value,
  onChange,
  formId,
  disabled,
  athleteId,
  origin,
}: {
  field: LimiterField;
  name: string;
  value: string;
  onChange: (v: string) => void;
  formId: string;
  disabled: boolean;
  athleteId: string;
  origin: FieldOriginInfo | undefined;
}) {
  const label = `Limitador ${name.toLowerCase()}`;
  return (
    <FieldHeader
      field={field}
      label={label}
      showHistory
      athleteId={athleteId}
      origin={origin}
    >
      <div className="w-52">
        <PerformanceLimiterSelect
          name={field}
          form={formId}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          ariaLabel={label}
          size="sm"
        />
      </div>
    </FieldHeader>
  );
}
