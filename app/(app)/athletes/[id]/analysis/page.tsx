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
import { fetchAthleteById } from "@/lib/athletes/queries";
import {
  getAthletePmcForecast,
  getAthleteThresholds,
} from "@/lib/strava/metrics-sql";
import { CTL_WARMUP_DAYS } from "@/lib/strava/metrics";
import { fitPowerDurationModel } from "@/lib/strava/power-duration";
import { PmcChart } from "@/components/strava/pmc-chart";
import { PmcPorDisciplina } from "@/components/athletes/pmc-por-disciplina";
import { PmcTssPanel } from "@/components/athletes/pmc-tss-panel";
import { ProyeccionAtpCard } from "@/components/athletes/proyeccion-atp-card";
import { fetchProyeccionAtp } from "@/lib/planning/fetch-proyeccion-atp";
import {
  fetchPmcRange,
  fetchAssignmentsParaTss,
} from "@/app/(app)/athletes/[id]/pmc-actions";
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
import { MmpCurveChart } from "@/components/strava/mmp-curve-chart";
import { PaceCurveChart } from "@/components/strava/pace-curve-chart";
import { PowerDurationCurve } from "@/components/strava/power-duration-curve";
import { computeVerdict, type Verdict } from "@/lib/strava/match";
import { sportToDiscipline } from "@/lib/strava/discipline";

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
}: {
  params: Promise<{ id: string }>;
}) {
  await requireUser();
  const { id } = await params;
  const supabase = await createClient();

  const athlete = await fetchAthleteById(id);
  if (!athlete) notFound();

  const fromIso = isoDaysAgo(8 * 7); // last 8 weeks
  const toIso = todayIso();
  // El PMC por disciplina mira 90 días: CTL tiene tau=42 d y con 8 semanas
  // la serie todavía está calentando.
  const pmcFromIso = isoDaysAgo(90);

  const [
    assignments,
    pmc,
    recentActivities,
    hrZones30,
    powerZones30,
    mmp,
    bestEfforts,
    thresholds,
    pmcPorDisciplina,
    assignmentsTss,
    proyeccionAtp,
  ] = await Promise.all([
    fetchAthleteAssignmentsRange(id, fromIso, toIso),
    // `CTL_WARMUP_DAYS` y no 60: con 60 días la EWMA todavía está caliente-
    // ándose y este panel enseñaba **10,6** del mismo atleta que el de al lado
    // pone en 15,8 — y cuyo CTL, ya convergido, vale 19,9. El rótulo, además,
    // decía «los últimos 90 días» mientras el código pedía 60. Ver la nota de
    // `CTL_WARMUP_DAYS` en `lib/strava/metrics.ts` para la medición.
    getAthletePmcForecast(supabase, id, CTL_WARMUP_DAYS, PROYECCION_DIAS),
    fetchAthleteRecentActivities(id, 30),
    fetchAthleteZonesAggregate(supabase, id, 30, "hr", "all"),
    fetchAthleteZonesAggregate(supabase, id, 30, "power", "ciclismo"),
    fetchAthleteMmp(supabase, id, 90),
    fetchAthleteBestEfforts(supabase, id, 90),
    getAthleteThresholds(supabase, id),
    fetchPmcRange({ athleteId: id, fromDate: pmcFromIso, toDate: toIso }),
    fetchAssignmentsParaTss({
      athleteId: id,
      fromDate: pmcFromIso,
      toDate: toIso,
    }),
    fetchProyeccionAtp(supabase, id, toIso),
  ]);
  const pmcPoints = pmc.historical;
  const pmcForecast = pmc.forecast;
  const pdcModel = fitPowerDurationModel(mmp.current);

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

  const verdicts: Record<number, Verdict | null> = {};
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
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Migaja del header: esta ruta anida bajo /athletes/[id] — el nombre
          del atleta (migaja ancestra) lo registra
          app/(app)/athletes/[id]/layout.tsx para toda la subruta; "Análisis"
          (la propia) ya tiene label fijo en ROUTE_LABELS. */}

      <div>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href={`/athletes/${id}`} />}
          className="-ml-2"
        >
          <ArrowLeft aria-hidden="true" />
          Volver al perfil de {athlete.first_name}
        </Button>
      </div>

      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Análisis — {fullName}
        </h1>
        <p className="text-sm text-muted-foreground">
          Calendario, carga (PMC) y actividades sincronizadas desde Strava.
        </p>
      </header>

      <Tabs defaultValue="calendar" className="w-full">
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

            · «Por disciplina» (motor `lib/planning/pmc.ts`) contesta la
              pregunta del triatleta —«¿cansado DE QUÉ?»— con cuatro series
              independientes. Es la vista principal.
            · «Global con proyección» (motor `lib/strava/metrics.ts`) es la
              única que proyecta a futuro contra el plan; el motor de cuatro
              series no sabe hacer forecast. Además `lib/strava/metrics.ts`
              tiene otros seis consumidores (roster, risk-signals,
              resolve-athlete-ctl, threshold-sync…), así que no se retira: se
              queda en lo único que sabe hacer y que el otro no.
          */}
          {/*
            LA PREGUNTA QUE EL ENTRENADOR SE HACE CADA VEZ QUE MONTA UN PLAN, y
            que hasta hoy no se podía tener en la app: «está en CTL 15, la
            carrera es en 16 semanas y quiere llegar a 60 — ¿cuánto TSS por
            semana, y esa rampa es segura?». Es el ATP de TrainingPeaks.

            VA AQUÍ Y NO EN `/periodization/nueva` por dónde está el DATO. Esta
            pestaña es el único sitio donde el CTL de partida se ve junto a la
            prueba que lo sostiene (los 90 días de serie, los días con carga de
            cada disciplina) y donde se recalcula: la respuesta y su evidencia
            en el mismo viewport. En el alta de plan el atleta ni siquiera está
            elegido cuando la página renderiza —lo pone un desplegable de
            cliente—, así que allí el CTL sería el número suelto de
            `athletes.current_ctl`, que es exactamente el que estuvo mal por un
            factor de 7,9 hasta el 2026-08-29. Una proyección vale lo que vale
            la procedencia visible de su punto de partida.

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
                global).{" "}
                <strong className="font-medium text-foreground">
                  Lee el PMC guardado
                </strong>{" "}
                (<code>athlete_performance_history</code>), no lo recalcula:
                sale del último «Recalcular PMC» de ahí abajo y lleva su fecha.
                Es la única vista que suma las correcciones a mano del
                entrenador al TSS medido en Strava — por eso su cifra puede no
                coincidir con la de «Global con proyección», que recalcula en
                vivo y sólo desde Strava.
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
                CTL (forma, τ=42 d), ATL (fatiga, τ=7 d) y TSB{" "}
                <strong className="font-medium text-foreground">
                  recalculados en vivo
                </strong>{" "}
                sobre los últimos {CTL_WARMUP_DAYS} días de Strava, con
                proyección a {PROYECCION_DIAS} días vista según el plan. Los{" "}
                {CTL_WARMUP_DAYS} días no son la ventana del CTL —el CTL no
                tiene ventana, el 42 es su tau— sino el arranque que necesita
                para dejar de valer de menos.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PmcChart
                points={pmcPoints}
                forecast={pmcForecast}
                variant="full"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recálculo y TSS real</CardTitle>
              <CardDescription>
                Reconstruye las cuatro series y corrige a mano el TSS de una
                sesión cuando lo medido no cuadra.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PmcTssPanel
                athleteId={id}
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
              <CardTitle>Curva de potencia (90 días)</CardTitle>
              <CardDescription>
                Mejor potencia media sostenida por duración. Comparación con el
                periodo anterior (90 días previos).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MmpCurveChart current={mmp.current} previous={mmp.previous} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Modelo de potencia (Monod-Scherrer)</CardTitle>
              <CardDescription>
                Potencia crítica (CP), W&apos; y mFTP modelados a partir de los
                esfuerzos de 2–20 min.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PowerDurationCurve
                mmp={mmp.current}
                model={pdcModel}
                currentFtp={thresholds.ftpWatts}
              />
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
