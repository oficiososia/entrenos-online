/**
 * GET /api/search: búsqueda global de atletas, periodizaciones y bloques del catálogo
 * para la paleta de comandos. Endpoint fino sobre lib/search/global-search.ts; usa la
 * sesión del entrenador, así que la RLS acota los resultados.
 *
 * Lo llama por fetch components/layout/command-palette.tsx.
 */

import { NextResponse } from "next/server";

import { coachDeLaRuta } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  emptyGlobalSearchResults,
  runGlobalSearch,
} from "@/lib/search/global-search";

/**
 * GET /api/search?q=<texto>
 *
 * Búsqueda global de contenido para la paleta ⌘K
 * (components/layout/command-palette.tsx): atletas, periodizaciones y bloques
 * del catálogo. Resuelve la fricción #7 del diagnóstico de autoría directa
 * (docs/specs/autoria-directa-entrenador/diagnostico.md §3).
 *
 * Endpoint FINO: toda la lógica vive en lib/search/global-search.ts. Usa el
 * client de sesión (lib/supabase/server) → la RLS acota atletas y planes al
 * coach autenticado; sin service role. Sin cache: son datos vivos y la UI ya
 * corta por debajo de GLOBAL_SEARCH_MIN_QUERY_LENGTH (aquí se repite la
 * guarda por si llaman al endpoint directamente).
 */
export async function GET(request: Request): Promise<Response> {
  // Solo entrenadores (auditoría oct-2026, A3): 401 sin sesión, 403 a un atleta.
  const puerta = await coachDeLaRuta();
  if (puerta.respuesta) return puerta.respuesta;
  const user = puerta.user;

  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (q.trim().length < GLOBAL_SEARCH_MIN_QUERY_LENGTH) {
    return NextResponse.json(emptyGlobalSearchResults());
  }

  const supabase = await createClient();
  const results = await runGlobalSearch(q, user.id, supabase);
  return NextResponse.json(results);
}
