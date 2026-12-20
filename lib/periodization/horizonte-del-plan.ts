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
 * `supabase/migrations/20261011100600_horizonte_activo_por_plan.sql`.
 * Mientras no esté aplicada la lectura falla (42703) y esto devuelve `false`:
 * el comportamiento es exactamente el de la variable sola. Cualquier otro
 * fallo, igual: ante la duda, apagado (el comportamiento de siempre).
 *
 * TERCER CAMINO (fase 9, decisión 20, 20-dic-2026): «Semanas por delante» en
 * la cabecera de la Temporada (`periodizations.horizonte_semanas`, migración
 * 20261220140000) enciende también el horizonte de ESE plan, y con ese
 * número (`horizonteDelPlan`): el reloj manda las semanas del horizonte, así
 * que el calendario tiene que tenerlas escritas. Guardar el ajuste es el acto
 * deliberado. Sin esa columna se lee solo `horizonte_activo`, como antes.
 *
 * Lo usan `fillFotoGridCore` (qué semanas reciben calendario),
 * `materializarSemanasDelHorizonte` (materializar al abrir) y la página del
 * plan (si pinta semanas «Previstas» y monta la materialización al abrir).
 */

import { isHorizonteEnabled, resolverHorizonte, type Horizonte } from "./doctrina-horizonte";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

interface MarcasDelPlan {
  horizonte_activo?: boolean | null;
  horizonte_semanas?: number | null;
}

/** ¿El error es «no existe la columna»? (42703, o PGRST204 con la caché de PostgREST sin recargar). */
function faltaColumna(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === "42703" || error?.code === "PGRST204" || /column .*does not exist/i.test(error?.message ?? "");
}

/** Las dos marcas del plan; sin `horizonte_semanas` (migración sin aplicar), solo la primera. Nunca lanza. */
async function leerMarcas(supabase: SupabaseLike, periodizationId: string): Promise<MarcasDelPlan | null> {
  try {
    const leer = (cols: string) => supabase.from("periodizations").select(cols).eq("id", periodizationId).maybeSingle();
    let { data, error } = await leer("horizonte_activo, horizonte_semanas");
    if (error && faltaColumna(error)) ({ data, error } = await leer("horizonte_activo"));
    if (error) return null;
    return (data as MarcasDelPlan | null) ?? null;
  } catch {
    return null;
  }
}

/** «Semanas por delante» usable: entero 1–8. */
function semanasDelAjuste(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 8 ? v : null;
}

/** ¿Horizonte encendido para este plan? Nunca lanza. */
export async function horizonteActivoDelPlan(
  supabase: SupabaseLike,
  periodizationId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  if (isHorizonteEnabled(env)) return true;
  const m = await leerMarcas(supabase, periodizationId);
  return m?.horizonte_activo === true || semanasDelAjuste(m?.horizonte_semanas) != null;
}

/**
 * El horizonte del plan: si está encendido y con cuántas semanas («Semanas por
 * delante» del plan; si no, la doctrina). Para quien hoy llama a
 * `horizonteActivoDelPlan` + `resolverHorizonte()` por separado. Nunca lanza.
 */
export async function horizonteDelPlan(
  supabase: SupabaseLike,
  periodizationId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<{ activo: boolean; horizonte: Horizonte }> {
  const m = await leerMarcas(supabase, periodizationId);
  const semanas = semanasDelAjuste(m?.horizonte_semanas);
  return {
    activo: isHorizonteEnabled(env) || m?.horizonte_activo === true || semanas != null,
    horizonte: resolverHorizonte({ horizonte_semanas: semanas }),
  };
}
