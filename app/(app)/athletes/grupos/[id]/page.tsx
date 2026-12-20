import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { contenedoresVecinos } from "@/lib/periodization/mapa-temporada/temporadas-vecinas";
import { leerTemporadasVecinas } from "@/lib/periodization/mapa-temporada/temporadas-vecinas-queries";
import { fetchGrupoConDetalle } from "@/lib/grupos/grupos-queries";
import { leerPlanDelGrupo, type PlanDelGrupoLeido } from "@/lib/grupos/plan-del-grupo-queries";
import { leerMapaDelGrupo, type MapaDelGrupoLeido } from "@/lib/grupos/mapa-del-grupo-queries";
import { infoDeCarreras } from "@/lib/carreras/carreras-queries";
import { leerTecnicaNatacion } from "@/lib/athletes/tecnica-natacion-queries";
import { leerMaterialDelGrupo } from "@/lib/grupos/material-del-grupo-queries";
import { leerPiscinaNatacion } from "@/lib/athletes/piscina-natacion-queries";
import { leerSemanaTipoDelGrupo, type SemanaTipoDelGrupoLeida } from "@/lib/grupos/semana-tipo-del-grupo-queries";
import { leerMesociclosDelPlan, type MesociclosLeidos } from "@/lib/grupos/por-mesociclo-queries";
import { leerMiniSemanasDelPlan, type MiniSemanasDelPlanLeidas } from "@/lib/periodization/mini-semana-queries";
import { esMes } from "@/lib/periodization/mapa-temporada/temporada";
import type { AccionesDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import type { GoalDistance, GoalSport } from "@/lib/periodization/goal-events-queries";
import { Button } from "@/components/ui/button";
import { CabeceraDelGrupo, PestanaCarreras, PestanaGrupo, type CarreraDeSubgrupo } from "@/components/grupos/grupo-ficha";
import { GrupoPestanas } from "@/components/grupos/grupo-pestanas";
import { pestanaInicial } from "@/lib/grupos/pestanas";
import { PlanDelGrupo } from "@/components/grupos/plan-del-grupo/plan-del-grupo";
import { Comunidad } from "@/components/grupos/comunidad/comunidad";
import { Skeleton } from "@/components/ui/skeleton";
import { leerComunidad } from "@/lib/grupo-social/comunidad-queries";
import { leerMetasDelGrupo } from "@/lib/grupo-social/metas-mes-queries";
import { TraerAlAbrir } from "@/components/intervals/traer-al-momento";
import {
  antesDeDeshacerCreacionAction,
  crearPlanDelGrupoAction,
  deshacerCreacionAction,
  guardarBloquesAction,
  leerTrainingPeaksParaElMapaAction,
  vistaPreviaDeBloquesAction,
} from "../plan-del-grupo-actions";
import { guardarMiniSemanaAction, usarLaSemanaTipoDeLaTemporadaAction } from "@/app/(app)/periodization/mini-semana-actions";
import { asegurarSemanasAction } from "@/app/(app)/periodization/semanas-actions";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Ficha de un GRUPO de atletas, en tres pestañas (decisión del entrenador,
 * 15-oct-2026; `?tab=grupo|carreras|temporada`):
 *   · GRUPO: lo que decide (ciclo, días y horas de referencia), su semana
 *     tipo (larga y calidad por deporte), lo que se trabaja en técnica de
 *     natación, y sus atletas
 *     con sus excepciones;
 *   · CARRERAS: las del grupo (A/B/C) y las de sus subgrupos;
 *   · TEMPORADA: EL MAPA DE TEMPORADA, el único sitio donde se planifica el
 *     grupo, con la semana que se toque abierta debajo (huecos, «Ver como»,
 *     «Aplicar a los atletas»). La temporada es CONTINUA (23-oct-2026): los
 *     planes son contenedores invisibles (uno por temporada) y al pasar de
 *     mes el mapa crea las semanas que faltan o se pasa al contenedor que las
 *     tiene (`?plan=<id>&mes=AAAA-MM`). Sin ningún plan (o con `?nuevo=1`)
 *     abre un borrador;
 *   · COMUNIDAD (1-nov-2026, `docs/specs/grupo-social/PLAN.md`): el tablón,
 *     la meta común, los rankings, el feed con moderación y quién comparte.
 *     Se lee aparte y llega en streaming (`<Suspense>`): no retrasa las otras.
 *
 * Se llega desde la sección de grupos de `/athletes`; con `?alta=<ids>`
 * (desde «Mover a grupo» o el importador) abre Temporada con la vista previa
 * del alta de esos atletas. `/athletes/grupos/[id]/temporada` trae aquí.
 */
export default async function GrupoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ alta?: string; tab?: string; plan?: string; nuevo?: string; mes?: string }>;
}) {
  await requireCoachPage();
  const { id } = await params;
  const { alta, tab, plan: planParam, nuevo, mes } = await searchParams;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const planId = planParam && UUID.test(planParam) ? planParam : null;
  const res = await fetchGrupoConDetalle(supabase, id);
  if (res.estado === "no_existe") notFound();

  const altaIds = (alta ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => UUID.test(x));
  const porDefecto = pestanaInicial({ tab, alta: altaIds.length > 0, plan: planId != null, nuevo: nuevo === "1" });

  const volver = (
    <Button variant="ghost" size="sm" render={<Link href="/athletes" />} className="-ml-2 min-h-11 self-start">
      <ArrowLeft aria-hidden="true" />
      Atletas
    </Button>
  );

  if (res.estado !== "activo") {
    return (
      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-4 sm:px-6">
        {volver}
        {res.estado === "pendiente" ? (
          <div role="status" className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
            <p className="font-medium">Grupos · pendiente de activar</p>
            <p className="mt-1 text-muted-foreground">
              Falta la migración <code className="font-mono">20261012400000_grupos_de_atletas</code>.
            </p>
          </div>
        ) : (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
            <p className="font-medium text-destructive">No se pudo leer el grupo</p>
            <p className="mt-1 text-muted-foreground">Recarga la página para reintentar.</p>
          </div>
        )}
      </div>
    );
  }

  // Lugar, enlace y con cuántos la comparte (sin la migración de carreras: vacío).
  const [info, mapa, plan, tecnica, piscina, material] = await Promise.all([
    infoDeCarreras(supabase, res.carreras.map((c) => c.carrera_id)),
    leerMapaDelGrupo(supabase, id, { planId }),
    leerPlanDelGrupo(supabase, id, { planId }),
    // Lo que se trabaja en técnica (fail-soft: sin la columna, `pendiente`).
    leerTecnicaNatacion(supabase, "athlete_groups", id),
    // Su piscina, 25 o 50 (fail-soft: sin la columna, `pendiente`).
    leerPiscinaNatacion(supabase, "athlete_groups", id),
    // Su material y entorno, que heredan sus atletas (fail-soft: sin la columna, `pendiente`).
    leerMaterialDelGrupo(supabase, id),
  ]);

  // La semana tipo del plan abierto (sin plan: la tarjeta lo dice; plan
  // ilegible: error, nunca «vacío») y sus mesociclos, cada uno con su técnica
  // propia si la tiene (sin la migración: todos heredan). Y la mini semana de
  // cada bloque del plan que abre el mapa (19-oct-2026).
  const planDelMapa = mapa.estado === "ok" && mapa.plan && nuevo !== "1" ? mapa.plan.id : null;
  // Las temporadas vecinas del abierto: la tabla las pinta seguidas, en solo lectura.
  const vecinos = mapa.estado === "ok" && mapa.plan && planDelMapa ? contenedoresVecinos(mapa.plan, mapa.otrosPlanes) : [];
  const [[semanaTipo, mesociclos], miniSemanas, vecinas]: [
    [SemanaTipoDelGrupoLeida, MesociclosLeidos | undefined],
    MiniSemanasDelPlanLeidas | null,
    Awaited<ReturnType<typeof leerTemporadasVecinas>>,
  ] =
    await Promise.all([
      plan.estado === "activo"
        ? Promise.all([leerSemanaTipoDelGrupo(supabase, plan.plan.id), leerMesociclosDelPlan(supabase, plan.plan.id)])
        : Promise.resolve<[SemanaTipoDelGrupoLeida, undefined]>([
            plan.estado === "error" ? { estado: "error", mensaje: plan.mensaje } : { estado: "sin_plan" },
            undefined,
          ]),
      planDelMapa ? leerMiniSemanasDelPlan(supabase, planDelMapa) : Promise.resolve(null),
      leerTemporadasVecinas(supabase, vecinos),
    ]);
  // Y el plan de cada vecina (sus semanas y huecos): el mes que cruza el 1-nov
  // pinta sus semanas con SU plan. El grupo cambia de mes sin volver a leer,
  // así que se leen enteras (como mucho dos: la de antes y la de después).
  const planesVecinos = (
    await Promise.all(vecinas.vecinas.map((v) => leerPlanDelGrupo(supabase, id, { planId: v.id })))
  ).filter((p): p is Extract<PlanDelGrupoLeido, { estado: "activo" }> => p.estado === "activo");

  const grupo = res.grupo;
  const subgrupos: CarreraDeSubgrupo[] | null =
    mapa.estado === "ok"
      ? mapa.carreras
          .filter((c) => !c.delGrupo)
          .sort((a, b) => a.fecha.localeCompare(b.fecha))
          .map((c) => ({
            clave: c.clave,
            nombre: c.nombre,
            fecha: c.fecha,
            van: c.van.map((v) => ({ athleteId: v.athleteId, nombre: v.nombre, prioridad: v.prioridad })),
          }))
      : mapa.estado === "pendiente"
        ? []
        : null;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-screen-2xl flex-col gap-3 px-4 py-4 sm:px-6">
      {volver}
      {/* Lo entrenado por sus atletas desde el cron, en segundo plano: la semana
          del grupo pasa sola a «hecho». Sin emparejar a nadie (eso, en su ficha). */}
      <TraerAlAbrir athleteIds={res.miembros.map((m) => m.athleteId)} emparejar={false} />
      <GrupoPestanas
        porDefecto={porDefecto}
        cabecera={<CabeceraDelGrupo grupo={grupo} atletas={res.miembros.length} />}
        grupo={
          <PestanaGrupo
            grupo={grupo}
            miembros={res.miembros}
            tecnica={tecnica}
            piscina={piscina}
            material={material}
            semanaTipo={semanaTipo}
            mesociclos={mesociclos}
          />
        }
        carreras={
          <PestanaCarreras
            grupo={grupo}
            carrerasError={res.carrerasError}
            subgrupos={subgrupos}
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
        }
        temporada={
          <>
          {/* La Temporada propia (rediseño 20-dic-2026); aquí queda la edición de bloques hasta la limpieza. */}
          <div className="mb-2 flex justify-end">
            <Link href={`/temporada/grupo/${id}`} className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted foco">
              Abrir la Temporada
            </Link>
          </div>
          <Temporada
            grupoId={id}
            mapa={mapa}
            plan={plan}
            nuevo={nuevo === "1"}
            alta={altaIds}
            miniSemanas={miniSemanas}
            vecinas={vecinas}
            planesVecinos={planesVecinos}
            mes={esMes(mes) ? mes : null}
          />
          </>
        }
        comunidad={
          <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <ComunidadDelGrupo grupoId={id} />
          </React.Suspense>
        }
      />
    </div>
  );
}

