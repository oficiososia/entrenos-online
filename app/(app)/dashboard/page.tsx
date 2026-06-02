import * as React from "react";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser, requireUser } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DisciplineBadge, type DisciplineCode } from "@/components/domain/discipline-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { EmptyLibrary } from "@/components/empty-states/empty-library";
import { OnboardingBanner } from "@/components/dashboard/onboarding-banner";
import { RiskRibbon } from "@/components/dashboard/risk-ribbon";
import { AthleteRosterTable } from "@/components/dashboard/athlete-roster-table";
import { fetchCoachRoster } from "@/lib/athletes/roster-queries";

interface KpiProps {
  label: string;
  value: number | string;
  sublabel?: string;
}

function Kpi({ label, value, sublabel }: KpiProps) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <span className="font-mono text-3xl font-semibold tabular-nums text-foreground">
          {value}
        </span>
        {sublabel ? (
          <span className="text-xs text-muted-foreground">{sublabel}</span>
        ) : null}
      </CardContent>
    </Card>
  );
}

const KNOWN_DISCIPLINE_CODES: ReadonlySet<DisciplineCode> = new Set([
  "natacion",
  "ciclismo",
  "carrera",
]);

function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}

function greetingByHour(hour: number): string {
  if (hour < 12) return "Buenos días";
  if (hour < 20) return "Buenas tardes";
  return "Buenas noches";
}

