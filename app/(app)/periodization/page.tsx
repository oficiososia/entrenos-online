import * as React from "react";
import { CalendarRange } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { PeriodizationListCard } from "@/components/periodization/periodization-list-card";
import { NewPeriodizationDialog } from "@/components/periodization/new-periodization-dialog";
import {
  fetchCoachAthletes,
  fetchPeriodizationsByCoach,
} from "@/lib/periodization/queries";

export default async function PeriodizationIndexPage() {
  await requireUser();

  const [rows, athletes] = await Promise.all([
    fetchPeriodizationsByCoach(),
    fetchCoachAthletes(),
  ]);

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
          <p className="text-sm text-muted-foreground">
            <span className="font-mono tabular-nums text-foreground">
              {rows.length.toLocaleString("es-ES")}
            </span>{" "}
            periodizaciones · {groups.length} atletas con plan
          </p>
        </div>
        <NewPeriodizationDialog athletes={athletes} />
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <CalendarRange
              className="size-10 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-base font-medium text-foreground">
              Aún no tienes periodizaciones.
            </p>
            <p className="text-sm text-muted-foreground">
              Crea la primera para empezar a planificar mesociclos y asignar
              entrenamientos.
            </p>
            <div className="mt-2">
              <NewPeriodizationDialog
                athletes={athletes}
                triggerLabel="Nueva periodización"
              />
            </div>
          </CardContent>
        </Card>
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
