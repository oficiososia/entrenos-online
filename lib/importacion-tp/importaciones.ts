/**
 * LO QUE COMPARTEN APLICAR Y DESHACER UNA IMPORTACIÓN — el error de una
 * operación sobre `tp_importaciones` y la lectura del roster y los grupos del
 * entrenador.
 *
 * Lo llaman `aplicar-core.ts` y `deshacer-core.ts`. Reciben el cliente de
 * Supabase (la RLS decide qué es del entrenador); nada salta RLS ni usa
 * service_role.
 */

import { leerTodas } from "@/lib/actividades/leer";
import { esGruposSinActivar, type SupabaseLike } from "@/lib/grupos/pertenencia";
import { registrarError } from "@/lib/errores-registro";
import type { AtletaDelRoster, GrupoExistente } from "./alta-en-bloque";

type ErrorPg = { code?: string | null; message?: string | null };

/**
 * El error de una operación sobre `tp_importaciones` ya traducido: el fallo
 * anotado en el registro del servidor, con su mensaje para el entrenador.
 */
export function errorDeImportaciones(
  evento: string,
  error: ErrorPg,
  opts: { coachId: string; queIntentaba: string },
): string {
  return registrarError(evento, error, { userId: opts.coachId, queIntentaba: opts.queIntentaba }).mensaje;
}

/**
 * Los atletas (TODOS, también inactivos y de prueba: un duplicado lo es
 * igual) y los grupos del entrenador. PostgREST corta en 1.000 filas sin
 * avisar, así que se pagina (`leerTodas`).
 */
export async function leerRosterYGrupos(
  supabase: SupabaseLike,
  coachId: string,
): Promise<{ ok: true; roster: AtletaDelRoster[]; grupos: GrupoExistente[] } | { ok: false; error: string }> {
  const atletas = await leerTodas<{ id: string; first_name: string; last_name: string; email: string | null }>(
    (desde, hasta) =>
      supabase
        .from("athletes")
        .select("id, first_name, last_name, email")
        .eq("coach_id", coachId)
        .order("id", { ascending: true })
        .range(desde, hasta),
  );
  if (atletas.error) {
    return {
      ok: false,
      error: registrarError("importacion_tp.leer_roster", atletas.error, {
        userId: coachId,
        queIntentaba: "Leer tus atletas para comprobar cuáles ya existen",
      }).mensaje,
    };
  }

  const grupos = await leerTodas<{ id: string; name: string }>((desde, hasta) =>
    supabase
      .from("athlete_groups")
      .select("id, name")
      .eq("coach_id", coachId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  // Sin la migración de grupos no hay grupos: se sigue con la lista vacía y,
  // si una línea pide uno, `crearGrupo` dirá «pendientes de activar».
  if (grupos.error && !esGruposSinActivar(grupos.error)) {
    return {
      ok: false,
      error: registrarError("importacion_tp.leer_grupos", grupos.error, {
        userId: coachId,
        queIntentaba: "Leer tus grupos para comprobar cuáles ya existen",
      }).mensaje,
    };
  }

  return {
    ok: true,
    roster: atletas.filas.map((a) => ({ id: a.id, nombre: a.first_name, apellidos: a.last_name, email: a.email })),
    grupos: grupos.error ? [] : grupos.filas.map((g) => ({ id: g.id, nombre: g.name })),
  };
}