export default async function DashboardPage() {
  await requireUser();
  const user = await getCurrentUser();
  const supabase = await createClient();
  const profile = await getCurrentProfile();
  const displayName = profile?.display_name?.trim() || "coach";
  const hour = new Date().getHours();

  // Fetch roster and upcoming assignments in parallel with catalogue queries
  const [
    rosterRows,
    upcomingCount,
    { count: workoutsCount },
    { data: disciplinesData },
    { data: objectivesData },
    { data: blockStats },
    { count: athletesCount },
    { count: periodizationsCount },
  ] = await Promise.all([
    user ? fetchCoachRoster(supabase, user.id) : Promise.resolve([]),
    (async () => {
      if (!user) return 0;
      const today = new Date().toISOString().slice(0, 10);
      const plus7 = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const { count } = await supabase
        .from("workout_assignments")
        .select(
          "id, microcycles!inner(mesocycles!inner(periodizations!inner(athlete_id)))",
          { count: "exact", head: true },
        )
        .gte("scheduled_date", today)
        .lte("scheduled_date", plus7);
      return count ?? 0;
    })(),
    supabase.from("workouts").select("*", { count: "exact", head: true }),
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase.from("objectives").select("id, code, parent_code"),
    supabase
      .from("workout_blocks")
      .select(
        "id, discipline_id, level_id, objective_id, zone_id, workouts(id)",
      ),
    supabase.from("athletes").select("*", { count: "exact", head: true }),
    supabase
      .from("periodizations")
      .select("*", { count: "exact", head: true }),
  ]);

  const totalWorkouts = workoutsCount ?? 0;
  const disciplines = disciplinesData ?? [];
  const objectives = objectivesData ?? [];

  type BlockRow = {
    id: number;
    discipline_id: number;
    level_id: number;
    objective_id: number;
    zone_id: number;
    workouts: Array<{ id: number }> | null;
  };
  const blocks = (blockStats as BlockRow[] | null) ?? [];

  const countsByDiscipline = new Map<number, number>();
  const countsByLevel = new Map<number, number>();
  const zonesByDiscipline = new Map<number, Set<number>>();
  const objectivesByDiscipline = new Map<number, Set<number>>();

  for (const block of blocks) {
    const workoutsInBlock = block.workouts?.length ?? 0;
    if (workoutsInBlock === 0) continue;
    countsByDiscipline.set(
      block.discipline_id,
      (countsByDiscipline.get(block.discipline_id) ?? 0) + workoutsInBlock,
    );
    countsByLevel.set(
      block.level_id,
      (countsByLevel.get(block.level_id) ?? 0) + workoutsInBlock,
    );
    if (!zonesByDiscipline.has(block.discipline_id)) {
      zonesByDiscipline.set(block.discipline_id, new Set());
    }
    zonesByDiscipline.get(block.discipline_id)!.add(block.zone_id);
    if (!objectivesByDiscipline.has(block.discipline_id)) {
      objectivesByDiscipline.set(block.discipline_id, new Set());
    }
    objectivesByDiscipline.get(block.discipline_id)!.add(block.objective_id);
  }

  const rootObjectives = objectives.filter(
    (o) => !o.parent_code || o.parent_code === o.code || o.parent_code === "",
  );
  const totalObjectives = rootObjectives.length || objectives.length;

  const maxDisciplineCount = Math.max(
    1,
    ...Array.from(countsByDiscipline.values()),
  );
  const maxLevelCount = Math.max(1, ...Array.from(countsByLevel.values()));

  const isEmpty = totalWorkouts === 0 || blocks.length === 0;

  const totalAthletes = athletesCount ?? 0;
  const totalPeriodizations = periodizationsCount ?? 0;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Onboarding (only when missing setup) */}
      <OnboardingBanner
        athletesCount={totalAthletes}
        periodizationsCount={totalPeriodizations}
      />

      {/* Greeting */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {greetingByHour(hour)}, {displayName}
        </h1>
        <p className="text-sm text-muted-foreground">
          {totalAthletes === 0
            ? "Crea tu primer atleta para empezar."
            : `${totalAthletes} atleta${totalAthletes !== 1 ? "s" : ""} activo${totalAthletes !== 1 ? "s" : ""} · ${upcomingCount} sesión${upcomingCount !== 1 ? "es" : ""} próximos 7 días`}
        </p>
      </div>

      {/* Risk ribbon — only renders if there are flags */}
      {rosterRows.length > 0 && (
        <RiskRibbon rows={rosterRows} />
      )}

      {/* Roster table */}
      {totalAthletes > 0 && (
        <Card>
          <CardContent className="py-4">
            <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
              Mis atletas
            </h2>
            <AthleteRosterTable rows={rosterRows} />
          </CardContent>
        </Card>
      )}

      {/* Biblioteca (collapsible) */}
      <details className="group" open={totalAthletes === 0}>
        <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-medium text-muted-foreground hover:text-foreground [&::marker]:hidden">
          <span
            className="inline-block transition-transform group-open:rotate-90"
            aria-hidden="true"
          >
            ›
          </span>
          Biblioteca — resumen del catálogo
        </summary>

        <div className="mt-4 flex flex-col gap-6">
          {/* KPI row */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi
              label="Atletas"
              value={totalAthletes}
              sublabel="en tu lista"
            />
            <Kpi
              label="Workouts en biblioteca"
              value={totalWorkouts}
              sublabel="catálogo global"
            />
            <Kpi
              label="Periodizaciones"
              value={totalPeriodizations}
              sublabel="activas y pasadas"
            />
            <Kpi
              label="Próximas 7 días"
              value={upcomingCount}
              sublabel="sesiones planificadas"
            />
          </div>

          {isEmpty ? (
            <EmptyLibrary />
          ) : (
            <>
              {/* Distribución por disciplina */}
              <Card>
                <CardContent className="flex flex-col gap-4 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold tracking-tight text-foreground">
                      Distribución de la biblioteca
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      por disciplina
                    </span>
                  </div>
                  <ul className="flex flex-col gap-3">
                    {disciplines.map((d) => {
                      const count = countsByDiscipline.get(d.id) ?? 0;
                      const pct = Math.round((count / maxDisciplineCount) * 100);
                      const code = isDisciplineCode(d.code) ? d.code : null;
                      const barClass = code
                        ? code === "natacion"
                          ? "bg-discipline-natacion"
                          : code === "ciclismo"
                            ? "bg-discipline-ciclismo"
                            : "bg-discipline-carrera"
                        : "bg-muted-foreground";

                      return (
                        <li key={d.id} className="flex items-center gap-3">
                          <div className="w-32 shrink-0">
                            {code ? (
                              <DisciplineBadge code={code} size="sm" />
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {d.name}
                              </span>
                            )}
                          </div>
                          <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full ${barClass} transition-all`}
                              style={{ width: `${pct}%` }}
                              aria-hidden="true"
                            />
                          </div>
                          <span className="w-16 shrink-0 text-right font-mono text-sm tabular-nums text-foreground">
                            {count.toLocaleString("es-ES")}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>

              {/* Cobertura por nivel (1..10) */}
              <Card>
                <CardContent className="flex flex-col gap-4 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold tracking-tight text-foreground">
                      Cobertura por nivel
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      intensidad = densidad de workouts
                    </span>
                  </div>
                  <div className="grid grid-cols-10 gap-1.5">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((level) => {
                      const count = countsByLevel.get(level) ?? 0;
                      const ratio = count / maxLevelCount;
                      const opacity = count === 0 ? 0.08 : 0.2 + ratio * 0.8;
                      return (
                        <div key={level} className="flex flex-col items-center gap-1">
                          <div
                            className="aspect-square w-full rounded-md bg-accent ring-1 ring-inset ring-border"
                            style={{ opacity }}
                            aria-hidden="true"
                          />
                          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            <LevelBadge n={level} size="sm" />
                          </div>
                          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <Separator />

              {/* Estado del catálogo */}
              <Card>
                <CardContent className="flex flex-col gap-3 py-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold tracking-tight text-foreground">
                      Estado del catálogo
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      resumen por disciplina
                    </span>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Disciplina</TableHead>
                        <TableHead className="text-right">Workouts</TableHead>
                        <TableHead className="text-right">Zonas cubiertas</TableHead>
                        <TableHead className="text-right">
                          Objetivos cubiertos
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {disciplines.map((d) => {
                        const code = isDisciplineCode(d.code) ? d.code : null;
                        const wc = countsByDiscipline.get(d.id) ?? 0;
                        const zones = zonesByDiscipline.get(d.id)?.size ?? 0;
                        const objs = objectivesByDiscipline.get(d.id)?.size ?? 0;
                        return (
                          <TableRow key={d.id}>
                            <TableCell>
                              {code ? (
                                <DisciplineBadge code={code} size="sm" />
                              ) : (
                                <span className="text-sm text-foreground">
                                  {d.name}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {wc.toLocaleString("es-ES")}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {zones}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {objs}
                              {totalObjectives ? (
                                <span className="ml-1 text-xs text-muted-foreground">
                                  / {totalObjectives}
                                </span>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </details>
    </div>
  );
}
