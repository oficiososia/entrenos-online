import { notFound } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Activity,
  BarChart3,
  LineChart,
  ListTree,
} from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { Badge } from "@/components/ui/badge";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { AthleteAnalysisTabs } from "@/app/(app)/athletes/[id]/athlete-detail-tabs";
import { fetchAthleteById } from "@/lib/athletes/queries";
import {
  getAthletePmcCompleto,
  getAthleteThresholds,
} from "@/lib/strava/metrics-sql";
import { CTL_WARMUP_DAYS, PMC_ARRANQUE_DIAS } from "@/lib/strava/metrics";
import { fitPowerDurationModel } from "@/lib/strava/power-duration";
import { PmcChart } from "@/components/strava/pmc-chart";
import { PmcPorDisciplina } from "@/components/athletes/pmc-por-disciplina";
import { PmcTssPanel } from "@/components/athletes/pmc-tss-panel";
import { ProyeccionAtpCard } from "@/components/athletes/proyeccion-atp-card";
import { anclaDe, formaDeHoyDeLaSerie } from "@/lib/periodization/ctl-de-hoy";
import { leerPrevisionDelPmc } from "@/lib/periodization/prevision-del-pmc-queries";
import { pmcRangoDelCompleto } from "@/lib/planning/pmc-rango";
import { fetchProyeccionAtp } from "@/lib/planning/fetch-proyeccion-atp";
import { fetchAssignmentsParaTss } from "@/app/(app)/athletes/[id]/pmc-actions";
import {
  fetchAthleteAssignmentsRange,
  fetchAthleteRecentActivities,
  fetchAssignmentsByIds,
  fetchAthleteZonesAggregate,
  fetchAthleteMmp,
  fetchAthleteBestEfforts,
} from "@/lib/strava/coach-queries";
import { ComplianceCalendar } from "@/components/strava/compliance-calendar";
import { ActivitiesTable } from "@/components/strava/activities-table";
import { ZonesAggregateChart } from "@/components/strava/zones-aggregate-chart";
import { CurvaDePotenciaDelPeriodo } from "@/components/strava/curva-de-potencia";
import { SelectorPeriodoCurva } from "@/components/strava/selector-periodo-curva";
import { ConmutadorDeAgrupacion, TablaVolumenes } from "@/components/strava/tabla-volumenes";
import { conservarAlComparar, leerAgrupacion } from "@/lib/strava/volumenes";
import { leerVolumenes } from "@/lib/strava/volumenes-queries";
import { PaceCurveChart } from "@/components/strava/pace-curve-chart";
import { PowerDurationCurve } from "@/components/strava/power-duration-curve";
import { computeVerdict, type Verdict } from "@/lib/strava/match";
import { sportToDiscipline } from "@/lib/strava/discipline";
import {
  leerPeriodoCurva,
  rangoDelPreset,
  textoDelPeriodo,
  urlPideLaCurva,
} from "@/lib/strava/periodo-curva";

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Días de plan que proyecta hacia delante «Global con proyección». */
const PROYECCION_DIAS = 60;

