import * as React from "react";

import { requireUser } from "@/lib/auth";
import {
  computeAgeYears,
  fetchAthletesList,
} from "@/lib/athletes/queries";
import { AthletesFilters } from "@/components/athletes/athletes-filters";
import { AthletesTable } from "@/components/athletes/athletes-table";
import { NewAthleteDialog } from "@/components/athletes/new-athlete-dialog";
import { AthletesEmptyTrigger } from "@/components/athletes/athletes-empty-trigger";

type RawSearchParams = Record<string, string | string[] | undefined>;

interface AthletesPageProps {
  searchParams: Promise<RawSearchParams>;
}

function parseSearchParams(raw: RawSearchParams): {
  q: string;
  onlyActive: boolean;
} {
  const q = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const active = Array.isArray(raw.active) ? raw.active[0] : raw.active;
  return {
    q: (q ?? "").toString().slice(0, 200),
    onlyActive: active !== "0",
  };
}

export default async function AthletesPage({
  searchParams,
}: AthletesPageProps) {
  await requireUser();
  const raw = await searchParams;
  const filters = parseSearchParams(raw);

  const { rows, totalActive, totalAll } = await fetchAthletesList(filters);

  const rowsVM = rows.map((r) => ({
    id: r.id,
    first_name: r.first_name,
    last_name: r.last_name,
    email: r.email,
    age: computeAgeYears(r.birthdate),
    is_active: r.is_active,
    levels: r.levels,
    available_days: r.available_days,
    weekly_hours_target: r.weekly_hours_target,
    photo_url: r.photo_url,
  }));

  const hasActiveFilters = filters.q.length > 0 || !filters.onlyActive;

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Atletas
          </h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono tabular-nums text-foreground">
              {totalActive.toLocaleString("es-ES")}
            </span>{" "}
            atletas activos ·{" "}
            <span className="font-mono tabular-nums">
              {totalAll.toLocaleString("es-ES")}
            </span>{" "}
            total
          </p>
        </div>
        <NewAthleteDialog />
      </div>

      {totalAll === 0 ? (
        <AthletesEmptyTrigger />
      ) : (
        <AthletesFilters
          initialQ={filters.q}
          initialOnlyActive={filters.onlyActive}
        />
      )}

      {totalAll > 0 ? (
        <AthletesTable rows={rowsVM} hasActiveFilters={hasActiveFilters} />
      ) : null}
    </div>
  );
}
