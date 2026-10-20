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
import { PmcCompeticiones } from "@/components/strava/pmc-competiciones";
import { leerCargaAlrededorDeCarreras } from "@/lib/carreras/carga-alrededor-queries";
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
  fetchAthleteZonas,
  fetchAthletePicos,
} from "@/lib/strava/coach-queries";
import { ComplianceCalendar } from "@/components/strava/compliance-calendar";
import { ActivitiesTable } from "@/components/strava/activities-table";
import { ZonesAggregateChart } from "@/components/strava/zones-aggregate-chart";
import { PicosDePotencia } from "@/components/strava/picos-de-potencia";
import { PicosDeRitmo } from "@/components/strava/picos-de-ritmo";
import { SelectorPeriodoCurva } from "@/components/strava/selector-periodo-curva";
import { SelectorPeriodoPicos } from "@/components/strava/selector-periodo-picos";
import { BarrasSemanales } from "@/components/strava/barras-semanales";
import { barrasSemanales, periodoDeLasBarras } from "@/lib/strava/barras-semanales";
import { leerPeriodosDePicos, leyendaDePicos, NOMBRE_DE_PICOS, urlPideLosPicos } from "@/lib/strava/periodo-picos";
import { ConmutadorDeAgrupacion, TablaVolumenes } from "@/components/strava/tabla-volumenes";
import { conservarAlComparar, leerAgrupacion } from "@/lib/strava/volumenes";
import { leerVolumenes } from "@/lib/strava/volumenes-queries";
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
  // quedó de cuando lo seguía la curva): lo siguen la tabla de volúmenes y el
  // tiempo en zonas. Los PICOS (potencia de bici y ritmo de carrera) tienen
  // los suyos (`?picos=…&picosvs=…`): por defecto el mejor histórico y sin
  // comparar, como pidió el entrenador el 20-oct. El modelo Monod-Scherrer no
  // sigue a ninguno: es el estado de forma de AHORA y se compara con su FTP
  // actual, así que se ajusta siempre sobre los últimos 90 días (mezclar un
  // 5 min de hace tres años con un 20 min de ayer daría un modelo de nadie).
  // Las barras por semana miran siempre el último año (y lo planificado que
  // viene).
  const periodoCurva = leerPeriodoCurva(sp, toIso);
  const agrupacion = leerAgrupacion(sp, periodoCurva);
  const rangoModelo = rangoDelPreset("90d", toIso);
  const periodosPicos = leerPeriodosDePicos(sp, toIso);

  // EL PMC, UNA vez para toda la página: las cuatro series, la previsión, su
  // ancla y la proyección ATP salen de este cálculo (antes se leía y calculaba
  // cuatro veces). `null` = la carga no se pudo leer: cada panel lo dice.
  const pmcCompletoPromise = getAthletePmcCompleto(supabase, id);

  const [
    assignments,
    pmc,
    recentActivities,
    zonas,
    picos,
    thresholds,
    pmcPorDisciplina,
    assignmentsTss,
    proyeccionAtp,
    volumenes,
    volumenesDelAnio,
    cargaDeCarreras,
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
    // El tiempo en zonas sigue al periodo de la pestaña, como la tabla de volúmenes.
    fetchAthleteZonas(supabase, id, { desde: periodoCurva.desde, hasta: periodoCurva.hasta }),
    // UNA lectura para las dos curvas de picos (sus dos periodos) y el modelo.
    fetchAthletePicos(supabase, id, {
      principal: periodosPicos.principal,
      comparado: periodosPicos.comparado,
      modelo: rangoModelo,
    }),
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
    // Las barras por semana: la MISMA tabla de volúmenes, por semanas, del último año.
    leerVolumenes(supabase, id, periodoDeLasBarras(toIso), "semanas", toIso),
    // Sus carreras sobre la curva y la carga de cada periodo: la MISMA serie
    // del PMC (si alguna carrera es más vieja que lo que calienta el arranque
    // único, la serie arranca antes).
    pmcCompletoPromise.then((pmcCompleto) => leerCargaAlrededorDeCarreras(supabase, id, toIso, pmcCompleto)),
  ]);
  const pmcPoints = pmc.historical;
  const pmcForecast = pmc.forecast;
  const pdcModel = picos.ok ? fitPowerDurationModel(picos.modelo.puntos) : null;
  const nombresPicos = {
    principal: NOMBRE_DE_PICOS[periodosPicos.principal.preset].corto,
    comparado: periodosPicos.comparado ? NOMBRE_DE_PICOS[periodosPicos.comparado.preset].corto : null,
  };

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

      {/* Un enlace con el periodo de «Carga» (`?curva=…`) o de los picos (`?picos=…`) abre en «Carga». */}
      <Tabs defaultValue={urlPideLaCurva(sp) || urlPideLosPicos(sp) ? "carga" : "calendar"} className="w-full">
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
            </CardHeader>
            <CardContent>
              <ProyeccionAtpCard datos={proyeccionAtp} athleteId={id} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Carga por disciplina</CardTitle>
            </CardHeader>
            <CardContent>
              <PmcPorDisciplina pmc={pmcPorDisciplina} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Global con proyección</CardTitle>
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

          {!cargaDeCarreras.ok ? (
            <p role="alert" className="text-sm text-destructive">
              No se pudieron leer las carreras y su carga: {cargaDeCarreras.error}
            </p>
          ) : cargaDeCarreras.periodos.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Carreras</CardTitle>
              </CardHeader>
              <CardContent>
                <PmcCompeticiones puntos={cargaDeCarreras.puntos} periodos={cargaDeCarreras.periodos} />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>TSS real</CardTitle>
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
          {/* El periodo de la pestaña: lo siguen la tabla de volúmenes y el
              tiempo en zonas. Las barras por semana (el último año), los picos
              (su propio selector) y el modelo (90 días) tienen el suyo. */}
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

          {/* Las barras por semana del último año (la «Distance by Week» de TrainingPeaks). */}
          <Card>
            <CardContent>
              {volumenesDelAnio.ok ? (
                <BarrasSemanales datos={barrasSemanales(volumenesDelAnio.tabla, toIso)} />
              ) : (
                <p role="alert" className="text-sm text-destructive">
                  No se pudieron leer las sesiones del año: {volumenesDelAnio.error}
                </p>
              )}
            </CardContent>
          </Card>

          {!zonas.ok ? (
            <p role="alert" className="text-sm text-destructive">
              No se pudo leer el tiempo en zonas: {zonas.error}
            </p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {(
                [
                  { titulo: "Tiempo en zonas · FC", datos: zonas.fc, metrica: "hr" as const },
                  { titulo: "Tiempo en zonas · potencia bici", datos: zonas.potencia, metrica: "power" as const },
                ]
              ).map((t) => (
                <Card key={t.metrica}>
                  <CardHeader>
                    <CardTitle>
                      {t.titulo} · {textoDelPeriodo(periodoCurva, null)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {t.datos.activitiesIncluded === 0 ? (
                      <p className="text-muted-foreground text-sm">Sin sesiones con zonas en este periodo.</p>
                    ) : (
                      <ZonesAggregateChart data={t.datos} metric={t.metrica} />
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* LOS PICOS: sus propios periodos (por defecto el mejor histórico, sin comparar). */}
          <SelectorPeriodoPicos base={`/athletes/${id}/analysis`} sp={sp} periodos={periodosPicos} />
          {!picos.ok ? (
            <p role="alert" className="text-sm text-destructive">
              No se pudieron leer las sesiones: {picos.error}
            </p>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Picos de potencia · Bici</CardTitle>
                </CardHeader>
                <CardContent>
                  <PicosDePotencia
                    principal={picos.potencia.principal}
                    comparado={picos.potencia.comparado}
                    nombres={nombresPicos}
                    leyendas={{
                      principal: leyendaDePicos(periodosPicos.principal, picos.potencia.principal.primera),
                      comparado: periodosPicos.comparado
                        ? leyendaDePicos(periodosPicos.comparado, picos.potencia.comparado?.primera ?? null)
                        : null,
                    }}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Picos de ritmo · Carrera</CardTitle>
                </CardHeader>
                <CardContent>
                  <PicosDeRitmo
                    principal={picos.ritmo.principal}
                    comparado={picos.ritmo.comparado}
                    nombres={nombresPicos}
                    leyendas={{
                      principal: leyendaDePicos(periodosPicos.principal, picos.ritmo.principal.primera),
                      comparado: periodosPicos.comparado
                        ? leyendaDePicos(periodosPicos.comparado, picos.ritmo.comparado?.primera ?? null)
                        : null,
                    }}
                  />
                </CardContent>
              </Card>
            </>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Modelo de potencia (Monod-Scherrer, 90 días)</CardTitle>
            </CardHeader>
            <CardContent>
              {picos.ok ? (
                <PowerDurationCurve
                  mmp={picos.modelo.puntos}
                  model={pdcModel}
                  currentFtp={thresholds.ftpWatts}
                />
              ) : (
                <p role="alert" className="text-sm text-destructive">
                  No se pudieron leer las salidas: {picos.error}
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
