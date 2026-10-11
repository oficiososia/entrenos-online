import * as React from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LineChart } from "lucide-react";

import { requireUser } from "@/lib/auth";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { AthleteLevelsEditor } from "@/components/athletes/athlete-levels-editor";
import { createClient } from "@/lib/supabase/server";
import { fetchCoachAthletes } from "@/lib/periodization/queries";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import {
  AthleteThresholdsCard,
  type PhysiologySnapshot,
  type ThresholdDisciplineInput,
} from "@/components/athletes/athlete-thresholds-card";
import { AthleteThresholdProposalsCard } from "@/components/athletes/athlete-threshold-proposals-card";
import { AthleteZonesTable } from "@/components/athletes/athlete-zones-table";
import { AthleteEditCard } from "@/components/athletes/athlete-edit-card";
import { PeriodizationListCard } from "@/components/periodization/periodization-list-card";
import { AthleteGoalEventsCard } from "@/components/athletes/athlete-goal-events-card";
import { AthleteInjuriesCard } from "@/components/athletes/athlete-injuries-card";
import { AthleteEquipmentCard } from "@/components/athletes/athlete-equipment-card";
import { CoachNotesCard } from "@/components/athletes/coach-notes-card";
import { ConexionesIcuCard } from "@/components/intervals/conexiones-icu-card";
import { ReadErrorBanner } from "@/components/errores/read-error-banner";
import { fetchIcuLinkStatus } from "@/lib/intervals/queries";
import { altaOauthHecha } from "@/lib/intervals/oauth";
import { frasePorCadena } from "@/lib/intervals/platforms";
import { AthleteDetailTabs } from "./athlete-detail-tabs";
import {
  computeAgeYears,
  fetchAthleteById,
  fetchDisciplines,
  fetchLevelIdToN,
  fetchLevelThresholds,
} from "@/lib/athletes/queries";
import { fetchAthleteWithFieldOrigins } from "@/lib/athletes/field-actions";
import { fetchAthleteFicha } from "@/lib/athletes/injuries-queries";
import { fetchPeriodizationsByAthlete } from "@/lib/periodization/queries";
import { fetchGoalEventsByAthlete } from "@/lib/periodization/goal-events-queries";
import { getAthleteZones } from "@/lib/athletes/zones-queries";
import { fetchPendingThresholdProposals } from "@/lib/athletes/threshold-proposals-queries";
import { buildProposalNotices } from "@/lib/athletes/threshold-proposals";
import { formatCyclingPower, formatPace } from "@/lib/format";
import { CalendarRange } from "lucide-react";
import { isDisciplineCode } from "@/lib/workouts/codigos";

interface ProfilePageProps {
  params: Promise<{ id: string }>;
}


