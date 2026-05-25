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
}

const DISCIPLINES_FOR_LEVELS: DisciplineCode[] = [
  "natacion",
  "ciclismo",
  "carrera",
];

const LEVEL_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);

const CLEAR_VALUE = "__clear__";

export function AthleteForm({
  mode,
  defaultValues,
  formId,
  disabled,
  athleteId,
  photoUrl,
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

      {/* ---------------------- Disponibilidad ---------------------- */}
      <div className="flex flex-col gap-3 rounded-md border border-border bg-card/50 p-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Disponibilidad
        </span>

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
              defaultValue={defaultValues?.weekly_hours_target ?? ""}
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
