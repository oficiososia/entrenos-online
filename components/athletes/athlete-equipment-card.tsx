"use client";

import * as React from "react";
import { Loader2, Wrench } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  EQUIPMENT_FLAGS,
  GYM_EQUIPMENT_FLAGS,
  type EquipmentProfile,
} from "@/lib/athletes/injuries";
import { materialQueRige, type ApartadoDeMaterial } from "@/lib/grupos/material-del-grupo";
import { saveAthleteEquipmentProfile, type EquipmentInput } from "@/app/(app)/athletes/[id]/injuries-actions";

/**
 * Card «Material y entorno» de la ficha del atleta (F0 de
 * `docs/specs/ficha-deportiva-adaptador/spec.md` §2.3).
 *
 * De lo que aquí se declara, `pool_days` es el único con efecto MECÁNICO
 * previsto (F1: el nado solo cae en días de piscina). El resto es contexto para
 * el Adaptador y los copilotos. El LARGO de la piscina (25 o 50 m) no se
 * edita aquí: es la columna `athletes.pool_length_m`, que escribe la tarjeta de
 * Técnica de natación (`tecnica-natacion-card.tsx`).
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
  /**
   * El material de su grupo (`athlete_groups.equipment_profile`). Cada
   * apartado que el atleta no puso lo marca el grupo (`materialQueRige`,
   * lib/grupos/material-del-grupo.ts) y aquí se ve «Del grupo».
   */
  delGrupo?: { nombre: string; material: EquipmentProfile } | null;
  /** Nombre del grupo cuyo material NO se pudo leer: se dice, no se pinta como «el grupo no tiene nada». */
  errorDelGrupo?: string | null;
}

export function AthleteEquipmentCard({
  athleteId,
  profile,
  equipmentAvailable,
  delGrupo = null,
  errorDelGrupo = null,
}: AthleteEquipmentCardProps) {
  return (
    <div className="flex flex-col gap-3">
      {errorDelGrupo ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer el material del grupo {errorDelGrupo}.
        </p>
      ) : null}
      {equipmentAvailable ? (
        <EquipmentEditor
          profile={profile}
          delGrupo={delGrupo}
          alGuardar={(entrada) => saveAthleteEquipmentProfile(athleteId, entrada)}
        />
      ) : (
        <NotDeployedHint what="El perfil de material" />
      )}
    </div>
  );
}

