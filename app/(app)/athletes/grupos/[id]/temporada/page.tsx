import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerMapaDelGrupo } from "@/lib/grupos/mapa-del-grupo-queries";
import { formatShortDate } from "@/lib/periodization/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { MapaDeTemporada } from "@/components/periodization/mapa-temporada/mapa-de-temporada";
import type { AccionesDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import {
  antesDeDeshacerCreacionAction,
  crearPlanDelGrupoAction,
  deshacerCreacionAction,
  guardarBloquesAction,
  vistaPreviaDeBloquesAction,
} from "../../plan-del-grupo-actions";

/**
 * `/athletes/grupos/[id]/temporada` — EL MAPA DE TEMPORADA del grupo: sus
 * bloques con la casilla de cada deporte, sus carreras encima y la forma
 * prevista debajo (boceto aprobado por el entrenador el 14-oct-2026).
 *
 * Sin plan (o con `?nuevo=1`) abre un BORRADOR: nada se escribe hasta «Crear
 * el plan». Con plan, abre el plan del grupo (el más reciente, o `?plan=<id>`)
 * para cambiar sus bloques con vista previa y deshacer.
 */
export default async function TemporadaDelGrupoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ plan?: string; nuevo?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const { plan, nuevo } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const datos = await leerMapaDelGrupo(supabase, id, { planId: plan && /^[0-9a-f-]{36}$/i.test(plan) ? plan : null });
  if (datos.estado === "no_existe") notFound();

  const esNuevo = nuevo === "1" || (datos.estado === "ok" && datos.plan == null);

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-4 py-4 sm:px-6">
      <Button variant="ghost" size="sm" render={<Link href={`/athletes/grupos/${id}`} />} className="-ml-2 min-h-11 self-start">
        <ArrowLeft aria-hidden="true" />
        Ficha del grupo
      </Button>
      <PageHeader
        className="mb-2"
        title={datos.estado === "ok" ? `Mapa de temporada · ${datos.grupo.nombre}` : "Mapa de temporada"}
        description={
          datos.estado === "ok"
            ? `${datos.atletas.length} ${datos.atletas.length === 1 ? "atleta" : "atletas"} · ${datos.carreras.length} ${
                datos.carreras.length === 1 ? "carrera" : "carreras"
              }`
            : undefined
        }
        actions={
          datos.estado === "ok" ? (
            <div className="flex flex-wrap gap-2">
              {datos.plan && !esNuevo ? (
                <Button variant="outline" className="min-h-11" render={<Link href={`/athletes/grupos/${id}/temporada?nuevo=1`} />}>
                  Borrador de un plan nuevo
                </Button>
              ) : null}
              {datos.plan && esNuevo ? (
                <Button variant="outline" className="min-h-11" render={<Link href={`/athletes/grupos/${id}/temporada`} />}>
                  Abrir «{datos.plan.nombre}»
                </Button>
              ) : null}
              {datos.otrosPlanes.map((p) => (
                <Button key={p.id} variant="ghost" className="min-h-11" render={<Link href={`/athletes/grupos/${id}/temporada?plan=${p.id}`} />}>
                  {p.nombre} ({formatShortDate(p.inicio)} – {formatShortDate(p.fin)})
                </Button>
              ))}
            </div>
          ) : null
        }
      />
      {datos.estado === "pendiente" ? (
        <div role="status" className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
          <p className="font-medium">Grupos · pendiente de activar</p>
          <p className="mt-1 text-muted-foreground">
            Falta aplicar la migración de grupos o la del plan del grupo. Mientras tanto no hay mapa de temporada del grupo.
          </p>
        </div>
      ) : datos.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el mapa del grupo</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({datos.mensaje})</p>
        </div>
      ) : (
        <MapaDeTemporada
          key={esNuevo ? "nuevo" : (datos.plan?.id ?? "nuevo")}
          datos={{
            hoy: datos.hoy,
            dueno: { nombre: datos.grupo.nombre, ciclo: datos.grupo.ciclo, horas: datos.grupo.horas },
            plan: datos.plan,
            atletas: datos.atletas,
            carrerasParaMotor: datos.carrerasDelGrupoParaMotor,
            carreras: datos.carreras,
            mezclasPorBanda: datos.mezclasPorBanda,
            avisosDeLectura: datos.avisosDeLectura,
          }}
          acciones={accionesDelGrupo(id)}
          nuevo={esNuevo}
          ruta={`/athletes/grupos/${id}/temporada`}
          claveBorradorLocal={`mapa-temporada:${id}:borrador-nuevo`}
          notaDeVistaPrevia={
            datos.atletas.length > 0
              ? `Los planes de tus ${datos.atletas.length} atletas no se tocan hasta «Aplicar a los atletas».`
              : null
          }
        />
      )}
    </div>
  );
}

/** Las escrituras del mapa, atadas a ESTE grupo (server actions con `.bind`). */
function accionesDelGrupo(grupoId: string): AccionesDelMapa {
  return {
    crear: crearPlanDelGrupoAction.bind(null, grupoId),
    vistaPrevia: vistaPreviaDeBloquesAction,
    guardar: guardarBloquesAction.bind(null, grupoId),
    antesDeDeshacerCreacion: antesDeDeshacerCreacionAction,
    deshacerCreacion: deshacerCreacionAction.bind(null, grupoId),
  };
}
