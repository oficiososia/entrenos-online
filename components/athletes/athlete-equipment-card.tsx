"use client";

import * as React from "react";
import { Loader2, Wrench } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DisciplineBadge, type DisciplineCode } from "@/components/domain/discipline-badge";
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  EQUIPMENT_FLAGS,
  GYM_EQUIPMENT_FLAGS,
  POOL_LENGTHS_M,
  type EquipmentProfile,
} from "@/lib/athletes/injuries";
import {
  saveAthleteEquipmentProfile,
  saveAthleteYearsExperience,
} from "@/app/(app)/athletes/[id]/injuries-actions";

/**
 * Card «Material, entorno y experiencia» de la ficha del atleta (F0 de
 * `docs/specs/ficha-deportiva-adaptador/spec.md` §2.3).
 *
 * Dos datos que hoy no existían en ningún sitio:
 *  · MATERIAL/ENTORNO — de los cuales `pool_days` y `pool_length_m` son los
 *    únicos con efecto MECÁNICO previsto (F1: el nado solo cae en días de
 *    piscina; el generador de nado redondea al largo real). El resto es
 *    contexto para el Adaptador y los copilotos.
 *  · EXPERIENCIA POR DISCIPLINA — `athletes.years_training` es global y no
 *    distingue al triatleta con 12 años de natación y 2 de carrera.
 *
 * FAIL-SOFT: si las columnas no están desplegadas, cada bloque se sustituye
 * por una pista y la página del atleta sigue entera.
 */

interface DisciplineExperience {
  disciplineId: number;
  code: string;
  name: string;
  /** `null` = no declarado; `undefined` = el atleta no tiene nivel en esa disciplina. */
  years: number | null;
  /** `false` si el atleta no tiene fila de nivel para esa disciplina. */
  hasLevel: boolean;
}

interface AthleteEquipmentCardProps {
  athleteId: string;
  profile: EquipmentProfile;
  /** `false` = `athletes.equipment_profile` todavía no existe en esta BD. */
  equipmentAvailable: boolean;
  disciplines: DisciplineExperience[];
  /** `false` = `athlete_discipline_levels.years_experience` no existe todavía. */
  experienceAvailable: boolean;
}

const POOL_CLEAR = "__none__";

function isDisciplineCode(c: string): c is DisciplineCode {
  return c === "natacion" || c === "ciclismo" || c === "carrera";
}

export function AthleteEquipmentCard({
  athleteId,
  profile,
  equipmentAvailable,
  disciplines,
  experienceAvailable,
}: AthleteEquipmentCardProps) {
  return (
    <div className="flex flex-col gap-5">
      {equipmentAvailable ? (
        <EquipmentEditor athleteId={athleteId} profile={profile} />
      ) : (
        <NotDeployedHint what="El perfil de material" />
      )}

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Experiencia por disciplina
          </span>
          <p className="text-xs text-muted-foreground">
            Años en cada deporte. Complementa los años de entrenamiento globales: no es
            lo mismo un triatleta con 12 años de natación y 2 de carrera que al revés.
          </p>
        </div>
        {experienceAvailable ? (
          <ExperienceEditor athleteId={athleteId} disciplines={disciplines} />
        ) : (
          <NotDeployedHint what="La experiencia por disciplina" />
        )}
      </div>
    </div>
  );
}

