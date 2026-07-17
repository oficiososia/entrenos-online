"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import { AthleteRosterTable } from "./athlete-roster-table";
import { RiskRibbon, type RiskCondition } from "./risk-ribbon";

interface RosterSectionClientProps {
  rows: AthleteRosterRow[];
  /** Current value of the `?testAthletes=1` toggle (server-parsed, F1 review-interactiva-entrenador.md). */
  includeTest: boolean;
  /** How many of the coach's athletes are flagged `is_test` — gates whether the toggle renders at all. */
  testAthleteCount: number;
}

/**
 * Client wrapper around RiskRibbon + AthleteRosterTable.
 *
 * RosterSection (the parent, a Server Component) has no client state to
 * share between its two children, so the risk chips ("N atletas con fatiga
 * elevada", "sin sync Strava", "con sesiones perdidas") called `onFilter?.()`
 * as a silent no-op and never actually filtered the roster table below.
 * This wrapper owns the shared `condition` state instead.
 *
 * Also owns the "Mostrar atletas de prueba" toggle: pushes `?testAthletes=1`
 * (same URL-param pattern as `AthletesFilters` in /athletes) so the server
 * component re-fetches with `includeTest` — filtering happens in
 * `fetchCoachRoster`/`countCoachAthletes`, not client-side.
 */
export function RosterSectionClient({
  rows,
  includeTest,
  testAthleteCount,
}: RosterSectionClientProps) {
  const [condition, setCondition] = React.useState<RiskCondition | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function handleFilter(next: RiskCondition) {
    // Toggle behavior: clicking the already-active chip clears the filter.
    setCondition((prev) => (prev === next ? null : next));
  }

  function handleToggleTestAthletes(checked: boolean) {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (checked) {
      params.set("testAthletes", "1");
    } else {
      params.delete("testAthletes");
    }
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <>
      {rows.length > 0 && <RiskRibbon rows={rows} onFilter={handleFilter} />}
      <Card>
        <CardContent className="py-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Mis atletas
            </h2>
            {testAthleteCount > 0 && (
              <div className="flex items-center gap-2">
                <Switch
                  id="roster-show-test-athletes"
                  size="sm"
                  checked={includeTest}
                  onCheckedChange={handleToggleTestAthletes}
                />
                <Label
                  htmlFor="roster-show-test-athletes"
                  className="cursor-pointer text-xs font-normal text-muted-foreground"
                >
                  Mostrar atletas de prueba ({testAthleteCount})
                </Label>
              </div>
            )}
          </div>
          <AthleteRosterTable rows={rows} filterCondition={condition} />
        </CardContent>
      </Card>
    </>
  );
}
