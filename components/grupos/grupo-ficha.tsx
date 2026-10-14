"use client";

/**
 * grupo-ficha.tsx — La ficha de un GRUPO: lo que decide (ciclo de
 * recuperación, días y horas de referencia), quién está y con qué
 * excepciones, y sus carreras A/B/C (con el MISMO formulario que las de un
 * atleta, `AthleteGoalEventsCard`). La monta `app/(app)/athletes/grupos/[id]/page.tsx`.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { DayToggles, OptionButton } from "@/components/athletes/athlete-fields";
import { AthleteGoalEventsCard, type GoalEventLike } from "@/components/athletes/athlete-goal-events-card";
import { GrupoChip } from "@/components/grupos/grupo-chip";
import { GrupoDialogo } from "@/components/grupos/grupo-dialogo";
import { CICLOS_DE_GRUPO, textoCiclo } from "@/lib/grupos/grupos";
import type { MiembroDeGrupo } from "@/lib/grupos/grupos-queries";
import {
  actualizarCarreraDeGrupoAction,
  borrarCarreraDeGrupoAction,
  crearCarreraDeGrupoAction,
  guardarHerenciaDelGrupoAction,
} from "@/app/(app)/athletes/grupos-actions";

export interface GrupoFichaProps {
  grupo: {
    id: string;
    nombre: string;
    color: string;
    recovery_cycle_weeks: number | null;
    available_days: number[] | null;
    weekly_hours_target: number | null;
  };
  miembros: MiembroDeGrupo[];
  carreras: GoalEventLike[];
  carrerasError: boolean;
}

export function GrupoFicha({ grupo, miembros, carreras, carrerasError }: GrupoFichaProps) {
  const [editando, setEditando] = React.useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold tracking-tight">{grupo.nombre}</h1>
        <GrupoChip nombre={`${miembros.length} atleta${miembros.length === 1 ? "" : "s"}`} color={grupo.color} />
        <Button size="sm" variant="ghost" onClick={() => setEditando(true)}>
          <Pencil aria-hidden="true" />
          Renombrar o color
        </Button>
      </div>
      <GrupoDialogo abierto={editando} onCerrar={() => setEditando(false)} grupo={grupo} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <LoQueDecide grupo={grupo} miembros={miembros.map((m) => m.athleteId)} />
        <Miembros grupo={grupo} miembros={miembros} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Carreras del grupo</CardTitle>
          <CardDescription>
            Las heredan todos sus atletas, que además tienen las suyas (las del grupo ∪ las suyas). Quién va a cada
            una, las bajas y los subgrupos de cada campeonato, en{" "}
            <Link href="/carreras" className="underline underline-offset-2">
              Carreras
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          {carrerasError ? (
            <p role="alert" className="mb-3 text-xs text-destructive">
              No se pudieron leer las carreras del grupo: la lista de abajo puede estar incompleta.
            </p>
          ) : null}
          <AthleteGoalEventsCard
            athleteId=""
            events={carreras}
            avisoDelDialogo="Es del grupo: la heredan sus atletas."
            acciones={{
              crear: (fd) => crearCarreraDeGrupoAction(grupo.id, fd),
              actualizar: (id, fd) => actualizarCarreraDeGrupoAction(grupo.id, id, fd),
              borrar: (id) => borrarCarreraDeGrupoAction(grupo.id, id),
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function LoQueDecide({ grupo, miembros }: { grupo: GrupoFichaProps["grupo"]; miembros: string[] }) {
  const router = useRouter();
  const [ciclo, setCiclo] = React.useState<number | null>(grupo.recovery_cycle_weeks);
  const [diasActivos, setDiasActivos] = React.useState(grupo.available_days != null);
  const [dias, setDias] = React.useState<number[]>(grupo.available_days ?? [1, 2, 3, 4, 5, 6]);
  const [horas, setHoras] = React.useState(grupo.weekly_hours_target != null ? String(grupo.weekly_hours_target) : "");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  function guardar() {
    setError(null);
    startTransition(async () => {
      const r = await guardarHerenciaDelGrupoAction(
        grupo.id,
        { recovery_cycle_weeks: ciclo, available_days: diasActivos ? dias : null, weekly_hours_target: horas || null },
        miembros,
      );
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success("Guardado: lo heredan sus atletas");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lo que decide el grupo</CardTitle>
        <CardDescription>
          Sus atletas lo heredan: excepción del atleta → grupo → ficha. Lo que el grupo no fija, lo decide la ficha de
          cada uno.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Ciclo de recuperación</span>
          <div role="radiogroup" aria-label="Ciclo de recuperación del grupo" className="flex flex-wrap gap-1.5">
            <OptionButton selected={ciclo == null} disabled={isPending} onClick={() => setCiclo(null)} className="py-1">
              Sin fijar (cada atleta, su ficha)
            </OptionButton>
            {CICLOS_DE_GRUPO.map((n) => (
              <OptionButton
                key={n}
                selected={ciclo === n}
                disabled={isPending}
                onClick={() => setCiclo(n)}
                className="py-1 font-mono tabular-nums"
              >
                {textoCiclo(n)}
              </OptionButton>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {ciclo != null
              ? `${ciclo} semanas de carga y 1 de descarga. Lo usa el motor al generar y al progresar.`
              : "Sin ciclo del grupo, manda la ficha de cada atleta (y si no tiene, la fase del bloque)."}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="flex items-center gap-2 pointer-coarse:min-h-11 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4"
              checked={diasActivos}
              onChange={(e) => setDiasActivos(e.target.checked)}
              disabled={isPending}
            />
            Días de referencia del grupo
          </label>
          {diasActivos ? (
            <DayToggles
              days={dias}
              onToggle={(d) => setDias((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()))}
              disabled={isPending}
              ariaLabel="Días de referencia del grupo"
              size="sm"
            />
          ) : null}
        </div>

        <div className="flex max-w-48 flex-col gap-1.5">
          <Label htmlFor="grupo-horas">Horas/semana de referencia</Label>
          <Input
            id="grupo-horas"
            type="number"
            inputMode="decimal"
            min={0}
            max={40}
            step={0.5}
            placeholder="Sin fijar"
            value={horas}
            onChange={(e) => setHoras(e.target.value)}
            disabled={isPending}
          />
        </div>
        <p className="text-[11px] text-muted-foreground">
          El motor los usa al generar para cada atleta del grupo, salvo los que tengan días/horas propios. Las
          horas que fijes en un bloque concreto de un plan mandan sobre estas.
        </p>

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <div>
          <Button onClick={guardar} disabled={isPending}>
            {isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            Guardar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Miembros({ grupo, miembros }: { grupo: GrupoFichaProps["grupo"]; miembros: MiembroDeGrupo[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Atletas del grupo</CardTitle>
        <CardDescription>
          Se mueven desde la lista de atletas (selecciónalos y «Mover a grupo»). Las excepciones se fijan en la ficha
          de cada uno.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {miembros.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Todavía no hay atletas en este grupo.{" "}
            <Link href="/athletes" className="underline underline-offset-2">
              Ir a la lista de atletas
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {miembros.map((m) => {
              const excepciones = [
                m.excepciones.ciclo ? `ciclo propio (${textoCiclo(m.recovery_cycle_weeks)})` : null,
                m.excepciones.objetivos ? "no hereda las carreras del grupo" : null,
                m.excepciones.diasHoras ? "días/horas propios" : null,
              ].filter(Boolean) as string[];
              return (
                <li key={m.athleteId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/athletes/${m.athleteId}`} className="text-sm font-medium pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:underline">
                    {m.nombre}
                  </Link>
                  {excepciones.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {excepciones.map((e) => (
                        <Badge key={e} variant="outline" className="text-[11px]">
                          Excepción: {e}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {grupo.recovery_cycle_weeks != null
                        ? `Manda el grupo (${textoCiclo(grupo.recovery_cycle_weeks)})`
                        : "Sin excepciones"}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
