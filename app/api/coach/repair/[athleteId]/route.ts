/**
 * POST /api/coach/repair/[athleteId]: relanza el emparejado automático de las
 * actividades del atleta (de Strava y de intervals.icu) con sus sesiones, sobre
 * las no emparejadas a mano (`reEmparejarActividades`, lib/actividades).
 *
 * Lo llama por fetch components/strava/activities-table.tsx.
 */

import { NextResponse, type NextRequest } from "next/server";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { reEmparejarActividades } from "@/lib/actividades/emparejar";
import type { ClienteActividades } from "@/lib/actividades/leer";

/**
 * POST /api/coach/repair/[athleteId]
 *
 * Vuelve a pedir el emparejado a la base para cada actividad no manual de
 * `athleteId`, de las dos fuentes. RLS garantiza que el entrenador es el suyo:
 * si no, no sale ninguna fila.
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

  const r = await reEmparejarActividades(supabase as ClienteActividades, athleteId);
  if (!r.ok) {
    console.error("[coach.repair] list", r.error);
    return NextResponse.json({ ok: false, error: r.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, repaired: r.repaired, failed: r.failed });
}
