import "server-only";

/**
 * LAS SERIES DE LAS SESIONES-PIEZA, leídas de la base — el único trozo con BD
 * de toda la composición del entreno.
 *
 * Por qué hace falta: sus 2.716 asignaciones son «celda suelta», y el
 * calentamiento NO viaja dentro de ellas. El bloque solo guarda un
 * `default_warmup_session_id`, y las series de esa pieza viven en
 * `session_segments`. Sin esta lectura, el entreno sale con el principal a
 * secas — que es como salía hasta el 2026-08-28.
 *
 * Vive aparte y no dentro de `zwo-export.ts` porque tiene DOS consumidores que
 * no se pueden permitir divergir: el FICHERO que él se descarga
 * (`lib/export/zwo-export.ts`) y el ENVÍO al calendario del atleta
 * (`app/(app)/periodization/publish-icu-actions.ts`). Cuando estaba escondida
 * en el export, el envío no la tenía y por eso mandaba el entreno amputado.
 *
 * UNA CONSULTA POR LOTE, no una por asignación: quien llama junta los ids de
 * toda la semana (o del plan entero) con `sesionesPiezaDe` y pide una vez.
 *
 * Un fallo de lectura NO se sirve como «no hay calentamiento» (P0 de esta
 * casa): se registra y se devuelve el mapa vacío, con lo que el entreno sale
 * con el principal —igual que antes— en vez de mentir en silencio.
 */

import type { NotacionesPorSesion } from "@/lib/publish/piezas-de-asignacion";

/**
 * Las series (en orden) de cada sesión-pieza pedida, indexadas por su id.
 *
 * `import()` diferido a propósito: el cliente de Supabase arrastra
 * `next/headers`, que solo existe dentro de una petición. Cargándolo aquí —y
 * solo cuando de verdad hay piezas que leer— este módulo se puede seguir
 * importando en un test sin montar media petición de Next.
 */
export async function cargarNotacionesDePiezas(
  sessionIds: readonly string[],
): Promise<NotacionesPorSesion> {
  const unicos = [...new Set(sessionIds)];
  if (unicos.length === 0) return new Map();

  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("session_segments")
    .select("session_id, position, custom_description, workouts(description)")
    .in("session_id", unicos)
    .order("position", { ascending: true });

  if (error) {
    console.error("[notaciones-de-piezas] fallo leyendo las sesiones-pieza:", error);
    return new Map();
  }

  const porSesion = new Map<string, string[]>();
  for (const fila of (data ?? []) as Array<{
    session_id: string;
    custom_description: string | null;
    workouts: { description: string | null } | Array<{ description: string | null }> | null;
  }>) {
    const embebido = Array.isArray(fila.workouts) ? fila.workouts[0] : fila.workouts;
    const notacion = (embebido?.description ?? fila.custom_description ?? "").trim();
    if (!notacion) continue;
    const previas = porSesion.get(fila.session_id);
    if (previas) previas.push(notacion);
    else porSesion.set(fila.session_id, [notacion]);
  }
  return porSesion;
}