export default async function AthleteProfilePage({
  params,
}: ProfilePageProps) {
  const user = await requireUser();
  const { id } = await params;

  const [
    athlete,
    disciplines,
    levelIdToN,
    thresholds,
    periodizacionesRes,
    athleteZones,
    physiology,
    goalEvents,
    fieldOriginsResult,
    pendingProposals,
    ficha,
    icuLink,
  ] = await Promise.all([
    fetchAthleteById(id),
    fetchDisciplines(),
    fetchLevelIdToN(),
    fetchLevelThresholds(),
    fetchPeriodizationsByAthlete(id),
    getAthleteZones(id),
    /* UMBRALES DEL ATLETA. El `error` se tiraba al destructurar, así que un
       fallo de lectura dejaba los seis campos a `null` y la ficha decía «Sin
       estos valores no podemos calcular el TSS» — que es lo que se le dice a
       un atleta RECIÉN CREADO. Para uno que ya tiene sus umbrales medidos,
       eso no es un hueco: es la app diciéndole que su trabajo de calibración
       no existe, y encima proponiéndole rehacerlo.
       `maybeSingle()` ya devuelve `data: null` sin error cuando no hay fila
       —que ES la respuesta «todavía no tiene umbrales»—, así que un `error`
       aquí es siempre un fallo de verdad y se declara. */
    (async (): Promise<PhysiologySnapshot> => {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("athlete_physiology")
        .select(
          "ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m, updated_at",
        )
        .eq("athlete_id", id)
        .maybeSingle();
      if (error) console.error("[athlete_physiology]", error);
      return {
        ftp_watts: data?.ftp_watts ?? null,
        threshold_hr: data?.threshold_hr ?? null,
        max_hr: data?.max_hr ?? null,
        threshold_pace_s_per_km: data?.threshold_pace_s_per_km ?? null,
        css_swim_s_per_100m: data?.css_swim_s_per_100m ?? null,
        updated_at: data?.updated_at ?? null,
        readError: error != null,
      };
    })(),
    (async () => {
      const supabase = await createClient();
      return fetchGoalEventsByAthlete(supabase, id);
    })(),
    fetchAthleteWithFieldOrigins({ athleteId: id }),
    fetchPendingThresholdProposals(id),
    // Ficha deportiva (lesiones + material + experiencia). Consultas
    // SEPARADAS y fail-soft a propósito: si su migración todavía no está
    // aplicada, `available: false` y las cards pintan una pista — la ficha del
    // atleta nunca se cae por un dato accesorio.
    fetchAthleteFicha(id),
    // Estado del enlace con intervals.icu: se lee de NUESTRA base de datos (la
    // última foto guardada), nunca de su API. Pintar la ficha no puede depender
    // de que un servicio de terceros conteste, ni gastar su cuota diaria.
    fetchIcuLinkStatus(id),
  ]);

  const periodizations = periodizacionesRes.rows;
  const fieldOrigins = fieldOriginsResult?.field_origins ?? {};

  if (!athlete) {
    notFound();
  }

  const fullName = `${athlete.first_name} ${athlete.last_name}`.trim();
  const age = computeAgeYears(athlete.birthdate);

  // For each discipline → current level n (or null) and its threshold row.
  const physiologicalRows = disciplines.map((d) => {
    const currentN = athlete.levels[d.code];
    if (currentN == null) {
      return {
        discipline: d,
        levelN: null as number | null,
        thresholds: null,
      };
    }
    // Find the level_id matching this n
    let levelId: number | null = null;
    for (const [lid, n] of levelIdToN.entries()) {
      if (n === currentN) {
        levelId = lid;
        break;
      }
    }
    const row =
      levelId != null
        ? thresholds.find(
            (t) => t.discipline_id === d.id && t.level_id === levelId,
          ) ?? null
        : null;
    return {
      discipline: d,
      levelN: currentN,
      thresholds: row,
    };
  });

  // Disciplinas conocidas (las 3 con zonas), ordenadas por order_index.
  const knownDisciplines = disciplines.filter((d) => isDisciplineCode(d.code));

  // Umbrales actuales por discipline_id (vienen junto a las zonas calculadas).
  const zonesByDisciplineId = new Map(
    athleteZones.map((z) => [z.disciplineId, z]),
  );
  const thresholdInputs: ThresholdDisciplineInput[] = knownDisciplines.map(
    (d) => {
      const z = zonesByDisciplineId.get(d.id);
      return {
        disciplineId: d.id,
        code: d.code as DisciplineCode,
        thresholdPaceSeconds: z?.thresholdPaceSeconds ?? null,
        thresholdCyclingDecimal: z?.thresholdCyclingDecimal ?? null,
        updatedAt: z?.thresholdUpdatedAt ?? null,
      };
    },
  );
  const zonesDisciplines = knownDisciplines.map((d) => ({
    id: d.id,
    code: d.code as DisciplineCode,
    name: d.name,
  }));

  // Experiencia por disciplina: cuelga de `athlete_discipline_levels`, así que
  // solo es editable donde el atleta YA tiene nivel declarado (esa es la fila).
  // Se edita dentro de la ficha y se guarda con su «Guardar cambios».
  const experienceDisciplines = knownDisciplines.map((d) => ({
    disciplineId: d.id,
    code: d.code,
    name: d.name,
    years: ficha.yearsExperienceByDisciplineId.get(d.id) ?? null,
    hasLevel: athlete.levels[d.code] != null,
  }));

  // Propuestas de umbral del atleta (atleta→coach): las contrastamos con el
  // umbral canónico actual (mismas zonas que ya cargamos) para descartar las
  // redundantes y saber si el cambio sube o baja. Ver
  // `lib/athletes/threshold-proposals.ts`.
  const currentThresholdByDisciplineId = new Map(
    thresholdInputs.map((t) => [
      t.disciplineId,
      {
        thresholdPaceSeconds: t.thresholdPaceSeconds,
        thresholdCyclingDecimal: t.thresholdCyclingDecimal,
      },
    ]),
  );
  const proposalNotices = buildProposalNotices(
    pendingProposals,
    currentThresholdByDisciplineId,
  );

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Migaja del header: nombre del atleta — la registra
          app/(app)/athletes/[id]/layout.tsx para toda la subruta. */}

      {/* Back link */}
      <div>
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/athletes" />}
          className="-ml-2"
        >
          <ArrowLeft aria-hidden="true" />
          Volver a atletas
        </Button>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <AthleteAvatar
            firstName={athlete.first_name}
            lastName={athlete.last_name}
            size="lg"
            photoUrl={athlete.photo_url}
          />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {fullName}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {athlete.is_active ? (
                <Badge variant="secondary">Activo</Badge>
              ) : (
                <Badge variant="outline">Inactivo</Badge>
              )}
              {age != null ? (
                <span className="text-xs text-muted-foreground">
                  {age} años
                </span>
              ) : null}
              {athlete.email ? (
                <span className="text-xs text-muted-foreground">
                  · {athlete.email}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<Link href={`/athletes/${athlete.id}/analysis`} />}
          >
            <LineChart aria-hidden="true" />
            Análisis y carga
          </Button>
        </div>
      </div>

      <AthleteDetailTabs
        overviewContent={
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Ficha editable — sustituye al modal Y al bloque de solo
                lectura que repetía estos mismos datos. */}
              <AthleteEditCard
              athleteId={athlete.id}
              photoUrl={athlete.photo_url}
              fieldOrigins={fieldOrigins}
              experience={{
                disciplines: experienceDisciplines,
                available: ficha.yearsExperienceAvailable,
              }}
              defaultValues={{
                first_name: athlete.first_name,
                last_name: athlete.last_name,
                email: athlete.email ?? "",
                birthdate: athlete.birthdate ?? "",
                notes: athlete.notes ?? "",
                available_days:
                  athlete.available_days.length > 0
                    ? athlete.available_days
                    : [1, 2, 3, 4, 5, 6, 7],
                weekly_hours_target:
                  athlete.weekly_hours_target != null
                    ? String(athlete.weekly_hours_target)
                    : "",
                constraints_notes: athlete.constraints_notes ?? "",
                current_fitness_level: athlete.current_fitness_level ?? "",
                recovery_cycle_weeks:
                  athlete.recovery_cycle_weeks != null
                    ? String(athlete.recovery_cycle_weeks)
                    : "",
                min_weekly_hours:
                  athlete.min_weekly_hours != null
                    ? String(athlete.min_weekly_hours)
                    : "",
                max_weekly_hours:
                  athlete.max_weekly_hours != null
                    ? String(athlete.max_weekly_hours)
                    : "",
                modality: athlete.modality ?? "triathlon",
                includes_gym: athlete.includes_gym,
                body_weight_kg:
                  athlete.body_weight_kg != null
                    ? String(athlete.body_weight_kg)
                    : "",
                performance_limiter_swim: athlete.performance_limiter_swim ?? "",
                performance_limiter_bike: athlete.performance_limiter_bike ?? "",
                performance_limiter_run: athlete.performance_limiter_run ?? "",
                gender: athlete.gender ?? "",
                menstrual_cycle_tracking: athlete.menstrual_cycle_tracking,
                // Sin esto, editar cualquier otro campo del atleta BORRARÍA su id
                // de intervals.icu: el input llegaría vacío y se guardaría null.
                intervals_icu_athlete_id: athlete.intervals_icu_athlete_id ?? "",
              }}
            />

            {/* Niveles por disciplina */}
            <Card>
              <CardHeader>
                <CardTitle>Niveles por disciplina</CardTitle>
                <CardDescription>
                  Ajusta el nivel actual de cada disciplina.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AthleteLevelsEditor
                  athleteId={athlete.id}
                  disciplines={disciplines}
                  initialLevels={athlete.levels}
                />
              </CardContent>
            </Card>

            {/* Conexiones — la otra mitad de "Al reloj": publicar en
                intervals.icu solo sirve si el atleta tiene allí enlazado su
                Garmin, COROS o Wahoo. Aquí se ve si esa cadena está entera. */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Conexiones · intervals.icu</CardTitle>
                <CardDescription>
                  intervals.icu es el puente hasta su reloj: el plan que publicas
                  llega a su calendario y de ahí baja a Garmin Connect, COROS,
                  Wahoo, Suunto o Hammerhead — pero solo si él los tiene
                  enlazados allí. Y por el mismo puente vuelve lo que entrena.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ConexionesIcuCard
                  athleteId={athlete.id}
                  icuAthleteId={icuLink.icuAthleteId}
                  hasToken={icuLink.hasToken}
                  conectadas={icuLink.estado?.conectadas ?? null}
                  llegaAlDispositivo={icuLink.estado?.llegaAlDispositivo ?? false}
                  frase={icuLink.estado ? frasePorCadena(icuLink.estado) : null}
                  platformsCheckedAt={icuLink.platformsCheckedAt}
                  oauthDisponible={altaOauthHecha()}
                  readError={icuLink.readError}
                />
              </CardContent>
            </Card>

            {/* Lesiones y restricciones — la ficha que el motor lee (F0:
                captura y avisa; el filtro duro llega en F1). */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Lesiones y restricciones</CardTitle>
                <CardDescription>
                  Qué le pasa al atleta y qué NO puede hacer. Lo que marques como
                  restricción llega al plan: disciplina excluida, tope de zona y sin
                  gimnasio ya se aplican al generar; el resto (duración, bloque, terreno)
                  todavía solo avisa. El atleta ve sus lesiones en su app.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AthleteInjuriesCard
                  athleteId={athlete.id}
                  injuries={ficha.injuries}
                  available={ficha.available}
                  readError={ficha.readError}
                />
              </CardContent>
            </Card>

            {/* Material y entorno (la experiencia por disciplina vive en la
                ficha, con su mismo «Guardar cambios») */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Material y entorno</CardTitle>
                <CardDescription>
                  Con qué cuenta y dónde entrena. Los días de piscina y su largo son los
                  dos datos con efecto directo sobre el plan; el resto da contexto a los
                  copilotos.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AthleteEquipmentCard
                  athleteId={athlete.id}
                  profile={ficha.equipment}
                  equipmentAvailable={ficha.equipmentAvailable}
                />
              </CardContent>
            </Card>

            {/* Notas del coach (privadas) */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Notas del coach (privadas — el atleta nunca las ve)</CardTitle>
                <CardDescription>
                  El atleta nunca puede ver estas notas.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CoachNotesCard
                  athleteId={athlete.id}
                  initialNotes={athlete.coach_notes}
                />
              </CardContent>
            </Card>

            {/* Niveles fisiológicos */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Niveles fisiológicos</CardTitle>
                <CardDescription>
                  Paces de referencia (Z4 / Z6) para el nivel actual de cada
                  disciplina.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Disciplina</TableHead>
                      <TableHead className="w-[80px]">Nivel</TableHead>
                      <TableHead className="text-right">Z4</TableHead>
                      <TableHead className="text-right">Z6</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {physiologicalRows.map(
                      ({ discipline, levelN, thresholds: th }) => {
                        const isCycling = discipline.code === "ciclismo";
                        const paceUnit =
                          discipline.code === "natacion" ? "100m" : "km";
                        const z4 = th
                          ? isCycling
                            ? formatCyclingPower(th.z4_cycling_decimal)
                            : formatPace(th.z4_pace_seconds, paceUnit)
                          : "—";
                        const z6 = th
                          ? isCycling
                            ? formatCyclingPower(th.z6_cycling_decimal)
                            : formatPace(th.z6_pace_seconds, paceUnit)
                          : "—";
                        return (
                          <TableRow key={discipline.id}>
                            <TableCell>
                              {isDisciplineCode(discipline.code) ? (
                                <DisciplineBadge
                                  code={discipline.code}
                                  size="sm"
                                />
                              ) : (
                                <span className="text-sm">
                                  {discipline.name}
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              {levelN != null ? (
                                <LevelBadge n={levelN} size="sm" />
                              ) : (
                                <span className="font-mono text-xs text-muted-foreground">
                                  —
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-foreground">
                              {z4}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-foreground">
                              {z6}
                            </TableCell>
                          </TableRow>
                        );
                      },
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        }
        zonesContent={
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Umbrales — panel ÚNICO: zonas Z1-Z8 + TSS/PMC (Hallazgo #8) */}
            <Card>
              <CardHeader>
                <CardTitle>Umbrales</CardTitle>
                <CardDescription>
                  CSS de natación, FTP de ciclismo (W/kg y W), ritmo umbral de
                  carrera y FC. Una sola fuente: de aquí salen las zonas Z1-Z8
                  y el TSS/PMC. El atleta también puede editarlos desde su app.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <AthleteThresholdProposalsCard
                  athleteId={athlete.id}
                  notices={proposalNotices}
                />
                <AthleteThresholdsCard
                  athleteId={athlete.id}
                  disciplines={thresholdInputs}
                  physiology={physiology}
                  bodyWeightKg={athlete.body_weight_kg}
                />
              </CardContent>
            </Card>

            {/* Zonas calculadas */}
            <Card>
              <CardHeader>
                <CardTitle>Zonas calculadas</CardTitle>
                <CardDescription>
                  Rangos reales por zona (Z1-Z8) según el umbral de cada
                  disciplina.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AthleteZonesTable
                  athleteId={athlete.id}
                  disciplines={zonesDisciplines}
                  zonesByDiscipline={athleteZones}
                />
              </CardContent>
            </Card>
          </div>
        }
        periodizationContent={
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Próximos eventos</CardTitle>
                <CardDescription>
                  Carreras objetivo (A) y eventos secundarios (B/C). Sirven para
                  alinear el plan: el atleta los ve también en su app.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AthleteGoalEventsCard
                  athleteId={athlete.id}
                  events={goalEvents}
                  otrosAtletas={await otrosAtletasDelEntrenador(athlete.id, user.id)}
                />
              </CardContent>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {periodizacionesRes.readError ? (
                  <span className="text-red-700 dark:text-red-300">
                    No se pudo contar sus periodizaciones
                  </span>
                ) : (
                  <>
                    <span className="font-mono tabular-nums text-foreground">
                      {periodizations.length}
                    </span>{" "}
                    periodizaciones para este atleta
                  </>
                )}
              </p>
              <Button
                variant="outline"
                size="sm"
                render={
                  <Link
                    href={`/periodization/nueva?athlete=${encodeURIComponent(athlete.id)}`}
                  />
                }
              >
                <CalendarRange aria-hidden="true" />
                Nueva periodización
              </Button>
            </div>
            {/* «Sin periodizaciones todavía» SOLO cuando el vacío está
                confirmado. Con la lectura caída ese cartel —y su «crea un
                plan para empezar»— se lo dice a un atleta que quizá tiene el
                plan en marcha; es la misma avería que la lista de
                /periodization, un nivel más abajo. */}
            {periodizacionesRes.readError ? (
              <ReadErrorBanner
                titulo="No se pudieron leer sus periodizaciones"
                queNoConcluir={
                  <>
                    <strong>No significa que no tenga plan</strong> — no se
                    pudo confirmar. No le crees uno nuevo hasta reintentar.
                  </>
                }
              />
            ) : periodizations.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                  <CalendarRange
                    className="size-8 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-foreground">
                    Sin periodizaciones todavía.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Crea un plan para empezar a planificar mesociclos.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {periodizations.map((p) => (
                  <PeriodizationListCard key={p.id} row={p} />
                ))}
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}

/**
 * Los demás atletas activos del entrenador, para «Añadir también a…» en el
 * alta de una carrera (una carrera para varios, sin concepto de grupo). Los de
 * prueba se marcan, no se esconden: es donde se prueba. Ante un fallo de
 * lectura, lista vacía (la carrera se sigue pudiendo dar de alta para este).
 */
async function otrosAtletasDelEntrenador(
  athleteId: string,
  coachId: string,
): Promise<Array<{ id: string; nombre: string; esPrueba: boolean }>> {
  const [{ rows }, supabase] = await Promise.all([fetchCoachAthletes(), createClient()]);
  const prueba = await fetchTestAthleteIds(supabase, coachId);
  return rows
    .filter((a) => a.id !== athleteId)
    .map((a) => ({
      id: a.id,
      nombre: `${a.first_name ?? ""} ${a.last_name ?? ""}`.trim() || "Atleta",
      esPrueba: prueba.has(a.id),
    }));
}
