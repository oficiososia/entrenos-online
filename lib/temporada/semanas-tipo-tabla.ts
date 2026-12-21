/**
 * lib/temporada/semanas-tipo-tabla.ts — LA TABLA `semanas_tipo` (fase 12,
 * decisión 14): el ÚNICO sitio que la lee y la escribe. La migración
 * `20261223100000_semanas_tipo` puede NO estar aplicada: todo degrada ante
 * 42P01/PGRST205 (`isMissingRelationError`) a `sin_tabla`, y quien llama sigue
 * por el camino de siempre. Nunca lanza.
 *
 *   · `leerSemanasTipoDeLaTabla(supabase, planIds)` — las filas de esos planes
 *     (`periodization_id`) y las del entrenador autenticado (`coach_id`; la RLS
 *     `coach_id = auth.uid()` filtra), como `SesionTipo`. Lo usa
 *     `semana-tipo-herencia-queries.ts` (los niveles temporada, grupo y
 *     entrenador).
 *   · `reflejarPinesDelPlan(supabase, planId)` — ESCRITURA DOBLE mientras
 *     conviven las dos tablas. Los editores (rejilla de pines, tarjeta del
 *     grupo, siembra al crear el plan, clonar, plantillas) siguen escribiendo
 *     en `periodization_day_preferences` —la leen los motores que no se han
 *     cambiado: `assign-catalog-workouts`, `foto-fill-core`, el «＋», el MCP—
 *     y JUSTO DESPUÉS llaman aquí, que rehace las filas de ese plan en
 *     `semanas_tipo` con la MISMA regla que el relleno de la migración (bloque
 *     4b): los pines del plan traducidos con `sesionesDesdeLosPines`, salvo la
 *     temporada de un atleta que sigue a un grupo cuyos pines son copia EXACTA
 *     de los del grupo: esa queda SIN filas y hereda la del grupo. Así la tabla
 *     es siempre lo que daría el relleno en ese momento, y aplicar la
 *     migración con este código no deja una foto vieja.
 *     La regla se evalúa al escribir ESE plan: cambiar la del grupo no
 *     reevalúa las de sus atletas (los que heredan ven el cambio, decisión 6;
 *     en la tabla vieja conservan su copia: es la diferencia del modelo).
 *     Borra y vuelve a insertar (PostgREST no tiene transacción entre las dos):
 *     si el INSERT falla tras el borrado, el plan queda sin filas (= hereda)
 *     hasta la siguiente escritura; se registra en consola.
 *   · `reflejarSinRomper` — lo mismo para los escritores: nunca falla la
 *     acción del entrenador (lo que él guardó ya está en la tabla vieja).
 *
 * La del entrenador (`coach_id`) no se escribe: `coach_week_pattern` no tiene
 * editor desde el 16-oct-2026; sus filas son las del relleno. El bloque
 * (`mesocycle_id`) tampoco: sigue en `mesocycle_week_sessions`.
 *
 * Lo prueba `semanas-tipo-tabla.test.ts`.
 */

import { isMissingRelationError } from "@/lib/errores-de-esquema";
import { leerDayPreferences, type DayPreferenceItem } from "@/lib/periodization/day-preferences";
import { ordenarSesiones, sesionesDesdeLosPines, type SesionTipo } from "@/lib/periodization/mini-semana";
import { filaASesion, sesionAFila } from "@/lib/periodization/mini-semana-queries";

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export const TABLA_SEMANAS_TIPO = "semanas_tipo";

const COLUMNAS = "id, coach_id, periodization_id, day_of_week, orden, discipline, tipo, zonas, caracter, duracion_s, nota";

interface FilaDeLaTabla {
  id: string;
  coach_id: string | null;
  periodization_id: string | null;
  day_of_week: number;
  orden: number;
  discipline: string;
  tipo: string;
  zonas: string | null;
  caracter: string | null;
  duracion_s: number | null;
  nota: string | null;
}

type ErrorBD = { message: string; code: string } | null | undefined;

function aSesion(f: FilaDeLaTabla): SesionTipo | null {
  return filaASesion({ ...f, mesocycle_id: "" });
}

/* -------------------------------------------------------------------------- */
/* Lectura                                                                     */
/* -------------------------------------------------------------------------- */

export type SemanasTipoDeLaTabla =
  | { estado: "sin_tabla" }
  | {
      estado: "ok";
      /** Por plan pedido: sus sesiones (vacío = no tiene la suya), o `null` si no se pudo leer. */
      porPlan: ReadonlyMap<string, SesionTipo[]> | null;
      /** Las del entrenador autenticado (vacío = no tiene), o `null` si no se pudo leer. */
      delEntrenador: SesionTipo[] | null;
    };

