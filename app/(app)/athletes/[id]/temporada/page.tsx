import Link from "next/link";
import { notFound } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { fetchAthleteById } from "@/lib/athletes/queries";
import { createClient } from "@/lib/supabase/server";
import { leerMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta-queries";
import { datosDelMapaDelAtleta } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { leerSemanasDelAtleta } from "@/lib/periodization/mapa-temporada/semanas-del-atleta-queries";
import { contenedoresQueTocanElMes, contenedoresVecinos } from "@/lib/periodization/mapa-temporada/temporadas-vecinas";
import { leerTemporadasVecinas } from "@/lib/periodization/mapa-temporada/temporadas-vecinas-queries";
import { hrefDeVistaDelAtleta, parseVistaDelAtleta } from "@/lib/periodization/mapa-temporada/vista-del-atleta";
import { aperturaDelMes } from "@/lib/periodization/mapa-temporada/temporada";
import { cargarFotoDelPlan } from "@/lib/periodization/foto-del-plan";
import { cargarAnalisisDelPlan } from "@/lib/periodization/analisis-del-plan";
import { entradasDelMas } from "@/lib/periodization/reserva-del-plan";
import { fetchPendingProposalsByPeriodization } from "@/lib/periodization/queries";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import type { AccionesDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import { leerMiniSemanasDelPlan } from "@/lib/periodization/mini-semana-queries";
import { Button } from "@/components/ui/button";
import { MapaDelAtleta } from "@/components/periodization/mapa-temporada/mapa-del-atleta";
import { FotoDelPlanSoloLectura } from "@/components/periodization/foto-del-plan-solo-lectura";
import { TrayectoriaDelPlanView } from "@/components/periodization/trayectoria-del-plan";
import { MethodologyCompliancePanel } from "@/components/periodization/methodology-compliance-panel";
import { PeriodizationProposalsPanel } from "@/components/periodization/periodization-proposals-panel";
import { MasDelPlan } from "@/components/periodization/mas-del-plan";
import { CsvExportButton, ZwoExportButton } from "@/components/export/export-buttons";
import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { BotonTraer } from "@/components/intervals/traer-al-momento";
import {
  antesDeDeshacerCreacionDelAtletaAction,
  crearPlanDelAtletaAction,
  deshacerCreacionDelAtletaAction,
  guardarBloquesDelAtletaAction,
  vistaPreviaDeBloquesDelAtletaAction,
  vistaPreviaDeCreacionAction,
} from "@/app/(app)/periodization/temporada-actions";
import { guardarMiniSemanaAction, usarLaSemanaTipoDeLaTemporadaAction } from "@/app/(app)/periodization/mini-semana-actions";
import { asegurarSemanasAction } from "@/app/(app)/periodization/semanas-actions";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * `/athletes/[id]/temporada` — LA TEMPORADA de UN ATLETA: el mismo mapa que el
 * del grupo (`/athletes/grupos/[id]?tab=temporada`), con él solo en «CTL de».
 * Es el sitio de sus planes desde el 15-oct-2026 (no hay pantalla de plan
 * aparte: `/periodization/[id]` redirige aquí, vía `rutaDelPlan`). Los datos
 * salen de `leerMapaDelAtleta`
 * (lib/periodization/mapa-temporada/fuente-del-atleta-queries.ts) y la
 * escritura está en `app/(app)/periodization/temporada-actions.ts`.
 *
 * Sin plan (o con `?nuevo=1`) abre un BORRADOR: nada se escribe hasta «Crear
 * el plan». Con plan, abre el suyo (el vigente, el más reciente, o
 * `?plan=<id>`) para cambiar sus bloques con vista previa y deshacer, y debajo
 * de la tabla un MES (sus semanas apiladas, como el calendario de TP; el de
 * `?mes=YYYY-MM`, o el de la semana de `?semana=<lunes>`, o el de hoy), con
 * sus días y sus entrenos editables (`leerSemanasDelAtleta`,
 * `components/periodization/mapa-temporada/mapa-del-atleta.tsx`).
 * LA TEMPORADA SIN COSTURA: las temporadas vecinas del abierto (la de justo
 * antes y la de justo después, `contenedoresVecinos`) se leen
 * (`leerTemporadasVecinas`) y la tabla las pinta seguidas en solo lectura; y
 * las semanas suyas que caen en el mes abierto (`contenedoresQueTocanElMes`:
 * noviembre abre con la del 26-oct) se leen enteras y se pintan con su plan.
 * Encima, si las hay, las propuestas de IA pendientes del plan (las del
 * servidor MCP y las de «Generar semanas con IA»).
 *
 * «Mapa · Foto»: con un plan guardado, `?vista=foto&plan=<id>` enseña en su
 * lugar la Foto de ese plan en SOLO LECTURA (`cargarFotoDelPlan` +
 * `FotoDelPlanSoloLectura`) y debajo sus progresiones y su cumplimiento
 * (`cargarAnalisisDelPlan`): es lo que abre tocar al atleta en la tabla del
 * equipo (`/athletes?vista=temporada`). La vista va en la URL
 * (`vista-del-atleta.ts`) y cada lado solo lee lo suyo.
 *
 * Es una pestaña de la ficha (24-oct-2026): la cabecera del atleta y las
 * pestañas son del layout (`../layout.tsx`), así que aquí no hay título ni
 * «volver». Encima, con una temporada abierta, «Mapa · Foto», «Más» (las
 * funciones en reserva que el entrenador haya encendido,
 * `lib/periodization/reserva-del-plan.ts`) y, discretas, exportarla (.zwo
 * para TrainingPeaks y la hoja CSV).
 * El plan es un contenedor invisible (23-oct-2026): ni su nombre ni «plan
 * nuevo» salen aquí.
 */
export default async function TemporadaDelAtletaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ plan?: string; nuevo?: string; vista?: string; semana?: string; mes?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const { plan, nuevo, vista: vistaPedida, semana: semanaPedida, mes: mesPedido } = await searchParams;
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
  // El mes abierto debajo del mapa (`?mes=`, o el de la semana pedida
  // —`?semana=<lunes>`, si es del plan, que además se resalta—, o el de hoy):
  // sus semanas son las ÚNICAS que se leen enteras. La misma cuenta que hace
  // el mapa para saber qué mes enseña.
  const apertura =
    planAbierto && leido.estado === "ok"
      ? aperturaDelMes({
          plan: planAbierto,
          hoy: leido.hoy,
          semana: planAbierto.guardado.semanas.some((s) => s.lunes === semanaPedida) ? semanaPedida! : null,
          mes: mesPedido,
        })
      : null;
  // Las temporadas vecinas del abierto (solo en el mapa): su estructura y, si tocan el mes, sus semanas.
  const vecinos = planAbierto && vista === "mapa" && leido.estado === "ok" ? contenedoresVecinos(planAbierto, leido.otrosPlanes) : [];
  const [semanas, foto, analisis, propuestas, reserva, miniSemanas, loVecino, ficha] = await Promise.all([
    // El mes abierto, debajo del mapa (no en la Foto).
    planAbierto && apertura && vista === "mapa" && leido.estado === "ok"
      ? leerSemanasDelAtleta(planAbierto, { id, niveles: leido.atleta.niveles }, apertura.mes)
      : null,
    // El mapa ya está leído: la Foto saca de él su forma y lo puesto.
    planAbierto && vista === "foto" ? cargarFotoDelPlan(planAbierto.id, { mapa: leido }) : null,
    // Sus progresiones, con el plan y sus asignaciones del mapa (no se releen).
    planAbierto && vista === "foto" ? cargarAnalisisDelPlan(leido) : null,
    planAbierto && vista === "mapa" ? fetchPendingProposalsByPeriodization(planAbierto.id) : [],
    planAbierto ? leerFuncionesEnReserva() : null,
    // La mini semana de cada bloque, bajo la tabla al tocar el bloque (19-oct-2026).
    planAbierto && vista === "mapa" ? leerMiniSemanasDelPlan(supabase, planAbierto.id) : null,
    leerTemporadasVecinas(supabase, vecinos).then(async (r) => ({
      ...r,
      semanas:
        apertura && leido.estado === "ok"
          ? await Promise.all(
              contenedoresQueTocanElMes(r.vecinas, apertura.mes).map((v) =>
                leerSemanasDelAtleta(v, { id, niveles: leido.atleta.niveles }, apertura.mes),
              ),
            )
          : [],
    })),
    // La misma lectura que la cabecera de la ficha (memoizada por petición): ¿está emparejado?
    planAbierto ? fetchAthleteById(id) : null,
  ]);
  const emparejado = Boolean(ficha?.intervals_icu_athlete_id?.trim());
  const mas = planAbierto && reserva ? entradasDelMas(reserva.visibles, id, planAbierto.id) : [];

  return (
    <div className="flex flex-col gap-3">
      {leido.estado === "ok" && ((leido.plan && esNuevo) || planAbierto) ? (
        <div className="flex flex-wrap items-center gap-2">
          {planAbierto ? (
            <ConmutadorDeEnlaces
              opciones={(["mapa", "foto"] as const).map((v) => ({
                clave: v,
                etiqueta: v === "mapa" ? "Mapa" : "Foto",
                href: hrefDeVistaDelAtleta(id, planAbierto.id, v),
                actual: vista === v,
                ayuda: v === "foto" ? "temporada-foto" : "temporada-mapa",
              }))}
            />
          ) : null}
          <div className="ml-auto flex flex-wrap gap-2">
            {/* La temporada es continua (23-oct-2026): ni «plan nuevo» ni la
                lista de planes; el mapa pasa de un contenedor a otro al
                cambiar de mes. Solo desde `?nuevo=1` (sin enlace) se vuelve. */}
            {leido.plan && esNuevo ? (
              <Button variant="outline" className="min-h-11" render={<Link href={`${ruta}?plan=${leido.plan.id}`} />}>
                Volver a la temporada
              </Button>
            ) : null}
            {planAbierto ? (
              <>
                {/* Lo entrenado, de intervals.icu, sin esperar al cron. */}
                {emparejado ? <BotonTraer athleteId={id} /> : null}
                <MasDelPlan entradas={mas} />
                <ZwoExportButton
                  type="periodization"
                  periodizationId={planAbierto.id}
                  label=".zwo"
                  variant="ghost"
                  size="default"
                  className="min-h-11"
                />
                <CsvExportButton
                  type="periodization"
                  periodizationId={planAbierto.id}
                  label="CSV"
                  variant="ghost"
                  size="default"
                  className="min-h-11"
                />
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      {leido.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el mapa del atleta</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({leido.mensaje})</p>
        </div>
      ) : foto ? (
        <>
          <div data-ayuda="foto-tabla">
            <FotoDelPlanSoloLectura leida={foto} />
          </div>
          {analisis?.estado === "error" ? (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
              <p className="font-medium text-destructive">No se pudieron leer las progresiones del plan</p>
              <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({analisis.mensaje})</p>
            </div>
          ) : analisis?.estado === "ok" ? (
            <>
              <TrayectoriaDelPlanView trayectoria={analisis.trayectoria} />
              {analisis.cumplimiento && analisis.cumplimiento.length > 0 ? (
                <section aria-labelledby="cumplimiento-heading" className="flex flex-col gap-2">
                  <h2
                    id="cumplimiento-heading"
                    className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
                  >
                    Cumplimiento de zonas · % del plan
                  </h2>
                  {analisis.cumplimiento.map((s) => (
                    <MethodologyCompliancePanel
                      key={s.microcycleId}
                      microcycleId={s.microcycleId}
                      microcycleLabel={s.etiqueta}
                      compliance={s.compliance}
                      sessionTypeCounts={s.tiposDeSesion}
                    />
                  ))}
                </section>
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          {propuestas.length > 0 ? <PeriodizationProposalsPanel proposals={propuestas} /> : null}
          <MapaDelAtleta
            key={esNuevo ? "nuevo" : (leido.plan?.id ?? "nuevo")}
            mapa={{
              datos: {
                ...datosDelMapaDelAtleta(leido),
                avisosDeLectura: [...leido.avisosDeLectura, ...loVecino.avisos],
                temporadasVecinas: loVecino.vecinas,
                miniSemanas,
                contenedores: leido.plan
                  ? [leido.plan, ...leido.otrosPlanes].map((p) => ({ id: p.id, inicio: p.inicio, fin: p.fin }))
                  : [],
              },
              acciones: accionesDelAtleta(id),
              nuevo: esNuevo,
              ruta,
              claveBorradorLocal: `mapa-temporada:atleta:${id}:borrador-nuevo`,
              notaDeVistaPrevia: null,
              apertura,
            }}
            semanas={semanas}
            vecinas={loVecino.semanas}
            athleteId={id}
          />
        </>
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
    miniSemana: { guardar: guardarMiniSemanaAction, usarLaDeLaTemporada: usarLaSemanaTipoDeLaTemporadaAction },
    asegurarSemanas: asegurarSemanasAction.bind(null, { tipo: "atleta", id: athleteId }),
  };
}
