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
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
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
import {
  AthleteThresholdsCard,
  type PhysiologySnapshot,
  type ThresholdDisciplineInput,
} from "@/components/athletes/athlete-thresholds-card";
import { AthleteThresholdProposalsCard } from "@/components/athletes/athlete-threshold-proposals-card";
import { AthleteZonesTable } from "@/components/athletes/athlete-zones-table";
import { EditAthleteDialog } from "@/components/athletes/edit-athlete-dialog";
import { PeriodizationListCard } from "@/components/periodization/periodization-list-card";
import { AthleteGoalEventsCard } from "@/components/athletes/athlete-goal-events-card";
import { AthleteInjuriesCard } from "@/components/athletes/athlete-injuries-card";
import { AthleteEquipmentCard } from "@/components/athletes/athlete-equipment-card";
import { CoachNotesCard } from "@/components/athletes/coach-notes-card";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";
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
import {
  formatCyclingPower,
  formatPace,
  WEEKDAY_LABELS,
  WEEKDAYS,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { CalendarRange } from "lucide-react";

interface ProfilePageProps {
  params: Promise<{ id: string }>;
}

function isDisciplineCode(c: string): c is DisciplineCode {
  return c === "natacion" || c === "ciclismo" || c === "carrera";
}

function formatBirthdate(value: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default async function AthleteProfilePage({
  params,
}: ProfilePageProps) {
  await requireUser();
  const { id } = await params;

  const [
    athlete,
    disciplines,
    levelIdToN,
    thresholds,
    periodizations,
    athleteZones,
    physiology,
    goalEvents,
    fieldOriginsResult,
    pendingProposals,
    ficha,
  ] = await Promise.all([
    fetchAthleteById(id),
    fetchDisciplines(),
    fetchLevelIdToN(),
    fetchLevelThresholds(),
    fetchPeriodizationsByAthlete(id),
    getAthleteZones(id),
    (async (): Promise<PhysiologySnapshot> => {
      const supabase = await createClient();
      const { data } = await supabase
        .from("athlete_physiology")
        .select(
          "ftp_watts, threshold_hr, max_hr, threshold_pace_s_per_km, css_swim_s_per_100m, updated_at",
        )
        .eq("athlete_id", id)
        .maybeSingle();
      return {
        ftp_watts: data?.ftp_watts ?? null,
        threshold_hr: data?.threshold_hr ?? null,
        max_hr: data?.max_hr ?? null,
        threshold_pace_s_per_km: data?.threshold_pace_s_per_km ?? null,
        css_swim_s_per_100m: data?.css_swim_s_per_100m ?? null,
        updated_at: data?.updated_at ?? null,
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
  ]);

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
      {/* Migaja del header: nombre del atleta en vez del uuid crudo. */}
      <SetBreadcrumbLabel label={fullName} />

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
          <EditAthleteDialog
          athleteId={athlete.id}
          photoUrl={athlete.photo_url}
          fieldOrigins={fieldOrigins}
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
            years_training:
              athlete.years_training != null
                ? String(athlete.years_training)
                : "",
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
        </div>
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList>
          <TabsTrigger value="overview">Resumen</TabsTrigger>
          <TabsTrigger value="zones">Zonas</TabsTrigger>
          <TabsTrigger value="periodization">Periodizaciones</TabsTrigger>
          <TabsTrigger value="upcoming">Próximas sesiones</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="pt-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Información */}
            <Card>
              <CardHeader>
                <CardTitle>Información</CardTitle>
                <CardDescription>Datos básicos del atleta.</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InfoRow label="Email" value={athlete.email ?? "—"} />
                  <InfoRow
                    label="Fecha nac."
                    value={formatBirthdate(athlete.birthdate)}
                  />
                  <InfoRow
                    label="Edad"
                    value={age != null ? `${age} años` : "—"}
                  />
                  <InfoRow
                    label="Estado"
                    value={athlete.is_active ? "Activo" : "Inactivo"}
                  />
                </dl>
                {athlete.notes ? (
                  <div className="mt-4 flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Notas
                    </span>
                    <p className="whitespace-pre-wrap text-sm text-foreground">
                      {athlete.notes}
                    </p>
                  </div>
                ) : null}

                {/* Disponibilidad */}
                <AvailabilitySection
                  availableDays={athlete.available_days}
                  weeklyHoursTarget={athlete.weekly_hours_target}
                  constraintsNotes={athlete.constraints_notes}
                />
              </CardContent>
            </Card>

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

            {/* Lesiones y restricciones — la ficha que el motor lee (F0:
                captura y avisa; el filtro duro llega en F1). */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Lesiones y restricciones</CardTitle>
                <CardDescription>
                  Qué le pasa al atleta y qué NO puede hacer. Lo que marques como
                  restricción llega al plan: hoy como aviso, y como filtro duro cuando
                  el motor lo imponga. El atleta ve sus lesiones en su app.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AthleteInjuriesCard
                  athleteId={athlete.id}
                  injuries={ficha.injuries}
                  available={ficha.available}
                />
              </CardContent>
            </Card>

            {/* Material, entorno y experiencia por disciplina */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Material, entorno y experiencia</CardTitle>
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
                  disciplines={experienceDisciplines}
                  experienceAvailable={ficha.yearsExperienceAvailable}
                />
              </CardContent>
            </Card>

            {/* Notas privadas del coach */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Notas privadas (solo visible para ti)</CardTitle>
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
        </TabsContent>

        <TabsContent value="zones" className="pt-4">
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
        </TabsContent>

        <TabsContent value="periodization" className="pt-4">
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
                />
              </CardContent>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                <span className="font-mono tabular-nums text-foreground">
                  {periodizations.length}
                </span>{" "}
                periodizaciones para este atleta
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
            {periodizations.length === 0 ? (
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
        </TabsContent>

        <TabsContent value="upcoming" className="pt-4">
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <p className="text-sm font-medium text-foreground">
                Próximamente en Fase 6
              </p>
              <p className="text-xs text-muted-foreground">
                Las sesiones planificadas aparecerán cuando exista una
                periodización activa.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm text-foreground">{value}</dd>
    </div>
  );
}

interface AvailabilitySectionProps {
  availableDays: number[];
  weeklyHoursTarget: number | null;
  constraintsNotes: string | null;
}

function AvailabilitySection({
  availableDays,
  weeklyHoursTarget,
  constraintsNotes,
}: AvailabilitySectionProps) {
  const allSeven =
    availableDays.length === 7 &&
    WEEKDAYS.every((d) => availableDays.includes(d));
  const isDefault = allSeven && weeklyHoursTarget == null && !constraintsNotes;

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Disponibilidad
      </span>
      {isDefault ? (
        <p className="text-sm text-muted-foreground">
          No configurada. Edita el atleta para definir días y horas objetivo.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Días disponibles"
            >
              {WEEKDAYS.map((d) => {
                const active = availableDays.includes(d);
                return (
                  <span
                    key={d}
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded text-[11px] font-medium",
                      active
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {WEEKDAY_LABELS[d - 1]}
                  </span>
                );
              })}
            </div>
            {weeklyHoursTarget != null ? (
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-lg tabular-nums text-foreground">
                  {weeklyHoursTarget}
                </span>
                <span className="text-xs text-muted-foreground">h/sem</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                Horas/semana no definidas
              </span>
            )}
          </div>
          {constraintsNotes ? (
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Restricciones
              </span>
              <p className="whitespace-pre-wrap text-sm text-foreground">
                {constraintsNotes}
              </p>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
