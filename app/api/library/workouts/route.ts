/**
 * GET /api/library/workouts: busca entrenos del catálogo con filtros de disciplina,
 * nivel, texto, zona y etiquetas (`fetchSuggestedWorkouts`). Se carga en diferido
 * para sacarlo del render de servidor de /periodization/[id].
 *
 * Lo llaman por fetch components/periodization/ (workouts-side-panel, buscador-de-biblioteca,
 * add-assignment-sheet).
 */

import { NextResponse } from "next/server";

import { coachDeLaRuta } from "@/lib/auth";
import { fetchSuggestedWorkouts } from "@/lib/periodization/queries";
import { nivelesDeLaUrl } from "@/lib/periodization/url-del-catalogo";

/**
 * GET /api/library/workouts
 *
 * Query params:
 *   discipline  — "natacion" | "ciclismo" | "carrera" | "all" (default "all")
 *   niveles     — nivel del atleta POR disciplina, «natacion:8,ciclismo:6»: cada
 *                 disciplina se filtra a su nivel, también con «all»
 *                 (`urlDelCatalogo`, lib/periodization/url-del-catalogo.ts)
 *   level       — (antiguo) nivel de la disciplina elegida
 *   q           — búsqueda libre sobre description / obj_name. SE APLICA EN LA
 *                 CONSULTA (ver fetchSuggestedWorkouts), no sobre lo ya traído:
 *                 filtrar después del `limit` hacía que "continuo" devolviera 0
 *                 con 94 entrenos en el catálogo que lo contienen.
 *   zone        — "Z1".."Z8"; también en la consulta, por el mismo motivo
 *   objective   — `objectives.code` (el «tipo» del selector del hueco); en la consulta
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
  // Solo entrenadores (auditoría oct-2026, A3): 401 sin sesión, 403 a un atleta.
  const puerta = await coachDeLaRuta();
  if (puerta.respuesta) return puerta.respuesta;

  const url = new URL(request.url);
  const discipline = url.searchParams.get("discipline") ?? "all";
  // Sin `toLowerCase()`: el predicado es `ilike`, que ya ignora mayúsculas —
  // bajarlo aquí solo servía al filtro en JS que este endpoint ya no hace.
  const q = url.searchParams.get("q")?.trim() ?? "";
  const zone = url.searchParams.get("zone")?.trim() ?? "";
  const objective = url.searchParams.get("objective")?.trim() ?? "";
  const limitParam = url.searchParams.get("limit");
  const tagsParam = url.searchParams.get("tags") ?? "";

  const limit = Math.min(
    200,
    Math.max(1, parseInt(limitParam ?? "60", 10) || 60),
  );

  // El nivel de CADA disciplina (`niveles=`, y `level` de las llamadas
  // antiguas): también con «Todas», cada disciplina a su nivel.
  const athleteLevels = nivelesDeLaUrl(url.searchParams);

  // Parse tag codes CSV — e.g. "tempo,cuesta,fuerza_resistencia"
  const tagCodes = tagsParam
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const workouts = await fetchSuggestedWorkouts({
    athleteLevels,
    disciplineCode: discipline === "all" ? null : discipline,
    zoneCode: zone === "" || zone === "all" ? null : zone,
    objectiveCode: objective === "" ? null : objective,
    searchText: q === "" ? null : q,
    limit,
    tagCodes: tagCodes.length > 0 ? tagCodes : undefined,
  });

  return NextResponse.json({ workouts });
}
