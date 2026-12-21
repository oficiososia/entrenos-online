import "server-only";

/**
 * bricks-de-las-sesiones-queries.ts — las columnas de brick (`brick_grupo`,
 * `brick_vueltas`, `brick_descanso_s`, migración 20261220140000) de los
 * segmentos de las sesiones MULTIDEPORTE de una semana, para partir un brick
 * en un evento por tramo al mandarlo al reloj (P2-6, `brick-en-tramos.ts`).
 * **Solo lee.** Recibe el cliente: quién lee lo decide quien llama (entrenador
 * o atleta), y la RLS hace el resto.
 *
 * Por qué una lectura aparte y no una columna más en la lectura de las
 * semanas: las columnas aún no están en los tipos generados, y pedir una
 * columna que no existe tumbaría la lectura de TODO el plan. Aquí, si faltan
 * (42703 / PGRST204), no hay bricks posibles —`guardarTransicion` no guarda
 * nada sin la migración— y todo sale como hasta hoy. Solo se pregunta por las
 * sesiones con ≥2 disciplinas: lo normal es no preguntar nada.
 *
 * Lo llama `eventos-de-la-semana.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { esSesionMultideporte, type BrickDeSegmento } from "@/lib/publish/brick-en-tramos";
import type { AssignmentRow } from "@/lib/periodization/queries";

export type LecturaDeBricks =
  | { ok: true; bricks: Map<string, BrickDeSegmento> }
  /** La lectura falló: estas sesiones no se pueden partir (ni mandar enteras: no llegarían). */
  | { ok: false; sesiones: Set<string> };

/** Las sesiones multideporte de esas asignaciones (las únicas que pueden ser un brick). */
export function sesionesMultideporte(asignaciones: readonly AssignmentRow[]): Set<string> {
  return new Set(asignaciones.filter((a) => esSesionMultideporte(a.session)).map((a) => a.session!.id));
}

export async function bricksDeLasSesiones(
  supabase: SupabaseClient,
  asignaciones: readonly AssignmentRow[],
): Promise<LecturaDeBricks> {
  const sesiones = sesionesMultideporte(asignaciones);
  const bricks = new Map<string, BrickDeSegmento>();
  if (sesiones.size === 0) return { ok: true, bricks };
  const { data, error } = await supabase
    .from("session_segments")
    .select("id, brick_grupo, brick_vueltas, brick_descanso_s")
    .in("session_id", [...sesiones]);
  if (error) {
    // Sin la migración no hay bricks: todo como hasta hoy.
    if (error.code === "42703" || error.code === "PGRST204") return { ok: true, bricks };
    console.error("[bricks-de-las-sesiones] lectura", error.message);
    return { ok: false, sesiones };
  }
  for (const f of (data ?? []) as Array<{
    id: string;
    brick_grupo: number | null;
    brick_vueltas: number | null;
    brick_descanso_s: number | null;
  }>) {
    bricks.set(f.id, { grupo: f.brick_grupo, vueltas: f.brick_vueltas, descansoS: f.brick_descanso_s });
  }
  return { ok: true, bricks };
}
