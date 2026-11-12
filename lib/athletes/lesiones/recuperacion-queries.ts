/**
 * recuperacion-queries.ts — LA RECUPERACIÓN DE UNA LESIÓN, del lado del
 * entrenador (decisión del dueño del 12-nov-2026, docs/specs/lesiones/REVISION.md
 * §3.1): el atleta dice «Me he recuperado» en Nexo (`fn_me_he_recuperado`) y
 * aquí se lee esa petición y se contesta.
 *
 *  · `leerRecuperacionesPedidas`: las lesiones abiertas de unos atletas con la
 *    petición sin contestar. Consulta APARTE de `INJURY_COLUMNS` a propósito:
 *    sin la migración 20261112100000 falla con 42703 y aquí eso es «nada
 *    pedido», sin tumbar la lectura de siempre de las lesiones.
 *  · `confirmarRecuperacion`: el «Dar el alta» de siempre con fecha de hoy
 *    (`darElAltaGuardada`). No toca el plan: lo adaptado se devuelve a mano
 *    («Devolver» del banner).
 *  · `aunNoRecuperado`: borra la petición y anota el «Aún no» (el trigger de
 *    la migración solo deja al entrenador borrarla, nunca ponerla).
 *
 * Lo llaman `lo-ya-puesto-queries.ts` (el banner), `roster-queries.ts` (el
 * chip «Dice recuperado») y `app/(app)/athletes/[id]/lo-ya-puesto-actions.ts`.
 */

import { darElAltaGuardada } from "@/lib/athletes/lesiones/lesiones-escritura";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseLike = any;

type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

export interface RecuperacionPedida {
  injuryId: string;
  athleteId: string;
  /** Cuándo lo dijo (timestamptz). */
  pedidaEn: string;
}

/** ¿El error es «aún no existe la columna / la tabla»? Entonces no hay nada pedido. */
function sinLaMigracion(e: { code?: string | null } | null | undefined): boolean {
  return ["42703", "PGRST204", "42P01", "PGRST205"].includes(e?.code ?? "");
}

/**
 * Las peticiones sin contestar de esos atletas (lesiones abiertas). Fail-soft:
 * sin la migración, ninguna; otro fallo, `ok: false` (no se hace pasar por
 * «nadie lo ha pedido»).
 */
export async function leerRecuperacionesPedidas(
  supabase: SupabaseLike,
  athleteIds: readonly string[],
): Promise<Resultado<RecuperacionPedida[]>> {
  if (athleteIds.length === 0) return { ok: true, data: [] };
  const fuera: RecuperacionPedida[] = [];
  for (let i = 0; i < athleteIds.length; i += 200) {
    const { data, error } = await supabase
      .from("athlete_injuries")
      .select("id, athlete_id, recuperacion_pedida_en")
      .in("athlete_id", athleteIds.slice(i, i + 200))
      .neq("status", "historica")
      .not("recuperacion_pedida_en", "is", null);
    if (error) {
      if (sinLaMigracion(error)) return { ok: true, data: [] };
      console.error("[recuperacion] leer:", error.message);
      return { ok: false, error: "No he podido leer si alguien dice que se ha recuperado." };
    }
    for (const r of (data ?? []) as Array<{ id: string; athlete_id: string; recuperacion_pedida_en: string }>) {
      fuera.push({ injuryId: r.id, athleteId: r.athlete_id, pedidaEn: r.recuperacion_pedida_en });
    }
  }
  return { ok: true, data: fuera };
}

/** «Confirmar alta»: el alta de siempre, hoy. Lo adaptado sigue: se devuelve a mano. */
export async function confirmarRecuperacion(supabase: SupabaseLike, injuryId: string, athleteId: string, hoy: string): Promise<Resultado<null>> {
  return darElAltaGuardada(supabase, injuryId, athleteId, hoy, hoy);
}

/** «Aún no»: la petición se borra y queda cuándo dijo que no. La lesión sigue igual. */
export async function aunNoRecuperado(supabase: SupabaseLike, injuryId: string, athleteId: string): Promise<Resultado<null>> {
  const { data, error } = await supabase
    .from("athlete_injuries")
    .update({ recuperacion_pedida_en: null, recuperacion_rechazada_en: new Date().toISOString() })
    .eq("id", injuryId)
    .eq("athlete_id", athleteId)
    .select("id");
  if (error) {
    if (sinLaMigracion(error)) return { ok: false, error: "Falta la migración de la recuperación (16-lesiones.sql)." };
    console.error("[recuperacion] aún no:", error.message);
    return { ok: false, error: "No he podido guardarlo." };
  }
  if (!data || (data as unknown[]).length === 0) return { ok: false, error: "No encuentro esa lesión." };
  return { ok: true, data: null };
}
