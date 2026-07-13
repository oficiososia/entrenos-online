"use client";

import * as React from "react";

import { Card, CardContent } from "@/components/ui/card";
import type { AthleteRosterRow } from "@/lib/athletes/roster-queries";
import { AthleteRosterTable } from "./athlete-roster-table";
import { RiskRibbon, type RiskCondition } from "./risk-ribbon";

interface RosterSectionClientProps {
  rows: AthleteRosterRow[];
}

/**
 * Client wrapper around RiskRibbon + AthleteRosterTable.
 *
 * RosterSection (the parent, a Server Component) has no client state to
 * share between its two children, so the risk chips ("N atletas con fatiga
 * elevada", "sin sync Strava", "con sesiones perdidas") called `onFilter?.()`
 * as a silent no-op and never actually filtered the roster table below.
 * This wrapper owns the shared `condition` state instead.
 */
export function RosterSectionClient({ rows }: RosterSectionClientProps) {
  const [condition, setCondition] = React.useState<RiskCondition | null>(null);

  function handleFilter(next: RiskCondition) {
    // Toggle behavior: clicking the already-active chip clears the filter.
    setCondition((prev) => (prev === next ? null : next));
  }

  return (
    <>
      {rows.length > 0 && <RiskRibbon rows={rows} onFilter={handleFilter} />}
      <Card>
        <CardContent className="py-4">
          <h2 className="mb-4 text-base font-semibold tracking-tight text-foreground">
            Mis atletas
          </h2>
          <AthleteRosterTable rows={rows} filterCondition={condition} />
        </CardContent>
      </Card>
    </>
  );
}
