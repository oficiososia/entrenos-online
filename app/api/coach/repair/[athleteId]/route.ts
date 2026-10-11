/**
 * POST /api/coach/repair/[athleteId]: relanza el emparejado automático de actividades
 * de Strava con asignaciones sobre las actividades no manuales del atleta.
 *
 * Lo llama por fetch components/strava/activities-table.tsx.
 */

import { NextResponse, type NextRequest } from "next/server";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * POST /api/coach/repair/[athleteId]
 *
 * Re-runs the persistent pairing trigger (auto_match_activity_to_assignment)
 * over every non-manual `strava_activities` row belonging to `athleteId`. RLS
 * ensures the current coach owns the athlete — if not, no rows match.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ athleteId: string }> },
) {
  await requireUser();
  const { athleteId } = await params;
  const supabase = await createClient();

  // Verify coach owns the athlete via RLS (athletes.coach_id = auth.uid()).
  const { data: athlete, error: athleteErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .maybeSingle();
  if (athleteErr) {
    return NextResponse.json(
      { ok: false, error: athleteErr.message },
      { status: 500 },
    );
  }
  if (!athlete) {
    return NextResponse.json(
      { ok: false, error: "Atleta no encontrado o sin permiso." },
      { status: 404 },
    );
  }

  const { data: rows, error: listErr } = await supabase
    .from("strava_activities")
    .select("id")
    .eq("athlete_id", athleteId)
    .eq("manual_pair", false);
  if (listErr) {
    console.error("[coach.repair] list", listErr);
    return NextResponse.json(
      { ok: false, error: listErr.message },
      { status: 500 },
    );
  }

  let repaired = 0;
  let failed = 0;
  for (const r of rows ?? []) {
    const id = r.id as number;
    const { error } = await supabase.rpc("auto_match_activity_to_assignment", {
      p_activity_id: id,
    });
    if (error) {
      failed++;
      console.warn("[coach.repair] rpc", id, error.message);
    } else {
      repaired++;
    }
  }

  return NextResponse.json({ ok: true, repaired, failed });
}
