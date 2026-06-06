import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { fetchSuggestedWorkouts } from "@/lib/periodization/queries";

/**
 * GET /api/library/workouts
 *
 * Query params:
 *   discipline  — "natacion" | "ciclismo" | "carrera" | "all" (default "all")
 *   level       — numeric athlete level for the given discipline (optional)
 *   q           — free-text search (filters client-side on description/obj_name)
 *   limit       — max results (default 60, max 200)
 *   tags        — CSV of tag codes; blocks must have ALL specified tags
 *
 * Returns { workouts: SuggestedWorkout[] }
 *
 * Lazy-loaded by the workouts side panel after the page has rendered. Keeping
 * it out of the server-render path eliminates the 4-query → 240-row block
 * that was delaying First Contentful Paint on /periodization/[id].
 */
export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  const url = new URL(request.url);
  const discipline = url.searchParams.get("discipline") ?? "all";
  const levelParam = url.searchParams.get("level");
  const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const limitParam = url.searchParams.get("limit");
  const tagsParam = url.searchParams.get("tags") ?? "";

  const limit = Math.min(
    200,
    Math.max(1, parseInt(limitParam ?? "60", 10) || 60),
  );

  // Build the athleteLevels map from the query param
  const athleteLevels: Record<string, number> = {};
  if (levelParam !== null && discipline !== "all") {
    const n = parseInt(levelParam, 10);
    if (!isNaN(n)) {
      athleteLevels[discipline] = n;
    }
  }

  // Parse tag codes CSV — e.g. "tempo,cuesta,fuerza_resistencia"
  const tagCodes = tagsParam
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const workouts = await fetchSuggestedWorkouts({
    athleteLevels,
    disciplineCode: discipline === "all" ? null : discipline,
    limit,
    tagCodes: tagCodes.length > 0 ? tagCodes : undefined,
  });

  // Optional text filter (lightweight, runs in-process — avoids a round-trip
  // for searches the client already has cached).
  const filtered =
    q.length > 0
      ? workouts.filter(
          (w) =>
            w.description.toLowerCase().includes(q) ||
            w.obj_name.toLowerCase().includes(q),
        )
      : workouts;

  return NextResponse.json({ workouts: filtered });
}
