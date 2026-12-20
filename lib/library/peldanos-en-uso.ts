/**
 * ¿ESTÁ EN USO? — un peldaño (`workouts.id`) o una pieza (`workout_sessions.id`)
 * que el plan de un atleta o de un grupo ya referencia. UN sitio para las dos
 * preguntas (antes vivía solo la de los peldaños, en `sustituir-peldano.ts`,
 * que la re-exporta).
 *
 * Por qué importa: `workout_assignments.workout_id`, `group_plan_slots.workout_id`,
 * `workout_assignments.session_id` y sus `override_*_session_id` son ON DELETE
 * SET NULL. Borrar lo que está en uso no falla: deja al atleta con el hueco
 * vacío, en silencio. Lo usan:
 *   · sustituir en su sitio (`sustituir-peldano.ts`), rehacer los de máquina,
 *     las etiquetas «En uso» de la rejilla y la ventana;
 *   · los «Deshacer» que BORRAN algo nuevo: `deshacerPeldanoCore`
 *     (`catalog-cell-core.ts`), el de «Meter un entreno»
 *     (`app/(app)/library/escribir-entreno-actions.ts`, peldaño y piezas) y el
 *     de la transición (`transiciones-actions.ts`). Días después, desde
 *     «Últimos cambios», lo nuevo ya puede estar puesto: se niegan sin escribir.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

type Db = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El «no» de un deshacer que borraría algo puesto en el plan. */
export function noSeDeshaceEnUso(veces: number): string {
  return `Está en el plan de tus atletas (${veces} ${veces === 1 ? "sesión" : "sesiones"}): no lo deshago.`;
}

/**
 * Los peldaños de `ids` que están EN USO: los referencia alguna sesión puesta
 * a un atleta (`workout_assignments`) o algún hueco vivo del plan de un grupo
 * (`group_plan_slots` sin `borrado_en`). Medido el 16-oct: el 2565 está en un
 * hueco de grupo sin ninguna asignación, y mirar solo las asignaciones lo daba
 * por libre. `veces`: cuántas referencias tiene cada uno.
 */
export async function peldanosEnUso(
  supabase: Db,
  ids: readonly number[],
): Promise<{ ok: true; data: Set<number>; veces: Map<number, number> } | { ok: false; error: string }> {
  if (ids.length === 0) return { ok: true, data: new Set(), veces: new Map() };
  const [asignadas, deGrupo] = await Promise.all([
    supabase.from("workout_assignments").select("workout_id").in("workout_id", [...ids]),
    supabase.from("group_plan_slots").select("workout_id").in("workout_id", [...ids]).is("borrado_en", null),
  ]);
  if (asignadas.error || deGrupo.error) {
    return { ok: false, error: "No se ha podido comprobar qué peldaños están en uso. La consulta falló." };
  }
  const veces = new Map<number, number>();
  for (const r of [...(asignadas.data ?? []), ...(deGrupo.data ?? [])]) {
    if (r.workout_id != null) veces.set(r.workout_id, (veces.get(r.workout_id) ?? 0) + 1);
  }
  return { ok: true, data: new Set(veces.keys()), veces };
}

// `peldano_suaves` sin desplegar: 42P01 (Postgres) o PGRST205 (PostgREST).
const SIN_TABLA = new Set(["42P01", "PGRST205"]);

/**
 * Cuántas veces está en uso una pieza: sesiones de atleta que la llevan
 * (`session_id`, `override_warmup_session_id`, `override_cooldown_session_id`),
 * niveles de la biblioteca que la tienen colgada
 * (`default_warmup_session_id`, `default_cooldown_session_id`), sin contar
 * `exceptoBloque` (el que se está deshaciendo), y peldaños que la llevan como
 * suave entre bloques (`peldano_suaves`, M16; sin la tabla, cero). Desde las
 * piezas compartidas por firma (fase 6, 20-dic) una pieza recién creada puede
 * estar ya en otros. `total` = todo junto: con más de cero no se borra.
 */
export async function usosDeLaPieza(
  supabase: Db,
  sessionId: string,
  opts: { exceptoBloque?: number } = {},
): Promise<
  { ok: true; asignaciones: number; bloques: number; peldanos: number; total: number } | { ok: false; error: string }
> {
  // Va dentro de un filtro `or(...)`: solo un uuid, nunca texto libre.
  if (!UUID.test(sessionId)) return { ok: false, error: "Pieza no válida." };
  const enAsignacion = `session_id.eq.${sessionId},override_warmup_session_id.eq.${sessionId},override_cooldown_session_id.eq.${sessionId}`;
  const enBloque = `default_warmup_session_id.eq.${sessionId},default_cooldown_session_id.eq.${sessionId}`;
  let bloques = supabase.from("workout_blocks").select("id").or(enBloque);
  if (opts.exceptoBloque != null) bloques = bloques.neq("id", opts.exceptoBloque);
  // `peldano_suaves` aún no está en `database.types.ts`.
  const sinTipos = supabase as unknown as SupabaseClient;
  const [a, b, p] = await Promise.all([
    supabase.from("workout_assignments").select("id").or(enAsignacion).limit(1000),
    bloques.limit(1000),
    sinTipos.from("peldano_suaves").select("workout_id").eq("session_id", sessionId).limit(1000),
  ]);
  const pError = p.error && !SIN_TABLA.has(p.error.code ?? "") ? p.error : null;
  if (a.error || b.error || pError) {
    return { ok: false, error: "No se ha podido comprobar si la pieza está en uso. La consulta falló." };
  }
  const asignaciones = (a.data ?? []).length;
  const nBloques = (b.data ?? []).length;
  const peldanos = p.error ? 0 : (p.data ?? []).length;
  return { ok: true, asignaciones, bloques: nBloques, peldanos, total: asignaciones + nBloques + peldanos };
}
