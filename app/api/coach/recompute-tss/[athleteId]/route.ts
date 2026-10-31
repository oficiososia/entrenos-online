/**
 * POST /api/coach/recompute-tss/[athleteId]: recalcula TSS e IF de todas las
 * actividades del atleta (de cualquier fuente) con `backfillTssForAthlete` (lib/carga).
 *
 * Lo llaman por fetch components/athletes/athlete-thresholds-card.tsx (tras editar
 * umbrales) y components/carga/activities-table.tsx.
 */

import { NextResponse, type NextRequest } from "next/server";

import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { backfillTssForAthlete } from "@/lib/actividades/metrics-backfill";

/**
 * POST /api/coach/recompute-tss/[athleteId]
 *
 * Force-recomputes TSS/IF for every activity (any source) of `athleteId`. The coach
 * triggers this after editing the athlete's physiology thresholds. RLS scopes
 * the writes to athletes the coach owns.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ athleteId: string }> },
) {
  // Solo entrenadores (auditoría oct-2026, A3): 403 a una cuenta de atleta.
  const puerta = await coachDeLaRuta({ sinSesion: "login" });
  if (puerta.respuesta) return puerta.respuesta;
  const { athleteId } = await params;
  const supabase = await createClient();

  // Verify the coach can see this athlete (RLS will hide rows from others).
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

  const result = await backfillTssForAthlete(supabase, athleteId, {
    forceAll: true,
  });
  return NextResponse.json({ ok: true, ...result });
}
