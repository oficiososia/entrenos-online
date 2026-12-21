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
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChipDeGimnasio, DisciplineBadge } from "@/components/domain/discipline-badge";
import { cn } from "@/lib/utils";
import { useAvisoSinGuardar } from "@/lib/use-aviso-sin-guardar";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import {
  YEARS_EXPERIENCE_MAX,
  yearsExperienceFieldName,
} from "@/lib/athletes/experience";
import { updateAthlete } from "@/app/(app)/athletes/actions";
import { AthleteLevelSelect } from "@/components/athletes/athlete-levels-editor";
import type { SugerenciaParaFicha } from "@/lib/athletes/sugerir-nivel";
import type { FieldOriginInfo } from "@/components/athletes/field-origin-badge";
import {
  DayToggles,
  FieldHeader,
  GenderSelect,
  MODALITY_OPTIONS,
  OptionButton,
  PerformanceLimiterSelect,
} from "@/components/athletes/athlete-fields";
import { EditorDeHoras, valoresDeHoras, type ValoresDeHoras } from "@/components/athletes/editor-de-horas";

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
  available_days: number[];
  weekly_hours_target: string;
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
  /** Nivel que sugiere su umbral contra la tabla de niveles (ya sin el caso «coincide»). */
  sugerenciaNivel?: SugerenciaParaFicha;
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
  fieldOrigins: AthleteFieldOrigins;
  defaultValues: AthleteFichaValues;
  disciplines: FichaDisciplineRow[];
  /** `false` = la columna de años por disciplina no existe en esta BD. */
  experienceAvailable: boolean;
  /** Adónde lleva «editar umbral» / «decidir propuesta» (pestaña Zonas). */
  zonesHref: string;
  /** Tarjetas que se guardan solas, ya montadas por la página. */
  lesiones: React.ReactNode;
  /** Sus consentimientos (legales), en su propia tarjeta: no son lesiones. */
  consentimientos?: React.ReactNode;
  material: React.ReactNode;
  notasPrivadas: React.ReactNode;
  conexiones: React.ReactNode;
  /** Problemas de técnica de natación (`TecnicaNatacionCard`), se guarda sola. */
  tecnicaNatacion?: React.ReactNode;
  /**
   * Herencia del GRUPO del atleta (lib/grupos/quien-manda.ts), ya montada por
   * la página. `ciclo.nota` se pinta junto al ciclo de recuperación y, si
   * `ciclo.mandaElGrupo`, sus opciones se bloquean (el valor de la ficha se
   * sigue enviando: guardar no lo borra). `disponibilidad` es la nota de días
   * y horas de referencia del grupo; `diasDelGrupo`, los días que MANDAN
   * cuando vienen del grupo: se pintan heredados y no se tocan (como el ciclo).
   */
  grupo?: {
    ciclo?: { nota: React.ReactNode; mandaElGrupo: boolean };
    disponibilidad?: React.ReactNode;
    diasDelGrupo?: number[];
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
  fieldOrigins,
  defaultValues: dv,
  disciplines,
  experienceAvailable,
  zonesHref,
  lesiones,
  consentimientos = null,
  material,
  notasPrivadas,
  conexiones,
  tecnicaNatacion,
  grupo,
}: AthleteFichaProps) {
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const markDirty = React.useCallback(() => setDirty(true), []);
  // Salir (cerrar, recargar, un enlace) con la ficha cambiada y sin guardar: se avisa.
  useAvisoSinGuardar(dirty && !isPending);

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
        <DatosCard dv={dv} />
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
          <FichaCard title="Lesiones" ayuda="ficha-lesiones">
            {/* Las lesiones y sus restricciones viven en UN sitio, la lista de
                arriba (athlete_injuries): llegan al motor y a los copilotos.
                El texto libre «Notas de restricciones» se retiró el 12-oct; lo
                que no sea una lesión va a las notas del entrenador. */}
            {lesiones}
          </FichaCard>

          <FichaCard title="Material y entorno" ayuda="ficha-material">
            {material}
          </FichaCard>

          {tecnicaNatacion ? (
            <FichaCard title="Técnica de natación" ayuda="ficha-tecnica">{tecnicaNatacion}</FichaCard>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <FichaCard title="Notas privadas del entrenador">
            {/* UNA sola caja de notas: `coach_notes`. Las «Notas antiguas»
                (`athletes.notes`) se fundieron aquí el 12-oct. */}
            {notasPrivadas}
          </FichaCard>

          <FichaCard title="Conexiones · intervals.icu" ayuda="ficha-conexiones">
            <Campo
              label="Id de intervals.icu"
              htmlFor={`${FORM_ID}-intervals_icu_athlete_id`}
            >
              <Input
                id={`${FORM_ID}-intervals_icu_athlete_id`}
                title="intervals.icu → Ajustes (tiene que haberte aceptado como entrenador)"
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

          {consentimientos ? <FichaCard title="Consentimientos">{consentimientos}</FichaCard> : null}
        </div>
      </div>

      {/* Pegada abajo: el botón de la ficha siempre a mano, sin volver arriba
          ni bajar del todo. El <form> está AQUÍ; los campos se le asocian por
          su atributo `form`. */}
      {/* Barra de abajo de verdad (pulido 21-dic-2026): de borde a borde, con
          el material translúcido de las capas flotantes y el margen de la
          zona segura; deja de tapar el final de las tarjetas a medias. */}
      <div className="material-barra sticky bottom-0 z-20 -mx-4 mt-4 border-t border-border/70 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
        <form
          id={FORM_ID}
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1"
        >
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
          <Button
            type="submit"
            disabled={isPending}
            data-ayuda="ficha-guardar"
            title="Niveles, lesiones, material y notas privadas se guardan en su tarjeta"
          >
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
  className,
  ayuda,
  children,
}: {
  title: string;
  className?: string;
  /** Su `data-ayuda`, si un paso a paso la señala (`lib/ayuda/`). */
  ayuda?: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm" className={cn("gap-2", className)} aria-label={title} data-ayuda={ayuda}>
      <CardHeader className="gap-0.5">
        <CardTitle className="text-sm font-semibold text-foreground">{title}</CardTitle>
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

/** La etiqueta pequeña con su historial (si lo tiene): la cabecera de `Campo`. */
function CabeceraDeCampo({ label, htmlFor, field }: { label: string; htmlFor?: string; field?: string }) {
  const { athleteId, fieldOrigins } = useFicha();
  return (
    <FieldHeader
      field={field ?? ""}
      label={label}
      showHistory={field != null}
      athleteId={athleteId}
      origin={field ? fieldOrigins[field] : null}
    >
      <Label htmlFor={htmlFor} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
    </FieldHeader>
  );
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
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <CabeceraDeCampo label={label} htmlFor={htmlFor} field={field} />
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

function DatosCard({ dv }: { dv: AthleteFichaValues }) {
  const { formId, disabled, markDirty, athleteId, fieldOrigins } = useFicha();
  const [modality, setModality] = React.useState(dv.modality || "triathlon");
  const [bodyWeightKg, setBodyWeightKg] = React.useState(dv.body_weight_kg);
  const [gender, setGender] = React.useState(dv.gender);
  const [menstrual, setMenstrual] = React.useState(dv.menstrual_cycle_tracking);
  const [includesGym, setIncludesGym] = React.useState(dv.includes_gym);

  return (
    <FichaCard title="Datos">
      {/* Sin avatar aquí: la foto y su «Subir/Cambiar foto» viven en la
          cabecera de la ficha, junto al nombre (un solo avatar por pantalla). */}
      <div className="grid grid-flow-row-dense grid-cols-2 items-end gap-x-3 gap-y-2 sm:grid-cols-3">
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
          label="Email"
          htmlFor={`${formId}-email`}
          className="col-span-2"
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
          <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm text-foreground">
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
        <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm text-foreground">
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
  const [horas, setHoras] = React.useState<ValoresDeHoras>(() => valoresDeHoras(dv));
  const [recoveryCycle, setRecoveryCycle] = React.useState(
    dv.recovery_cycle_weeks,
  );

  function toggleDay(d: number) {
    setDays((curr) =>
      curr.includes(d) ? curr.filter((x) => x !== d) : [...curr, d].sort(),
    );
    markDirty();
  }

  return (
    <FichaCard title="Disponibilidad y volumen" ayuda="ficha-disponibilidad">
      {grupo?.disponibilidad ?? null}
      <Campo label="Días disponibles" field="available_days">
        {/* Si los días vienen del grupo, se ven los SUYOS, marcados como
            heredados y sin tocar (igual que el ciclo): antes salían los siete
            encendidos, que eran solo el valor guardado de la ficha. */}
        {grupo?.diasDelGrupo ? (
          <DayToggles
            days={grupo.diasDelGrupo}
            onToggle={() => {}}
            disabled
            heredados
            ariaLabel="Días disponibles (del grupo)"
            size="sm"
          />
        ) : (
          <DayToggles
            days={days}
            onToggle={toggleDay}
            disabled={disabled}
            ariaLabel="Días disponibles"
            size="sm"
          />
        )}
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

      <EditorDeHoras
        idBase={formId}
        valores={horas}
        onCambio={(campo, valor) => {
          setHoras((h) => ({ ...h, [campo]: valor }));
          markDirty();
        }}
        form={formId}
        nombres
        disabled={disabled}
        cabecera={(campo, etiqueta, htmlFor) => (
          <CabeceraDeCampo label={etiqueta} htmlFor={htmlFor} field={campo} />
        )}
      />

      <Campo
        label="Ciclo de recuperación"
        field="recovery_cycle_weeks"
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
              ["3", "Cada 3 semanas", "Inexpertos o >40 años"],
              ["4", "Cada 4 semanas", "Veteranos o <40 años"],
            ] as const
          ).map(([value, label, nota]) => (
            <OptionButton
              key={value}
              title={nota}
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
            // Todas las filas igual de altas (56 px): la pista «entre N5 y
            // N6» va debajo del nivel y no puede estirar solo la suya.
            <TableRow key={d.disciplineId} className="h-14">
              <TableCell className="py-1.5">
                {isDisciplineCode(d.code) ? (
                  <DisciplineBadge code={d.code} size="sm" />
                ) : (
                  <ChipDeGimnasio size="sm" label={d.name} />
                )}
              </TableCell>

              <TableCell className="py-1.5">
                <AthleteLevelSelect
                  athleteId={athleteId}
                  disciplineId={d.disciplineId}
                  disciplineName={d.name}
                  initialN={d.levelN ?? undefined}
                  sugerencia={d.sugerenciaNivel ?? null}
                />
              </TableCell>

              <TableCell className="py-1.5">
                <ThresholdCell row={d} zonesHref={zonesHref} />
              </TableCell>

              <TableCell className="py-1.5 text-xs font-mono tabular-nums text-muted-foreground">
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
                      className="h-7 w-16 pointer-coarse:h-11"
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
        className="inline-flex items-center gap-1 rounded-sm text-sm text-foreground underline-offset-4 outline-none pointer-coarse:min-h-11 hover:underline foco"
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
          className="inline-flex items-center gap-1 rounded-sm bg-amber-500/10 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-amber-700 outline-none pointer-coarse:min-h-11 hover:bg-amber-500/20 foco dark:text-amber-300"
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
      enLinea
    >
      <div className="w-44 shrink-0">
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
