/**
 * LO QUE COMPARTEN APLICAR Y DESHACER UNA IMPORTACIÓN — la fila de
 * `tp_importaciones`, el error de «falta aplicar la migración» y la lectura del
 * roster y los grupos del entrenador.
 *
 * Lo llaman `aplicar-core.ts` y `deshacer-core.ts`. Reciben el cliente de
 * Supabase (la RLS decide qué es del entrenador); nada salta RLS ni usa
 * service_role.
 *
 * ## Sin la migración, un error EXPLÍCITO
 *
 * `tp_importaciones` la crea `20261014100100_importaciones_tp.sql`, que aplica
 * el dueño a mano. Si el código está desplegado y la tabla no (PGRST205 /
 * 42P01), aplicar y deshacer devuelven «falta aplicar la migración …»: nunca
 * se traga ni se enseña como «no hay importaciones» (un error de lectura
 * pintado como «no hay datos» es la avería que más veces se ha repetido en
 * este repo).
 */

import { leerTodas } from "@/lib/actividades/leer";
import { isMissingRelationError } from "@/lib/periodization/validation-queue";
import { esGruposSinActivar, type SupabaseLike } from "@/lib/grupos/pertenencia";
import { registrarError } from "@/lib/errores-registro";
import type { AtletaDelRoster, GrupoExistente } from "./alta-en-bloque";

export const MIGRACION_IMPORTACIONES = "20261014100100_importaciones_tp.sql";

type ErrorPg = { code?: string | null; message?: string | null } | null | undefined;

/** ¿La tabla `tp_importaciones` no existe todavía? */
export function faltaLaMigracion(error: ErrorPg): boolean {
  if (!error) return false;
  return isMissingRelationError({ code: error.code ?? "", message: error.message ?? "" });
}

export const MENSAJE_FALTA_LA_MIGRACION =
  `Falta aplicar la migración ${MIGRACION_IMPORTACIONES} en la base de datos: sin ella no puedo apuntar la importación (ni, por tanto, deshacerla). No se ha creado nada.`;

/**
 * El error de una operación sobre `tp_importaciones` ya traducido: la
 * migración que falta, o el fallo anotado en el registro del servidor.
 */
export function errorDeImportaciones(
  evento: string,
  error: NonNullable<ErrorPg>,
  opts: { coachId: string; queIntentaba: string },
): string {
  if (faltaLaMigracion(error)) return MENSAJE_FALTA_LA_MIGRACION;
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