/** La pestaña Comunidad: sus seis lecturas en paralelo (cada una fail-soft) y la pantalla. */
async function ComunidadDelGrupo({ grupoId }: { grupoId: string }) {
  const supabase = await createClient();
  const [datos, metas] = await Promise.all([leerComunidad(supabase, grupoId), leerMetasDelGrupo(supabase, grupoId)]);
  return <Comunidad groupId={grupoId} datos={datos} metas={metas} />;
}

/** La pestaña Temporada: qué plan se abre, y el mapa con la semana debajo. */
function Temporada({
  grupoId,
  mapa,
  plan,
  nuevo,
  alta,
  miniSemanas,
  vecinas,
  planesVecinos,
  mes,
}: {
  grupoId: string;
  mapa: MapaDelGrupoLeido;
  plan: Awaited<ReturnType<typeof leerPlanDelGrupo>>;
  nuevo: boolean;
  alta: string[];
  miniSemanas: MiniSemanasDelPlanLeidas | null;
  /** Las temporadas vecinas del abierto (`leerTemporadasVecinas`). */
  vecinas: Awaited<ReturnType<typeof leerTemporadasVecinas>>;
  /** El plan (semanas y huecos) de cada vecina leída, para el mes que cruza de temporada. */
  planesVecinos: Array<Extract<PlanDelGrupoLeido, { estado: "activo" }>>;
  /** `?mes=`: el mes que se abre (al pasar de un contenedor a otro sin que se note). */
  mes: string | null;
}) {
  if (mapa.estado === "pendiente") {
    return (
      <div role="status" className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
        <p className="font-medium">Grupos · pendiente de activar</p>
        <p className="mt-1 text-muted-foreground">Falta aplicar la migración de grupos o la del plan del grupo.</p>
      </div>
    );
  }
  if (mapa.estado === "error" || mapa.estado === "no_existe") {
    return (
      <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
        <p className="font-medium text-destructive">No se pudo leer el mapa del grupo</p>
        <p className="mt-1 text-muted-foreground">Recarga la página para reintentar.{mapa.estado === "error" ? ` (${mapa.mensaje})` : ""}</p>
      </div>
    );
  }

  const esNuevo = nuevo || mapa.plan == null;
  const ruta = `/athletes/grupos/${grupoId}?tab=temporada`;
  // LA TEMPORADA CONTINUA (23-oct-2026, «se puede quitar»): ni «Plan nuevo»
  // ni la lista de planes. Los contenedores (uno por temporada) no se ven: el
  // mapa pasa de uno a otro al cambiar de mes (`datos.contenedores`). Solo
  // desde el borrador de `?nuevo=1` (sin enlace) se vuelve al guardado.
  const contenedores = mapa.plan ? [mapa.plan, ...mapa.otrosPlanes].map((p) => ({ id: p.id, inicio: p.inicio, fin: p.fin })) : [];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {nuevo && mapa.plan ? (
        <Button variant="outline" className="min-h-11 self-start" render={<Link href={`${ruta}&plan=${mapa.plan.id}`} />}>
          Volver a la temporada
        </Button>
      ) : null}
      <PlanDelGrupo
        grupoId={grupoId}
        plan={plan}
        planesVecinos={planesVecinos}
        alta={alta.length > 0 ? alta : null}
        claveDelMapa={esNuevo ? "nuevo" : (mapa.plan?.id ?? "nuevo")}
        mapa={{
          datos: {
            hoy: mapa.hoy,
            dueno: {
              nombre: mapa.grupo.nombre,
              ciclo: mapa.grupo.ciclo,
              horas: mapa.grupo.horas,
              horasMaximas: mapa.grupo.horasMaximas,
              // «Ver como» el grupo: su forma mediana y lo puesto en sus huecos.
              forma: mapa.grupo.forma,
              colocada: mapa.grupo.colocada,
            },
            plan: mapa.plan,
            atletas: mapa.atletas,
            carrerasParaMotor: mapa.carrerasDelGrupoParaMotor,
            carreras: mapa.carreras,
            mezclasPorBanda: mapa.mezclasPorBanda,
            avisosDeLectura: [...mapa.avisosDeLectura, ...vecinas.avisos],
            // Lo puesto en sus huecos: de ahí deduce la tabla las casillas en blanco.
            loPuestoDelPlan: mapa.grupo.colocada,
            // La mini semana de cada bloque, bajo la tabla al tocar el bloque.
            miniSemanas,
            contenedores,
            temporadasVecinas: vecinas.vecinas,
          },
          acciones: accionesDelGrupo(grupoId),
          apertura: mes && !esNuevo ? { semana: null, mes } : null,
          nuevo: esNuevo,
          ruta,
          claveBorradorLocal: `mapa-temporada:${grupoId}:borrador-nuevo`,
          notaDeVistaPrevia:
            mapa.atletas.length > 0 ? `Los planes de tus ${mapa.atletas.length} atletas no se tocan hasta «Aplicar a los atletas».` : null,
        }}
      />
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
    miniSemana: { guardar: guardarMiniSemanaAction, usarLaDeLaTemporada: usarLaSemanaTipoDeLaTemporadaAction },
    leerTrainingPeaks: leerTrainingPeaksParaElMapaAction.bind(null, grupoId),
    asegurarSemanas: asegurarSemanasAction.bind(null, { tipo: "grupo", id: grupoId }),
  };
}