/** Las semanas tipo de `planIds` y la del entrenador autenticado, de `semanas_tipo`. */
export async function leerSemanasTipoDeLaTabla(
  supabase: SupabaseLike,
  planIds: readonly string[],
): Promise<SemanasTipoDeLaTabla> {
  try {
    const [planes, entrenador] = await Promise.all([
      planIds.length > 0
        ? supabase.from(TABLA_SEMANAS_TIPO).select(COLUMNAS).in("periodization_id", [...planIds])
        : Promise.resolve({ data: [], error: null }),
      supabase.from(TABLA_SEMANAS_TIPO).select(COLUMNAS).not("coach_id", "is", null),
    ]);
    const ePlanes = planes.error as ErrorBD;
    const eEntrenador = entrenador.error as ErrorBD;
    if (isMissingRelationError(ePlanes) || isMissingRelationError(eEntrenador)) return { estado: "sin_tabla" };
    if (ePlanes) console.error("[leerSemanasTipoDeLaTabla] planes", ePlanes);
    if (eEntrenador) console.error("[leerSemanasTipoDeLaTabla] entrenador", eEntrenador);

    let porPlan: Map<string, SesionTipo[]> | null = null;
    if (!ePlanes) {
      porPlan = new Map(planIds.map((id) => [id, [] as SesionTipo[]]));
      for (const f of (planes.data ?? []) as FilaDeLaTabla[]) {
        const s = f.periodization_id ? aSesion(f) : null;
        if (s) porPlan.get(f.periodization_id!)?.push(s);
      }
      for (const [id, ss] of porPlan) porPlan.set(id, ordenarSesiones(ss));
    }
    const delEntrenador = eEntrenador
      ? null
      : ordenarSesiones(
          ((entrenador.data ?? []) as FilaDeLaTabla[]).flatMap((f) => {
            const s = f.coach_id ? aSesion(f) : null;
            return s ? [s] : [];
          }),
        );
    return { estado: "ok", porPlan, delEntrenador };
  } catch (e) {
    console.error("[leerSemanasTipoDeLaTabla]", e);
    return { estado: "ok", porPlan: null, delEntrenador: null };
  }
}

/* -------------------------------------------------------------------------- */
/* Escritura doble                                                             */
/* -------------------------------------------------------------------------- */

/** La firma de unos pines (disciplina, tipo, día), sin orden: la de la migración. PURA. */
function firma(pines: readonly DayPreferenceItem[]): string {
  return pines
    .map((p) => `${p.disciplineCode}:${p.slotKind}:${p.dayOfWeek}`)
    .sort()
    .join("|");
}

/**
 * Las filas que el plan debe tener en `semanas_tipo` dados sus pines y, si
 * sigue a un grupo, los del grupo: la regla del relleno (bloque 4b). PURA.
 */
export function sesionesParaLaTabla(
  pinesDelPlan: readonly DayPreferenceItem[],
  pinesDelGrupo: readonly DayPreferenceItem[] | null,
): SesionTipo[] {
  if (pinesDelPlan.length === 0) return [];
  if (pinesDelGrupo && pinesDelGrupo.length > 0 && firma(pinesDelPlan) === firma(pinesDelGrupo)) return [];
  let n = 0;
  return sesionesDesdeLosPines(pinesDelPlan, () => `s-${n++}`);
}

export type ReflejoDelPlan =
  | { estado: "ok"; filas: number }
  | { estado: "sin_tabla" }
  | { estado: "error"; mensaje: string };

/** Rehace las filas del plan `planId` en `semanas_tipo` desde sus pines (ver cabecera). */
export async function reflejarPinesDelPlan(supabase: SupabaseLike, planId: string): Promise<ReflejoDelPlan> {
  try {
    const { data: plan, error: planErr } = await supabase
      .from("periodizations")
      .select("id, group_plan_id")
      .eq("id", planId)
      .maybeSingle();
    if (planErr) return { estado: "error", mensaje: planErr.message ?? "No se pudo leer el plan." };
    if (!plan) return { estado: "error", mensaje: "No encuentro el plan." };
    const grupoPlanId = (plan as { group_plan_id: string | null }).group_plan_id;

    const [delPlan, delGrupo] = await Promise.all([
      leerDayPreferences(supabase, planId),
      grupoPlanId ? leerDayPreferences(supabase, grupoPlanId) : null,
    ]);
    if (!delPlan.ok) return { estado: "error", mensaje: delPlan.error };
    // Sin leer la del grupo no se puede decidir si hereda: no se toca nada.
    if (delGrupo && !delGrupo.ok) return { estado: "error", mensaje: delGrupo.error };

    const sesiones = sesionesParaLaTabla(delPlan.prefs, delGrupo?.ok ? delGrupo.prefs : null);

    const { error: delErr } = await supabase.from(TABLA_SEMANAS_TIPO).delete().eq("periodization_id", planId);
    if (delErr) {
      if (isMissingRelationError(delErr)) return { estado: "sin_tabla" };
      return { estado: "error", mensaje: delErr.message ?? "No se pudo borrar." };
    }
    if (sesiones.length === 0) return { estado: "ok", filas: 0 };

    const filas = sesiones.map((s) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, mesocycle_id, ...resto } = sesionAFila(s, "");
      return { ...resto, periodization_id: planId };
    });
    const { error: insErr } = await supabase.from(TABLA_SEMANAS_TIPO).insert(filas);
    if (insErr) {
      if (isMissingRelationError(insErr)) return { estado: "sin_tabla" };
      return { estado: "error", mensaje: insErr.message ?? "No se pudo escribir." };
    }
    return { estado: "ok", filas: filas.length };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "Error inesperado" };
  }
}

/**
 * `reflejarPinesDelPlan` para los escritores: lo que el entrenador guardó ya
 * está en la tabla vieja, así que un fallo aquí se registra y NO tumba su
 * acción. `donde` = quién llama, para el registro.
 */
export async function reflejarSinRomper(supabase: SupabaseLike, planId: string, donde: string): Promise<ReflejoDelPlan> {
  const r = await reflejarPinesDelPlan(supabase, planId);
  if (r.estado === "error") console.error(`[semanas_tipo] ${donde}: no se pudo reflejar el plan ${planId}`, r.mensaje);
  return r;
}
