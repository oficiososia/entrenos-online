/**
 * GET /api/library/recent-workouts: devuelve los entrenos asignados más recientes de
 * una periodización (`periodizationId`, `limit`) con `fetchRecentAssignedWorkouts`,
 * sin tocar el catálogo entero.
 *
 * Lo llama por fetch components/periodization/buscador-de-biblioteca.tsx (sección «Recientes»).
 */

import { NextResponse } from "next/server";

import { coachDeLaRuta } from "@/lib/auth";
import { fetchRecentAssignedWorkouts } from "@/lib/periodization/queries";

/**
 * GET /api/library/recent-workouts
 *
 * Query params:
 *   periodizationId — required, UUID de la periodización a la que acotar "recientes"
 *   limit           — máximo de workouts distintos a devolver (default 6, max 20)
 *
 * Returns { workouts: SuggestedWorkout[] }
 *
 * Alimenta la sección "Recientes" del buscador del panel del hueco
 * (components/periodization/buscador-de-biblioteca.tsx), Fase 2 de "autoría
 * directa del entrenador" (docs/specs/autoria-directa-entrenador/
 * diagnostico.md, fricción #5). A diferencia de /api/library/workouts, esta
 * ruta NUNCA toca el catálogo entero — fetchRecentAssignedWorkouts resuelve
 * primero <= `limit` ids desde `workout_assignments` y solo entonces pide su
 * metadata.
 */
export async function GET(request: Request): Promise<Response> {
  // Solo entrenadores (auditoría oct-2026, A3): 401 sin sesión, 403 a un atleta.
  const puerta = await coachDeLaRuta();
  if (puerta.respuesta) return puerta.respuesta;

  const url = new URL(request.url);
  const periodizationId = url.searchParams.get("periodizationId");
  if (!periodizationId) {
    return NextResponse.json(
      { error: "Falta periodizationId." },
      { status: 400 },
    );
  }

  const limitParam = url.searchParams.get("limit");
  const limit = Math.min(
    20,
    Math.max(1, parseInt(limitParam ?? "6", 10) || 6),
  );

  const workouts = await fetchRecentAssignedWorkouts({
    periodizationId,
    limit,
  });

  return NextResponse.json({ workouts });
}
