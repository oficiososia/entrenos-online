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
import { fitPowerDurationModel } from "@/lib/strava/power-duration";
import { PmcChart } from "@/components/strava/pmc-chart";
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
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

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

  const [
    assignments,
    pmc,
    recentActivities,
    hrZones30,
    powerZones30,
    mmp,
    bestEfforts,
    thresholds,
  ] = await Promise.all([
    fetchAthleteAssignmentsRange(id, fromIso, toIso),
    getAthletePmcForecast(supabase, id, 60, 60),
    fetchAthleteRecentActivities(id, 30),
    fetchAthleteZonesAggregate(supabase, id, 30, "hr", "all"),
    fetchAthleteZonesAggregate(supabase, id, 30, "power", "ciclismo"),
    fetchAthleteMmp(supabase, id, 90),
    fetchAthleteBestEfforts(supabase, id, 90),
    getAthleteThresholds(supabase, id),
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
      {/* Migaja del header: esta ruta anida bajo /athletes/[id], así que
          relabelizamos la migaja ANCESTRA (el uuid del atleta) — la propia
          ("analysis") ya tiene label fijo en ROUTE_LABELS. */}
      <SetBreadcrumbLabel label={fullName} href={`/athletes/${id}`} />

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

        <TabsContent value="pmc" className="pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Performance Management Chart</CardTitle>
              <CardDescription>
                CTL (forma, 42d), ATL (fatiga, 7d) y TSB sobre los últimos 90
                días, con proyección a 60 días vista en base al plan.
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