function NotDeployedHint({ what }: { what: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5 py-6 text-center">
      <Wrench className="size-5 text-muted-foreground" aria-hidden />
      <p className="text-xs text-muted-foreground">
        {what}: falta la migración de la ficha deportiva.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Material y entorno                                                          */
/* -------------------------------------------------------------------------- */

/** De qué apartado es cada casilla (para heredar y soltar por apartado). */
const APARTADO_DE: Record<string, ApartadoDeMaterial> = Object.fromEntries([
  ...EQUIPMENT_FLAGS.map((f) => [f.key, "material"] as const),
  ...GYM_EQUIPMENT_FLAGS.map((f) => [f.key, "gimnasio"] as const),
]);

/**
 * EL editor de «Material y entorno»: el del atleta (su ficha) y el del grupo
 * (su pestaña Grupo, `components/grupos/grupo-ficha.tsx`); solo cambia dónde
 * guarda (`alGuardar`).
 *
 * Con `delGrupo` (atleta de un grupo), cada apartado que el atleta no puso
 * enseña lo del grupo con «Del grupo …». Tocar algo en ese apartado lo hace
 * suyo partiendo de lo que se ve; sin tocarlo, se guarda vacío y sigue
 * heredando (nunca se copia lo del grupo sin querer).
 */
export function EquipmentEditor({
  profile,
  alGuardar,
  delGrupo = null,
}: {
  profile: EquipmentProfile;
  alGuardar: (entrada: EquipmentInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  delGrupo?: { nombre: string; material: EquipmentProfile } | null;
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
  const [isPending, startTransition] = React.useTransition();
  const [dirty, setDirty] = React.useState(false);

  // Lo que rige con lo escrito ahora: qué apartados vienen del grupo.
  const propio: EquipmentProfile = { ...flags, pool_days: poolDays, gym_dias: gymDays };
  const rige = materialQueRige(propio, delGrupo?.material);
  const grupo: EquipmentProfile = delGrupo?.material ?? {};

  function hacerSuyo(apartado: ApartadoDeMaterial): Record<string, boolean> {
    // Primer toque en un apartado heredado: parte de lo del grupo.
    if (!rige.delGrupo[apartado]) return flags;
    const copia = { ...flags };
    for (const [k, a] of Object.entries(APARTADO_DE)) {
      if (a === apartado) copia[k] = (grupo as Record<string, unknown>)[k] === true;
    }
    return copia;
  }

  function toggleFlag(key: string) {
    setDirty(true);
    const base = hacerSuyo(APARTADO_DE[key]);
    setFlags({ ...base, [key]: !base[key] });
  }

  function toggleDay(apartado: "piscina" | "diasGimnasio", d: number) {
    setDirty(true);
    const actual = apartado === "piscina" ? poolDays : gymDays;
    const delGrupoDias = (apartado === "piscina" ? grupo.pool_days : grupo.gym_dias) ?? [];
    const desde = rige.delGrupo[apartado] ? [...delGrupoDias] : actual;
    const siguientes = desde.includes(d) ? desde.filter((x) => x !== d) : [...desde, d].sort((a, b) => a - b);
    if (apartado === "piscina") setPoolDays(siguientes);
    else setGymDays(siguientes);
  }

  function handleSave() {
    startTransition(async () => {
      const r = await alGuardar({
        ...flags,
        pool_days: poolDays,
        gym_dias: gymDays,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setDirty(false);
      toast.success("Material guardado");
    });
  }

  const marca = (apartado: ApartadoDeMaterial) =>
    rige.delGrupo[apartado] && delGrupo ? (
      <Badge variant="outline" className="text-[11px]">
        Del grupo {delGrupo.nombre}
      </Badge>
    ) : null;

  const casillas = (
    lista: ReadonlyArray<{ key: string; label: string; hint: string }>,
    apartado: ApartadoDeMaterial,
  ) => (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
      {lista.map(({ key, label, hint }) => (
        <label
          key={key}
          className={cn(
            "flex cursor-pointer items-center gap-2 pointer-coarse:min-h-11 text-sm text-foreground",
            rige.delGrupo[apartado] && "text-muted-foreground",
          )}
          title={hint}
        >
          <input
            type="checkbox"
            checked={(rige.perfil as Record<string, unknown>)[key] === true}
            onChange={() => toggleFlag(key)}
            disabled={isPending}
            className={cn("h-4 w-4 rounded border-border accent-foreground", rige.delGrupo[apartado] && "opacity-60")}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          Material {marca("material")}
        </span>
        {casillas(EQUIPMENT_FLAGS, "material")}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          Material de gimnasio {marca("gimnasio")}
        </span>
        <p className="text-[11px] leading-snug text-muted-foreground">
          Ninguno = gimnasio completo
        </p>
        {casillas(GYM_EQUIPMENT_FLAGS, "gimnasio")}
      </div>

      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label className="flex flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground">
            Días con piscina {marca("piscina")}
          </Label>
          <DayPicker
            days={rige.perfil.pool_days ?? []}
            heredados={rige.delGrupo.piscina}
            onToggle={(d) => toggleDay("piscina", d)}
            disabled={isPending}
            ariaLabel="Días con acceso a piscina"
          />
          <p className="text-[11px] leading-snug text-muted-foreground">
            Ninguno = todos los días
          </p>
        </div>

      </div>

      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-1">
          <Label className="flex flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground">
            Días de gimnasio {marca("diasGimnasio")}
          </Label>
          <DayPicker
            days={rige.perfil.gym_dias ?? []}
            heredados={rige.delGrupo.diasGimnasio}
            onToggle={(d) => toggleDay("diasGimnasio", d)}
            disabled={isPending}
            ariaLabel="Días de gimnasio"
          />
        </div>
        <div className="flex items-center gap-2">
          {dirty ? (
            <span className="text-[11px] text-muted-foreground">Cambios sin guardar</span>
          ) : null}
          <Button type="button" size="sm" onClick={handleSave} disabled={isPending || !dirty} data-ayuda="material-guardar">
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
  heredados = false,
  onToggle,
  disabled,
  ariaLabel,
}: {
  days: number[];
  /** Los días vienen del grupo: marcados, pero en suave. */
  heredados?: boolean;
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
              "inline-flex h-7 w-7 items-center justify-center rounded-md border text-xs font-medium transition-colors outline-none pointer-coarse:size-11 foco",
              selected
                ? heredados
                  ? "border-dashed border-foreground/40 bg-foreground/10 text-foreground"
                  : "border-foreground/30 bg-foreground text-background"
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