export default async function AthleteAnalysisPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();

  const athlete = await fetchAthleteById(id);
  if (!athlete) notFound();

  const fromIso = isoDaysAgo(8 * 7); // last 8 weeks
  const toIso = todayIso();
  // El PMC por disciplina mira 90 días: CTL tiene tau=42 d y con 8 semanas
  // la serie todavía está calentando.
  const pmcFromIso = isoDaysAgo(90);

  // EL PERIODO de la pestaña «Carga» vive en la URL (`?curva=…`, el nombre se
  // quedó de cuando solo lo seguía la curva): lo siguen la tabla de volúmenes
  // y la curva de potencia. El modelo Monod-Scherrer NO lo sigue: es el estado
  // de forma de AHORA y se compara con su FTP actual, así que se ajusta siempre
  // sobre los últimos 90 días (mezclar un 5 min de hace tres años con un 20 min
  // de ayer daría un modelo de nadie). Las zonas y las mejores marcas tampoco:
  // tienen su ventana fija en el título.
  const periodoCurva = leerPeriodoCurva(sp, toIso);
  const agrupacion = leerAgrupacion(sp, periodoCurva);
  const rangoModelo = rangoDelPreset("90d", toIso);
  const curvaEsLaDelModelo =
    periodoCurva.desde === rangoModelo.desde && periodoCurva.hasta === rangoModelo.hasta;

  // EL PMC, UNA vez para toda la página: las cuatro series, la previsión, su
  // ancla y la proyección ATP salen de este cálculo (antes se leía y calculaba
  // cuatro veces). `null` = la carga no se pudo leer: cada panel lo dice.
  const pmcCompletoPromise = getAthletePmcCompleto(supabase, id);

  const [
    assignments,
    pmc,
    recentActivities,
    hrZones30,
    powerZones30,
    curva,
    curva90,
    bestEfforts,
    thresholds,
    pmcPorDisciplina,
    assignmentsTss,
    proyeccionAtp,
    volumenes,
  ] = await Promise.all([
    fetchAthleteAssignmentsRange(id, fromIso, toIso),
    // Se pintan `CTL_WARMUP_DAYS` días; el cálculo arranca siempre en
    // `PMC_ARRANQUE_DIAS` (ver `lib/strava/metrics.ts`), pinte lo que pinte.
    // La previsión proyecta con la carga del plan —la misma de la Foto y el
    // mapa— y lo puesto en cualquier plan después (`leerPrevisionDelPmc`).
    pmcCompletoPromise.then((pmcCompleto) =>
      leerPrevisionDelPmc(supabase, id, {
        pmc: pmcCompleto,
        hoy: toIso,
        diasReales: CTL_WARMUP_DAYS,
        diasPrevistos: PROYECCION_DIAS,
      }),
    ),
    fetchAthleteRecentActivities(id, 30),
    fetchAthleteZonesAggregate(supabase, id, 30, "hr", "all"),
    fetchAthleteZonesAggregate(supabase, id, 30, "power", "ciclismo"),
    fetchAthleteMmp(supabase, id, periodoCurva),
    curvaEsLaDelModelo
      ? null
      : fetchAthleteMmp(supabase, id, { ...rangoModelo, anterior: null }),
    fetchAthleteBestEfforts(supabase, id, 90),
    getAthleteThresholds(supabase, id),
    pmcCompletoPromise.then((pmcCompleto) => (pmcCompleto ? pmcRangoDelCompleto(pmcCompleto, pmcFromIso, toIso) : null)),
    fetchAssignmentsParaTss({
      athleteId: id,
      fromDate: pmcFromIso,
      toDate: toIso,
    }),
    // El CTL de partida, de la misma serie y con la misma compuerta. Una
    // lectura fallida es un error dicho, no un «sin CTL».
    pmcCompletoPromise.then((pmcCompleto) => {
      const hoy = formaDeHoyDeLaSerie(pmcCompleto);
      return hoy.estado === "error"
        ? ({ estado: "error", mensaje: hoy.mensaje } as const)
        : fetchProyeccionAtp(supabase, id, toIso, anclaDe(hoy)?.ctl ?? null);
    }),
    leerVolumenes(supabase, id, periodoCurva, agrupacion, toIso),
  ]);
  const pmcPoints = pmc.historical;
  const pmcForecast = pmc.forecast;
  const curvaModelo = curva90 ?? curva;
  const pdcModel = curvaModelo.ok ? fitPowerDurationModel(curvaModelo.actual.puntos) : null;

  // Build assignment lookup for the activities table.
  const linkedIds = Array.from(
    new Set(
      recentActivities
        .map((a) => a.matched_assignment_id)
        .filter((x): x is string => !!x),
    ),
  );
  const assignmentsMap = await fetchAssignmentsByIds(linkedIds);
  const assignmentsById: Record<
    string,
    { title: string; scheduled_date: string }
  > = {};
  for (const [k, v] of assignmentsMap.entries()) assignmentsById[k] = v;

  // Per-activity verdicts (we need the matching assignment structure for each).
  // We already have those in `assignments` for the same window. Build a small
  // index by assignment.id → { structure, discipline }.
  const planByAssignmentId = new Map<
    string,
    { structure: import("@/lib/workouts/structure").WorkoutStructure | null;
      discipline: import("@/lib/workouts/stringify").DisciplineCode | null }
  >();
  for (const a of assignments) {
    planByAssignmentId.set(a.id, {
      structure: a.structure,
      discipline: a.discipline_code,
    });
  }

  const verdicts: Record<string, Verdict | null> = {};
  for (const a of recentActivities) {
    if (!a.matched_assignment_id) {
      verdicts[a.id] = null;
      continue;
    }
    const plan = planByAssignmentId.get(a.matched_assignment_id);
    if (!plan) {
      verdicts[a.id] = null;
      continue;
    }
    verdicts[a.id] = computeVerdict({
      expectedStructure: plan.structure,
      expectedDiscipline: plan.discipline,
      actualDiscipline: sportToDiscipline(a.sport_type),
      hrZoneBuckets: a.hr_zone_buckets ?? null,
      actualMovingTime: a.moving_time_s,
    });
  }

  const fullName = `${athlete.first_name} ${athlete.last_name}`.trim();

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-4 py-3 sm:px-6">
      {/* Misma cabecera y mismas pestañas que la ficha (`/athletes/[id]`), con
          «Análisis y carga» marcada: se lee como parte de la ficha. */}
      <AthleteAnalysisTabs
        athleteId={id}
        header={
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon-sm"
              render={<Link href="/athletes" />}
              aria-label="Volver a atletas"
              title="Volver a atletas"
              className={`-ml-1.5 shrink-0 ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
            >
              <ArrowLeft aria-hidden="true" />
              <TouchLabel>Atletas</TouchLabel>
            </Button>
            <AthleteAvatar
              firstName={athlete.first_name}
              lastName={athlete.last_name}
              photoUrl={athlete.photo_url}
              size="md"
            />
            <div className="flex min-w-0 flex-col">
              <h1 className="truncate text-lg leading-tight font-semibold tracking-tight text-foreground">
                {fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                {athlete.email ? (
                  <span className="truncate">{athlete.email}</span>
                ) : null}
                {athlete.is_active ? (
                  <Badge variant="secondary">Activo</Badge>
                ) : (
                  <Badge variant="outline">Inactivo</Badge>
                )}
              </div>
            </div>
          </div>
        }
      />

      {/* Un enlace con el periodo de «Carga» (`?curva=…`) abre en «Carga». */}
      <Tabs defaultValue={urlPideLaCurva(sp) ? "carga" : "calendar"} className="w-full">
        <TabsList>
          <TabsTrigger value="calendar">
            <Activity aria-hidden="true" className="size-4" />
            Calendario
          </TabsTrigger>
          <TabsTrigger value="pmc">
            <LineChart aria-hidden="true" className="size-4" />
            PMC
          </TabsTrigger>
          <TabsTrigger value="activities">
            <ListTree aria-hidden="true" className="size-4" />
            Actividades
          </TabsTrigger>
          <TabsTrigger value="carga">
            <BarChart3 aria-hidden="true" className="size-4" />
            Carga
          </TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Calendario de cumplimiento</CardTitle>
              <CardDescription>
                Últimas 8 semanas. Cada celda muestra el entreno asignado, la
                actividad real y el veredicto.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ComplianceCalendar
                assignments={assignments}
                fromIso={fromIso}
                toIso={toIso}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pmc" className="space-y-4 pt-4">
          {/*
            Dos vistas que NO son la misma y por eso conviven:

            · «Por disciplina» contesta la pregunta del triatleta —«¿cansado
              DE QUÉ?»— con cuatro series independientes. Es la vista
              principal.
            · «Global con proyección» proyecta a futuro contra el plan.
            Las dos salen del MISMO cálculo al vuelo (`getAthletePmcCompleto`,
            `lib/strava/metrics-sql.ts`: misma carga, misma EWMA, mismo
            arranque), así que su CTL de hoy es el mismo número —y el mismo
            que ven el motor y la app del atleta—.
          */}
          {/*
            LA PREGUNTA QUE EL ENTRENADOR SE HACE CADA VEZ QUE MONTA UN PLAN, y
            que hasta hoy no se podía tener en la app: «está en CTL 15, la
            carrera es en 16 semanas y quiere llegar a 60 — ¿cuánto TSS por
            semana, y esa rampa es segura?». Es el ATP de TrainingPeaks.

            VA AQUÍ Y NO EN `/periodization/nueva` por dónde está el DATO. Esta
            pestaña es el único sitio donde el CTL de partida se ve junto a la
            prueba que lo sostiene (los 90 días de serie, los días con carga de
            cada disciplina): la respuesta y su evidencia en el mismo viewport.
            En el alta de plan el atleta ni siquiera está elegido cuando la
            página renderiza —lo pone un desplegable de cliente—, así que allí
            el CTL sería un número suelto sin su serie al lado. Una proyección
            vale lo que vale la procedencia visible de su punto de partida.

            El cálculo vive en `lib/planning/proyeccion-atp.ts`, PURO y sin BD,
            para que el alta de plan pueda consumirlo mañana sin duplicar una
            sola cuenta.
          */}
          <Card>
            <CardHeader>
              <CardTitle>Qué pide su próxima carrera</CardTitle>
              <CardDescription>
                Cuánto TSS por semana hace falta para llegar en forma, si esa
                subida es segura, y cómo se reparten las semanas hasta el día.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProyeccionAtpCard datos={proyeccionAtp} athleteId={id} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Carga por disciplina</CardTitle>
              <CardDescription>
                Cuatro series independientes (natación, ciclismo, carrera y
                global), calculadas al abrir la pantalla con el TSS de sus actividades y
                las correcciones a mano del entrenador. Es el mismo CTL que la
                gráfica global de abajo y que la app del atleta.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PmcPorDisciplina pmc={pmcPorDisciplina} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Global con proyección</CardTitle>
              <CardDescription>
                CTL (forma, τ=42 d), ATL (fatiga, τ=7 d) y TSB de los últimos{" "}
                {CTL_WARMUP_DAYS} días, con proyección a {PROYECCION_DIAS} días
                vista según el plan. La media exponencial arranca siempre{" "}
                {PMC_ARRANQUE_DIAS} días atrás —el CTL no tiene ventana, el 42
                es su tau—, así que la cifra de hoy no depende de cuánto se
                pinte.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {/* Lo que la previsión no pudo leer, dicho: nunca una línea
                  vacía ni otra carga en silencio. */}
              {pmc.estado === "error" ? (
                <p role="alert" className="mb-2 text-sm text-destructive">
                  Previsión no disponible: {pmc.mensaje}
                </p>
              ) : pmc.estado === "sin_ancla" ? (
                <p className="mb-2 text-sm text-muted-foreground">Sin previsión: CTL de partida desconocido.</p>
              ) : null}
              {pmc.avisos.length > 0 ? (
                <p role="alert" className="mb-2 text-sm text-amber-700 dark:text-amber-400">
                  Previsión a medias: {pmc.avisos.join(" · ")}
                </p>
              ) : null}
              <PmcChart
                points={pmcPoints}
                forecast={pmcForecast}
                variant="full"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>TSS real</CardTitle>
              <CardDescription>
                Corrige a mano el TSS de una sesión cuando lo medido no cuadra.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PmcTssPanel
                fromDate={pmcFromIso}
                toDate={toIso}
                assignments={assignmentsTss}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activities" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Últimas 30 actividades</CardTitle>
              <CardDescription>
                TSS, IF y emparejamiento con la planificación.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActivitiesTable
                athleteId={id}
                activities={recentActivities}
                assignmentsById={assignmentsById}
                verdicts={verdicts}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="carga" className="pt-4 space-y-4">
          {/* UN periodo para la pestaña: lo siguen la tabla de volúmenes y la
              curva de potencia (las tarjetas con ventana fija la dicen en su
              título). */}
          <SelectorPeriodoCurva
            base={`/athletes/${id}/analysis`}
            periodo={periodoCurva}
            hoy={toIso}
            conservarAlComparar={conservarAlComparar(sp)}
          />

          <Card>
            <CardHeader>
              <CardTitle>Volúmenes</CardTitle>
              <CardAction>
                <ConmutadorDeAgrupacion
                  base={`/athletes/${id}/analysis`}
                  periodo={periodoCurva}
                  agrupacion={agrupacion}
                />
              </CardAction>
            </CardHeader>
            <CardContent>
              <TablaVolumenes lectura={volumenes} />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Tiempo en zonas — FC (30 días)</CardTitle>
                <CardDescription>
                  Distribución agregada por zonas de frecuencia cardiaca de
                  todas las disciplinas en los últimos 30 días.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {hrZones30.activitiesIncluded === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Sin datos de zonas de FC en los últimos 30 días.
                  </p>
                ) : (
                  <>
                    <ZonesAggregateChart data={hrZones30} metric="hr" />
                    <p className="text-muted-foreground mt-3 text-xs">
                      Calculado sobre {hrZones30.activitiesIncluded}{" "}
                      {hrZones30.activitiesIncluded === 1
                        ? "actividad"
                        : "actividades"}
                      .
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Tiempo en zonas — Potencia ciclismo (30 días)</CardTitle>
                <CardDescription>
                  Distribución por zonas de potencia en las salidas de
                  ciclismo de los últimos 30 días.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {powerZones30.activitiesIncluded === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Sin datos de zonas de potencia (ciclismo) en los últimos
                    30 días.
                  </p>
                ) : (
                  <>
                    <ZonesAggregateChart data={powerZones30} metric="power" />
                    <p className="text-muted-foreground mt-3 text-xs">
                      Calculado sobre {powerZones30.activitiesIncluded}{" "}
                      {powerZones30.activitiesIncluded === 1
                        ? "actividad"
                        : "actividades"}
                      .
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>
                Curva de potencia ·{" "}
                {textoDelPeriodo(periodoCurva, curva.ok ? curva.actual.primera : null)}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CurvaDePotenciaDelPeriodo
                lectura={curva}
                rangoAnterior={periodoCurva.anterior}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Modelo de potencia (Monod-Scherrer, 90 días)</CardTitle>
              <CardDescription>
                Potencia crítica (CP), W&apos; y mFTP modelados a partir de los
                esfuerzos de 2–20 min.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {curvaModelo.ok ? (
                <PowerDurationCurve
                  mmp={curvaModelo.actual.puntos}
                  model={pdcModel}
                  currentFtp={thresholds.ftpWatts}
                />
              ) : (
                <p role="alert" className="text-sm text-destructive">
                  No se pudieron leer las salidas: {curvaModelo.error}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Mejores marcas — Carrera (90 días)</CardTitle>
              <CardDescription>
                Mejor tiempo por distancia agregando todas las actividades de
                carrera del periodo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PaceCurveChart efforts={bestEfforts} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