function NotDeployedHint({ what }: { what: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/30 py-6 text-center">
      <Wrench className="size-5 text-muted-foreground" aria-hidden />
      <p className="text-xs text-muted-foreground">
        {what} todavía no está disponible: falta aplicar la migración de la ficha
        deportiva en esta base de datos.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Material y entorno                                                          */
/* -------------------------------------------------------------------------- */

function EquipmentEditor({
  athleteId,
  profile,
}: {
  athleteId: string;
  profile: EquipmentProfile;
}) {
  const [flags, setFlags] = React.useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const { key } of [...EQUIPMENT_FLAGS, ...GYM_EQUIPMENT_FLAGS]) {
      if (typeof profile[key] === "boolean") initial[key] = profile[key] as boolean;
    }
    return initial;
  });
  const [poolDays, setPoolDays] = React.useState<number[]>(profile.pool_days ?? []);
  const [gymDays, setGymDays] = React.useState<number[]>(profile.gym_dias ?? []);
  const [poolLength, setPoolLength] = React.useState<string>(
    profile.pool_length_m != null ? String(profile.pool_length_m) : "",
  );
  const [isPending, startTransition] = React.useTransition();
  const [dirty, setDirty] = React.useState(false);

  function toggleFlag(key: string) {
    setDirty(true);
    setFlags((curr) => ({ ...curr, [key]: !curr[key] }));
  }

  function toggleDay(list: number[], set: (v: number[]) => void, d: number) {
    setDirty(true);
    set(list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort((a, b) => a - b));
  }

  function handleSave() {
    startTransition(async () => {
      const r = await saveAthleteEquipmentProfile(athleteId, {
        ...flags,
        pool_days: poolDays,
        gym_dias: gymDays,
        ...(poolLength
          ? { pool_length_m: Number(poolLength) as 25 | 33 | 50 }
          : {}),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setDirty(false);
      toast.success("Material guardado");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Material
        </span>
        <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          {EQUIPMENT_FLAGS.map(({ key, label, hint }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
              title={hint}
            >
              <input
                type="checkbox"
                checked={flags[key] ?? false}
                onChange={() => toggleFlag(key)}
                disabled={isPending}
                className="h-4 w-4 rounded border-border accent-foreground"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Material de gimnasio
        </span>
        <p className="text-[11px] text-muted-foreground">
          Lo que el atleta tiene para la fuerza. Sin nada marcado, el motor asume
          gimnasio completo. Márcalo y el motor solo prescribe lo que puede hacer
          (sin barra no sale sentadilla trasera; con mancuernas, goblet).
        </p>
        <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          {GYM_EQUIPMENT_FLAGS.map(({ key, label, hint }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
              title={hint}
            >
              <input
                type="checkbox"
                checked={flags[key] ?? false}
                onChange={() => toggleFlag(key)}
                disabled={isPending}
                className="h-4 w-4 rounded border-border accent-foreground"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label>Días con piscina</Label>
          <DayPicker
            days={poolDays}
            onToggle={(d) => toggleDay(poolDays, setPoolDays, d)}
            disabled={isPending}
            ariaLabel="Días con acceso a piscina"
          />
          <p className="text-[11px] text-muted-foreground">
            Ninguno marcado = todos los días. Es el dato que decide dónde puede caer el
            nado.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pool-length">Largo de piscina</Label>
          <Select
            value={poolLength === "" ? POOL_CLEAR : poolLength}
            onValueChange={(v: string | null) => {
              setDirty(true);
              setPoolLength(!v || v === POOL_CLEAR ? "" : v);
            }}
            disabled={isPending}
          >
            <SelectTrigger id="pool-length" className="w-full">
              <SelectValue placeholder="Sin especificar">
                {poolLength ? (
                  `${poolLength} m`
                ) : (
                  <span className="text-muted-foreground">Sin especificar</span>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={POOL_CLEAR}>
                <span className="text-muted-foreground">Sin especificar</span>
              </SelectItem>
              {POOL_LENGTHS_M.map((m) => (
                <SelectItem key={m} value={String(m)}>
                  {m} m
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            El generador de nado redondea las distancias a este largo.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Días de gimnasio</Label>
        <DayPicker
          days={gymDays}
          onToggle={(d) => toggleDay(gymDays, setGymDays, d)}
          disabled={isPending}
          ariaLabel="Días de gimnasio"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        {dirty ? (
          <span className="text-[11px] text-muted-foreground">Cambios sin guardar</span>
        ) : null}
        <Button type="button" size="sm" onClick={handleSave} disabled={isPending || !dirty}>
          {isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Guardando…
            </>
          ) : (
            "Guardar material"
          )}
        </Button>
      </div>
    </div>
  );
}

function DayPicker({
  days,
  onToggle,
  disabled,
  ariaLabel,
}: {
  days: number[];
  onToggle: (d: number) => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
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
  );
}

/* -------------------------------------------------------------------------- */
/* Experiencia por disciplina                                                  */
/* -------------------------------------------------------------------------- */

function ExperienceEditor({
  athleteId,
  disciplines,
}: {
  athleteId: string;
  disciplines: DisciplineExperience[];
}) {
  if (disciplines.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No hay disciplinas configuradas para este atleta.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {disciplines.map((d) => (
        <ExperienceRow key={d.disciplineId} athleteId={athleteId} discipline={d} />
      ))}
    </div>
  );
}

function ExperienceRow({
  athleteId,
  discipline,
}: {
  athleteId: string;
  discipline: DisciplineExperience;
}) {
  const [value, setValue] = React.useState(
    discipline.years != null ? String(discipline.years) : "",
  );
  const [isPending, startTransition] = React.useTransition();
  const saved = discipline.years != null ? String(discipline.years) : "";
  const dirty = value !== saved;

  function handleSave() {
    const trimmed = value.trim();
    const years = trimmed === "" ? null : Number(trimmed);
    if (years != null && (!Number.isInteger(years) || years < 0 || years > 80)) {
      toast.error("Escribe un número entero de años entre 0 y 80.");
      return;
    }
    startTransition(async () => {
      const r = await saveAthleteYearsExperience(athleteId, discipline.disciplineId, years);
      if (!r.ok) toast.error(r.error);
      else toast.success("Experiencia guardada");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-28 shrink-0">
        {isDisciplineCode(discipline.code) ? (
          <DisciplineBadge code={discipline.code} size="sm" />
        ) : (
          <span className="text-sm text-foreground">{discipline.name}</span>
        )}
      </div>
      <Input
        type="number"
        min={0}
        max={80}
        step={1}
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="—"
        aria-label={`Años de experiencia en ${discipline.name}`}
        disabled={isPending || !discipline.hasLevel}
        className="w-24"
      />
      <span className="text-xs text-muted-foreground">años</span>
      {!discipline.hasLevel ? (
        <span className="text-[11px] text-muted-foreground">
          Declara antes su nivel en «Niveles por disciplina».
        </span>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleSave}
          disabled={isPending || !dirty}
        >
          {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : "Guardar"}
        </Button>
      )}
    </div>
  );
}
