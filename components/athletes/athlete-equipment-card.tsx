"use client";

import * as React from "react";
import { Loader2, Wrench } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  EQUIPMENT_FLAGS,
  GYM_EQUIPMENT_FLAGS,
  POOL_LENGTHS_M,
  type EquipmentProfile,
} from "@/lib/athletes/injuries";
import { saveAthleteEquipmentProfile } from "@/app/(app)/athletes/[id]/injuries-actions";

/**
 * Card «Material y entorno» de la ficha del atleta (F0 de
 * `docs/specs/ficha-deportiva-adaptador/spec.md` §2.3).
 *
 * De lo que aquí se declara, `pool_days` y `pool_length_m` son los únicos con
 * efecto MECÁNICO previsto (F1: el nado solo cae en días de piscina; el
 * generador de nado redondea al largo real). El resto es contexto para el
 * Adaptador y los copilotos.
 *
 * La experiencia por disciplina vivía también aquí, con un «Guardar» por
 * fila; ahora es el bloque «Experiencia» de la ficha (`athlete-form.tsx`) y se
 * guarda con su mismo «Guardar cambios».
 *
 * FAIL-SOFT: si la columna no está desplegada, el editor se sustituye por una
 * pista y la página del atleta sigue entera.
 */

interface AthleteEquipmentCardProps {
  athleteId: string;
  profile: EquipmentProfile;
  /** `false` = `athletes.equipment_profile` todavía no existe en esta BD. */
  equipmentAvailable: boolean;
}

const POOL_CLEAR = "__none__";

export function AthleteEquipmentCard({
  athleteId,
  profile,
  equipmentAvailable,
}: AthleteEquipmentCardProps) {
  return (
    <div className="flex flex-col gap-3">
      {equipmentAvailable ? (
        <EquipmentEditor athleteId={athleteId} profile={profile} />
      ) : (
        <NotDeployedHint what="El perfil de material" />
      )}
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">Material</span>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
          {EQUIPMENT_FLAGS.map(({ key, label, hint }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 pointer-coarse:min-h-11 text-sm text-foreground"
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

      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">Material de gimnasio</span>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Lo que el atleta tiene para la fuerza. Sin nada marcado, el motor asume
          gimnasio completo. Márcalo y el motor solo prescribe lo que puede hacer
          (sin barra no sale sentadilla trasera; con mancuernas, goblet).
        </p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
          {GYM_EQUIPMENT_FLAGS.map(({ key, label, hint }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 pointer-coarse:min-h-11 text-sm text-foreground"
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

      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label className="text-xs font-normal text-muted-foreground">
            Días con piscina
          </Label>
          <DayPicker
            days={poolDays}
            onToggle={(d) => toggleDay(poolDays, setPoolDays, d)}
            disabled={isPending}
            ariaLabel="Días con acceso a piscina"
          />
          <p className="text-[11px] leading-snug text-muted-foreground">
            Ninguno marcado = todos los días. Es el dato que decide dónde puede caer el
            nado.
          </p>
        </div>

        <div className="flex flex-col gap-1">
          <Label
            htmlFor="pool-length"
            className="text-xs font-normal text-muted-foreground"
          >
            Largo de piscina
          </Label>
          <Select
            value={poolLength === "" ? POOL_CLEAR : poolLength}
            onValueChange={(v: string | null) => {
              setDirty(true);
              setPoolLength(!v || v === POOL_CLEAR ? "" : v);
            }}
            disabled={isPending}
          >
            <SelectTrigger id="pool-length" size="sm" className="w-full max-w-48">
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
          <p className="text-[11px] leading-snug text-muted-foreground">
            El generador de nado redondea las distancias a este largo.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-1">
          <Label className="text-xs font-normal text-muted-foreground">
            Días de gimnasio
          </Label>
          <DayPicker
            days={gymDays}
            onToggle={(d) => toggleDay(gymDays, setGymDays, d)}
            disabled={isPending}
            ariaLabel="Días de gimnasio"
          />
        </div>
        <div className="flex items-center gap-2">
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
              "inline-flex h-7 w-7 items-center justify-center rounded-md border text-xs font-medium transition-colors outline-none pointer-coarse:size-11 focus-visible:ring-2 focus-visible:ring-ring",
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
