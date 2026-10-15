import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta-queries";
import { datosDelMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { leerSemanasDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta-queries";
import { hrefDeVistaDelAtleta, parseVistaDelAtleta } from "@/lib/periodization/mapa-temporada/vista-del-atleta";
import { semanaAbiertaPorDefecto } from "@/lib/periodization/mapa-temporada/temporada";
import { cargarFotoDelPlan } from "@/lib/periodization/foto-del-plan";
import type { AccionesDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import { formatShortDate } from "@/lib/periodization/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { MapaDelAtleta } from "@/components/periodization/mapa-temporada/mapa-del-atleta";
import { FotoDelPlanSoloLectura } from "@/components/periodization/foto-del-plan-solo-lectura";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import {
  antesDeDeshacerCreacionDelAtletaAction,
  crearPlanDelAtletaAction,
  deshacerCreacionDelAtletaAction,
  guardarBloquesDelAtletaAction,
  vistaPreviaDeBloquesDelAtletaAction,
  vistaPreviaDeCreacionAction,
} from "@/app/(app)/periodization/temporada-actions";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * `/athletes/[id]/temporada` — EL MAPA DE TEMPORADA del plan de UN ATLETA: el
 * mismo mapa que el del grupo (`/athletes/grupos/[id]?tab=temporada`), con él solo
 * en «CTL de». Los datos salen de `leerMapaDelAtleta`
 * (lib/periodization/mapa-temporada/fuente-del-atleta-queries.ts) y la
 * escritura está en `app/(app)/periodization/temporada-actions.ts`.
 *
 * Sin plan (o con `?nuevo=1`) abre un BORRADOR: nada se escribe hasta «Crear
 * el plan». Con plan, abre el suyo (el vigente, el más reciente, o
 * `?plan=<id>`) para cambiar sus bloques con vista previa y deshacer, y debajo
 * de la tabla la SEMANA que se toque, con sus días y sus entrenos editables
 * (`leerSemanasDelAtleta`, `components/periodization/mapa-temporada/mapa-del-atleta.tsx`).
 * `/periodization/[id]/temporada` trae aquí.
 *
 * «Mapa · Foto»: con un plan guardado, `?vista=foto&plan=<id>` enseña en su
 * lugar la Foto de ese plan en SOLO LECTURA (`cargarFotoDelPlan` +
 * `FotoDelPlanSoloLectura`): es lo que abre tocar al atleta en la tabla del
 * equipo (`/athletes?vista=temporada`). La vista va en la URL
 * (`vista-del-atleta.ts`) y la Foto solo se lee cuando se pide.
 */
export default async function TemporadaDelAtletaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ plan?: string; nuevo?: string; vista?: string; semana?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const { plan, nuevo, vista: vistaPedida, semana: semanaPedida } = await searchParams;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const leido = await leerMapaDelAtleta(supabase, id, { planId: plan && UUID.test(plan) ? plan : null });
  if (leido.estado === "no_existe") notFound();

  const esNuevo = nuevo === "1" || (leido.estado === "ok" && leido.plan == null);
  const ruta = `/athletes/${id}/temporada`;
  // El plan guardado abierto (no un borrador nuevo): el que tiene semana abierta y Foto.
  const planAbierto = leido.estado === "ok" && leido.plan && !esNuevo ? leido.plan : null;
  // «Mapa · Foto»: la Foto solo existe sobre un plan guardado.
  const vista = planAbierto ? parseVistaDelAtleta(vistaPedida) : "mapa";
  // La semana abierta debajo del mapa: la pedida (`?semana=<lunes>`, si es del
  // plan) o la de por defecto. Es la ÚNICA que se lee entera.
  const lunesAbierto =
    planAbierto && leido.estado === "ok"
      ? planAbierto.guardado.semanas.some((s) => s.lunes === semanaPedida)
        ? semanaPedida!
        : semanaAbiertaPorDefecto(planAbierto, leido.hoy)
      : null;
  const [semanas, foto] = await Promise.all([
    // La semana abierta, debajo del mapa (no en la Foto).
    planAbierto && lunesAbierto && vista === "mapa" && leido.estado === "ok"
      ? leerSemanasDelAtleta(planAbierto, { id, niveles: leido.atleta.niveles }, lunesAbierto)
      : null,
    planAbierto && vista === "foto" ? cargarFotoDelPlan(planAbierto.id) : null,
  ]);

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" render={<Link href={`/athletes/${id}`} />} className="-ml-2 min-h-11">
          <ArrowLeft aria-hidden="true" />
          Ficha del atleta
        </Button>
        {planAbierto ? (
          <Button variant="ghost" size="sm" render={<Link href={`/periodization/${planAbierto.id}`} />} className="min-h-11">
            Ver el plan
          </Button>
        ) : null}
        {planAbierto ? (
          <ConmutadorDeEnlaces
            className="ml-auto"
            opciones={(["mapa", "foto"] as const).map((v) => ({
              clave: v,
              etiqueta: v === "mapa" ? "Mapa" : "Foto",
              href: hrefDeVistaDelAtleta(id, planAbierto.id, v),
              actual: vista === v,
            }))}
          />
        ) : null}
      </div>
      <PageHeader
        className="mb-2"
        title={leido.estado === "ok" ? `Mapa de temporada · ${leido.atleta.nombre}` : "Mapa de temporada"}
        description={
          leido.estado === "ok"
            ? `${leido.carreras.length} ${leido.carreras.length === 1 ? "carrera" : "carreras"}${leido.grupo ? ` · ${leido.grupo.nombre}` : ""}`
            : undefined
        }
        actions={
          leido.estado === "ok" ? (
            <div className="flex flex-wrap gap-2">
              {leido.plan && !esNuevo ? (
                <Button variant="outline" className="min-h-11" render={<Link href={`${ruta}?nuevo=1`} />}>
                  Borrador de un plan nuevo
                </Button>
              ) : null}
              {leido.plan && esNuevo ? (
                <Button variant="outline" className="min-h-11" render={<Link href={`${ruta}?plan=${leido.plan.id}`} />}>
                  Abrir «{leido.plan.nombre}»
                </Button>
              ) : null}
              {leido.otrosPlanes.map((p) => (
                <Button key={p.id} variant="ghost" className="min-h-11" render={<Link href={`${ruta}?plan=${p.id}`} />}>
                  {p.nombre} ({formatShortDate(p.inicio)} – {formatShortDate(p.fin)})
                </Button>
              ))}
            </div>
          ) : null
        }
      />
      {leido.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el mapa del atleta</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({leido.mensaje})</p>
        </div>
      ) : foto ? (
        <FotoDelPlanSoloLectura leida={foto} />
      ) : (
        <MapaDelAtleta
          key={esNuevo ? "nuevo" : (leido.plan?.id ?? "nuevo")}
          mapa={{
            datos: datosDelMapaDelAtleta(leido),
            acciones: accionesDelAtleta(id),
            nuevo: esNuevo,
            ruta,
            claveBorradorLocal: `mapa-temporada:atleta:${id}:borrador-nuevo`,
            notaDeVistaPrevia: null,
            semanaInicial: lunesAbierto,
          }}
          semanas={semanas}
        />
      )}
    </div>
  );
}

/** Las escrituras del mapa, atadas a ESTE atleta (server actions con `.bind`). */
function accionesDelAtleta(athleteId: string): AccionesDelMapa {
  return {
    crear: crearPlanDelAtletaAction.bind(null, athleteId),
    vistaPreviaDeCreacion: vistaPreviaDeCreacionAction.bind(null, athleteId),
    vistaPrevia: vistaPreviaDeBloquesDelAtletaAction,
    guardar: guardarBloquesDelAtletaAction,
    antesDeDeshacerCreacion: antesDeDeshacerCreacionDelAtletaAction,
    deshacerCreacion: deshacerCreacionDelAtletaAction,
  };
}
