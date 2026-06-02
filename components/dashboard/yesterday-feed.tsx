import * as React from "react";
import Link from "next/link";
import { Footprints, Bike, Waves, Activity } from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { AthleteAvatar } from "@/components/domain/athlete-avatar";
import { sportToDiscipline, sportLabel } from "@/lib/strava/discipline";

interface FeedRow {
  activityId: number;
  athleteId: string;
  athleteFirstName: string;
  athleteLastName: string;
  photoPath: string | null;
  sportType: string | null;
  distanceM: number | null;
  movingTimeS: number | null;
  tss: number | null;
}

function formatDistance(m: number | null): string {
  if (m == null) return "—";
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m)} m`;
}

function formatDuration(s: number | null): string {
  if (s == null) return "—";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}min`;
  return `${m}min`;
}

function SportIcon({ sport }: { sport: string | null }) {
  const disc = sportToDiscipline(sport);
  const cls = "size-3.5 shrink-0 text-muted-foreground";
  if (disc === "carrera") return <Footprints className={cls} aria-hidden />;
  if (disc === "ciclismo") return <Bike className={cls} aria-hidden />;
  if (disc === "natacion") return <Waves className={cls} aria-hidden />;
  return <Activity className={cls} aria-hidden />;
}

async function fetchYesterdayActivities(coachId: string): Promise<FeedRow[]> {
  const supabase = await createClient();

  // yesterday window in ISO format — Supabase/Postgres uses UTC; we filter on
  // start_date_local which stores the local timestamp already offset-corrected.
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const gte = yesterday.toISOString();
  const lt = today.toISOString();

  const { data, error } = await supabase
    .from("strava_activities")
    .select(
      `
      id,
      athlete_id,
      sport_type,
      distance_m,
      moving_time_s,
      tss,
      athletes!inner (
        id,
        first_name,
        last_name,
        photo_path,
        coach_id
      )
    `,
    )
    .gte("start_date_local", gte)
    .lt("start_date_local", lt)
    .eq("athletes.coach_id", coachId)
    .order("start_date_local", { ascending: false })
    .limit(20);

  if (error || !data) {
    if (error) console.error("[YesterdayFeed]", error);
    return [];
  }

  type RawRow = {
    id: number;
    athlete_id: string;
    sport_type: string | null;
    distance_m: number | null;
    moving_time_s: number | null;
    tss: number | null;
    athletes: {
      id: string;
      first_name: string;
      last_name: string;
      photo_path: string | null;
      coach_id: string;
    } | {
      id: string;
      first_name: string;
      last_name: string;
      photo_path: string | null;
      coach_id: string;
    }[];
  };

  return (data as unknown as RawRow[]).map((r) => {
    const ath = Array.isArray(r.athletes) ? r.athletes[0] : r.athletes;
    return {
      activityId: r.id,
      athleteId: r.athlete_id,
      athleteFirstName: ath?.first_name ?? "",
      athleteLastName: ath?.last_name ?? "",
      photoPath: ath?.photo_path ?? null,
      sportType: r.sport_type,
      distanceM: r.distance_m,
      movingTimeS: r.moving_time_s,
      tss: r.tss,
    };
  });
}

interface YesterdayFeedProps {
  coachId: string;
}

export async function YesterdayFeed({ coachId }: YesterdayFeedProps) {
  const rows = await fetchYesterdayActivities(coachId);

  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Ningún atleta registró actividades ayer.
      </p>
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {rows.map((r) => {
        const disc = sportToDiscipline(r.sportType);
        const discClass =
          disc === "carrera"
            ? "text-discipline-carrera border-discipline-carrera/40 bg-discipline-carrera/10"
            : disc === "ciclismo"
              ? "text-discipline-ciclismo border-discipline-ciclismo/40 bg-discipline-ciclismo/10"
              : disc === "natacion"
                ? "text-discipline-natacion border-discipline-natacion/40 bg-discipline-natacion/10"
                : "text-muted-foreground border-border bg-muted";

        return (
          <li key={r.activityId}>
            <Link
              href={`/athletes/${r.athleteId}`}
              className="flex h-12 items-center gap-3 px-1 text-sm hover:bg-muted/50 transition-colors"
            >
              <AthleteAvatar
                firstName={r.athleteFirstName}
                lastName={r.athleteLastName}
                size="sm"
                photoUrl={null}
              />
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                {r.athleteFirstName} {r.athleteLastName}
              </span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <SportIcon sport={r.sportType} />
                <span className="hidden sm:inline">
                  {sportLabel(r.sportType)}
                </span>
              </span>
              <span className="hidden w-16 text-right font-mono text-xs tabular-nums text-muted-foreground sm:block">
                {formatDistance(r.distanceM)}
              </span>
              <span className="hidden w-14 text-right font-mono text-xs tabular-nums text-muted-foreground sm:block">
                {formatDuration(r.movingTimeS)}
              </span>
              {r.tss != null ? (
                <Badge
                  variant="outline"
                  className={`font-mono text-[10px] tabular-nums ${discClass}`}
                >
                  {Math.round(r.tss)} TSS
                </Badge>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
