/**
 * GET /api/library/tags: devuelve todas las etiquetas de entrenos ordenadas por
 * dimensión y nombre, para los filtros del panel de entrenos.
 *
 * Lo llama por fetch components/periodization/workouts-side-panel.tsx.
 */

import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/library/tags
 *
 * Returns all workout tags, ordered by dimension and label.
 * Used to populate filter chips in the workouts side panel.
 *
 * Returns { tags: WorkoutTag[] }
 */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workout_tags")
    .select("id, code, label, dimension")
    .order("dimension", { ascending: true })
    .order("label", { ascending: true });

  if (error) {
    console.error("[GET /api/library/tags]", error);
    return NextResponse.json({ error: "Error cargando tags." }, { status: 500 });
  }

  return NextResponse.json({ tags: data ?? [] });
}
