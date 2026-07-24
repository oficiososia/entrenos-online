import * as React from "react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { PeriodizationListCard } from "@/components/periodization/periodization-list-card";
import { NewPeriodizationLauncher } from "@/components/periodization/new-periodization-launcher";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";
import { EmptyPeriodizations } from "@/components/empty-states/empty-periodizations";
import {
  fetchCoachAthletes,
  fetchPeriodizationsByCoach,
  fetchTrainingPhases,
} from "@/lib/periodization/queries";
import { fetchTestAthleteIds } from "@/lib/athletes/roster-queries";
import {
  hideTestAthletes,
  parseIncludeTestAthletes,
  type TestVisibilitySearchParams,
} from "@/lib/athletes/test-visibility";
import { fetchMethodologies } from "@/lib/methodologies/queries";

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

  const [allRows, allAthletes, methodologies, trainingPhases, testAthleteIds] =
    await Promise.all([
      fetchPeriodizationsByCoach(),
      fetchCoachAthletes(),
      fetchMethodologies(),
      fetchTrainingPhases(),
      fetchTestAthleteIds(supabase, user.id),
    ]);

  // El filtro se aplica aquí (no en `fetchPeriodizationsByCoach`) porque esa
  // query es compartida y no debe conocer la política de visibilidad.
  const rows = includeTest
    ? allRows
    : hideTestAthletes(allRows, (r) => r.athlete.id, testAthleteIds);

  // Group by athlete
  const grouped = new Map<
    string,
    {
      athlete: { id: string; first_name: string; last_name: string };
      items: typeof rows;
    }
  >();
  for (const r of rows) {
    const key = r.athlete.id;
    const existing = grouped.get(key);
    if (existing) {
      existing.items.push(r);
    } else {
      grouped.set(key, { athlete: r.athlete, items: [r] });
    }
  }
  const groups = Array.from(grouped.values()).sort((a, b) =>
    `${a.athlete.first_name} ${a.athlete.last_name}`.localeCompare(
      `${b.athlete.first_name} ${b.athlete.last_name}`,
    ),
  );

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
        />
      </div>

      {rows.length === 0 ? (
        <EmptyPeriodizations createHref="/periodization/nueva" />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.athlete.id} className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <AthleteAvatar
                  firstName={g.athlete.first_name}
                  lastName={g.athlete.last_name}
                  size="sm"
                />
                <h2 className="text-sm font-semibold text-foreground">
                  {g.athlete.first_name} {g.athlete.last_name}
                </h2>
                <span className="text-xs text-muted-foreground">
                  · {g.items.length} plan{g.items.length === 1 ? "" : "es"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {g.items.map((row) => (
                  <PeriodizationListCard key={row.id} row={row} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
