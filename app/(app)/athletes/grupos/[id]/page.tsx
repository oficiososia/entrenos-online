import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchGrupoConDetalle } from "@/lib/grupos/grupos-queries";
import { leerPlanDelGrupo } from "@/lib/grupos/plan-del-grupo-queries";
import { infoDeCarreras } from "@/lib/carreras/carreras-queries";
import { PlanDelGrupo } from "@/components/grupos/plan-del-grupo/plan-del-grupo";
import type { GoalDistance, GoalSport } from "@/lib/periodization/goal-events-queries";
import { Button } from "@/components/ui/button";
import { GrupoFicha } from "@/components/grupos/grupo-ficha";

/**
 * Ficha de un GRUPO de atletas: lo que decide (ciclo, días y horas de
 * referencia), sus atletas con sus excepciones, sus carreras A/B/C y su PLAN
 * DE TEMPORADA (fase 2: huecos, «Aplicar» con vista previa, cambios
 * individuales). Se llega desde la sección de grupos de `/athletes`; con
 * `?alta=<ids>` (desde «Mover a grupo») abre la vista previa del alta de esos
 * atletas.
 */
export default async function GrupoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ alta?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const { alta } = await searchParams;
  const supabase = await createClient();
  const res = await fetchGrupoConDetalle(supabase, id);
  const plan = res.estado === "activo" ? await leerPlanDelGrupo(supabase, id) : null;
  // Lugar, enlace y con cuántos la comparte (sin la migración de carreras: vacío).
  const info = res.estado === "activo" ? await infoDeCarreras(supabase, res.carreras.map((c) => c.carrera_id)) : new Map();
  const altaIds = (alta ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => /^[0-9a-f-]{36}$/i.test(x));

  const volver = (
    <Button variant="ghost" size="sm" render={<Link href="/athletes" />} className="-ml-2 self-start">
      <ArrowLeft aria-hidden="true" />
      Atletas
    </Button>
  );

  if (res.estado === "no_existe") notFound();

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-4 sm:px-6">
      {volver}
      {res.estado === "activo" ? (
        <Button variant="outline" size="sm" render={<Link href={`/athletes/importar?grupo=${id}`} />} className="min-h-11 self-start">
          Importar atletas a este grupo
        </Button>
      ) : null}
      {res.estado === "pendiente" ? (
        <div role="status" className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
          <p className="font-medium">Grupos · pendiente de activar</p>
          <p className="mt-1 text-muted-foreground">
            Falta aplicar la migración <code className="font-mono">20261012400000_grupos_de_atletas</code>. Mientras
            tanto cada atleta usa su ficha.
          </p>
        </div>
      ) : res.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el grupo</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar.</p>
        </div>
      ) : (
        <GrupoFicha
          grupo={res.grupo}
          miembros={res.miembros}
          carrerasError={res.carrerasError}
          carreras={res.carreras.map((c) => ({
            id: c.id,
            name: c.name,
            event_date: c.event_date,
            priority: c.priority,
            sport: (c.sport as GoalSport | null) ?? null,
            distance: (c.distance as GoalDistance | null) ?? null,
            notes: c.notes,
            target_ctl: c.target_ctl,
            tsb_target_race_day: c.tsb_target_race_day,
            carrera: c.carrera_id ? (info.get(c.carrera_id) ?? null) : null,
          }))}
        />
      )}
      {plan ? <PlanDelGrupo grupoId={id} plan={plan} alta={altaIds.length > 0 ? altaIds : null} /> : null}
    </div>
  );
}
