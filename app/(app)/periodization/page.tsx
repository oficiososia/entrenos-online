import * as React from "react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PeriodizationListTable } from "@/components/periodization/periodization-list-table";
import { NewPeriodizationLauncher } from "@/components/periodization/new-periodization-launcher";
import { PlanTemplateSection } from "@/components/periodization/plan-template-section";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import { EmptyPeriodizations } from "@/components/empty-states/empty-periodizations";
import {
  fetchCoachAthletes,
  fetchPeriodizationsByCoach,
  fetchTrainingPhases,
} from "@/lib/periodization/queries";
import { fetchCoachAGoalEvents } from "@/lib/periodization/goal-events-queries";
import { buildPlanListGroups } from "@/lib/periodization/plan-list-rows";
import { todayIso } from "@/lib/periodization/utils";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import {
  hideTestAthletes,
  parseIncludeTestAthletes,
  type TestVisibilitySearchParams,
} from "@/lib/athletes/test-visibility";
import { fetchMethodologies } from "@/lib/methodologies/queries";
import { listMyPlanTemplates } from "./template-actions";

interface PeriodizationIndexPageProps {
  searchParams: Promise<TestVisibilitySearchParams>;
}

export default async function PeriodizationIndexPage({
  searchParams,
}: PeriodizationIndexPageProps) {
  const user = await requireUser();
  const raw = await searchParams;
  // Mismo criterio que el dashboard: los planes de los atletas de la batería
  // (`athletes.is_test`) están ocultos salvo `?testAthletes=1`. Sin esto, las
  // 14 periodizaciones sintéticas entierran el plan real del entrenador.
  const includeTest = parseIncludeTestAthletes(raw);
  const supabase = await createClient();

  // Las carreras A van en la MISMA tanda (RLS ya las acota al entrenador), así
  // que la columna "Evento A" no cuesta ni un round-trip extra ni abre un N+1:
  // una consulta plana para todos los planes, y el emparejamiento
  // plan↔carrera se resuelve en memoria (`buildPlanListGroups`).
  const [
    allRows,
    allAthletes,
    methodologies,
    trainingPhases,
    testAthleteIds,
    aEvents,
    // L1 plantillas: null = tabla sin desplegar (42P01) → la sección y la vía
    // "Desde plantilla" desaparecen enteras (fail-soft), la página no rompe.
    planTemplates,
  ] = await Promise.all([
    fetchPeriodizationsByCoach(),
    fetchCoachAthletes(),
    fetchMethodologies(),
    fetchTrainingPhases(),
    fetchTestAthleteIds(supabase, user.id),
    fetchCoachAGoalEvents(supabase),
    listMyPlanTemplates(),
  ]);

  // El filtro se aplica aquí (no en `fetchPeriodizationsByCoach`) porque esa
  // query es compartida y no debe conocer la política de visibilidad.
  const rows = includeTest
    ? allRows
    : hideTestAthletes(allRows, (r) => r.athlete.id, testAthleteIds);

  const groups = buildPlanListGroups(rows, aEvents, todayIso());

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Periodizaciones
          </h1>
          {/* Los contadores cuentan lo que se VE (rows/groups ya filtrados). */}
          <p className="text-sm text-muted-foreground">
            <span className="font-mono tabular-nums text-foreground">
              {rows.length.toLocaleString("es-ES")}
            </span>{" "}
            periodizaciones · {groups.length} atletas con plan
          </p>
          <TestAthletesToggle
            id="periodization-show-test"
            includeTest={includeTest}
            testAthleteCount={testAthleteIds.size}
            className="mt-1 flex items-center gap-2"
          />
        </div>
        <NewPeriodizationLauncher
          athletes={allAthletes}
          testAthleteIds={includeTest ? [] : Array.from(testAthleteIds)}
          methodologies={methodologies}
          trainingPhases={trainingPhases}
          templatesCount={planTemplates?.length ?? 0}
          comparableCount={rows.length}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyPeriodizations createHref="/periodization/nueva" />
      ) : (
        <PeriodizationListTable groups={groups} />
      )}

      {/* Plantillas del coach (L1). Solo si las tablas ya existen — con la
          migración sin aplicar, `planTemplates` es null y no hay sección. */}
      {planTemplates !== null ? (
        <PlanTemplateSection
          templates={planTemplates}
          athletes={allAthletes}
          testAthleteIds={includeTest ? [] : Array.from(testAthleteIds)}
          aEvents={aEvents}
          trainingPhases={trainingPhases}
          methodologies={methodologies}
        />
      ) : null}
    </div>
  );
}
