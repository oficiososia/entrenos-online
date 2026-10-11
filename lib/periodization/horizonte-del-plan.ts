/**
 * horizonte-del-plan.ts — ¿está encendido el horizonte PARA ESTE PLAN?
 *
 * El interruptor global sigue siendo la variable de entorno
 * `MOTOR_HORIZONTE_MATERIALIZACION` (`doctrina-horizonte.ts`). Esto añade un
 * segundo camino, más estrecho: `periodizations.horizonte_activo = true`
 * enciende el horizonte SOLO en ese plan. Sirve para lo que pedía el mapa de
 * la planificación antes de encenderlo para todos: probarlo primero en UN plan
 * real del entrenador, con su Foto hecha, sin tocar los demás.
 *
 * Gana el más permisivo: variable encendida ⇒ todos los planes; variable
 * apagada ⇒ solo los planes con la marca.
 *
 * No hay casilla en la pantalla, a propósito y por el mismo motivo que la
 * variable de entorno (ver `HORIZONTE_ENV_FLAG`): con el horizonte encendido,
 * no abrir el plan tiene consecuencias (la semana entrante se materializa al
 * ABRIRLO; si nadie lo abre, el atleta se queda sin entrenos). Encender un plan
 * es un acto deliberado: `update periodizations set horizonte_activo = true
 * where id = '…'`.
 *
 * DEGRADACIÓN: la columna llega con la migración
 * `supabase/migrations/PROPUESTA_NO_APLICADA_horizonte_activo_por_plan.sql`.
 * Mientras no esté aplicada la lectura falla (42703) y esto devuelve `false`:
 * el comportamiento es exactamente el de la variable sola. Cualquier otro
 * fallo, igual: ante la duda, apagado (el comportamiento de siempre).
 *
 * Lo usan `fillFotoGridCore` (qué semanas reciben calendario),
 * `materializarSemanasDelHorizonte` (materializar al abrir) y la página del
 * plan (si pinta semanas «Previstas» y monta la materialización al abrir).
 */

import { isHorizonteEnabled } from "./doctrina-horizonte";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/** ¿Horizonte encendido para este plan? Nunca lanza. */
export async function horizonteActivoDelPlan(
  supabase: SupabaseLike,
  periodizationId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  if (isHorizonteEnabled(env)) return true;
  try {
    const { data, error } = await supabase
      .from("periodizations")
      .select("horizonte_activo")
      .eq("id", periodizationId)
      .maybeSingle();
    if (error) return false;
    return (data as { horizonte_activo?: boolean | null } | null)?.horizonte_activo === true;
  } catch {
    return false;
  }
}
