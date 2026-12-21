/**
 * lib/temporada/semana-tipo-herencia-queries.ts — LAS SEMANAS TIPO POR ENCIMA
 * DEL BLOQUE, leídas de la base (fase 12, decisión 14). Es el ÚNICO sitio que
 * sabe en qué tablas viven los niveles temporada, grupo y entrenador; la
 * herencia la decide `semana-tipo-herencia.ts` (puro).
 *
 * Lee PRIMERO la tabla `semanas_tipo` (migración `20261223100000`), por
 * `semanas-tipo-tabla.ts`: las filas por `periodization_id` del plan (y, si el
 * plan del atleta sigue a un grupo, las del plan del grupo, `group_plan_id`) y
 * las del entrenador por `coach_id`. Mientras la migración NO esté aplicada
 * (tabla inexistente: `sin_tabla`) cae al camino de siempre:
 *   · temporada / grupo → `periodization_day_preferences` del plan (y la del
 *     plan del grupo);
 *   · entrenador        → `coach_week_pattern` (normalizada con
 *     `propuestaDelEntrenador`, como la tarjeta del grupo);
 * con los pines traducidos por `sesionesDesdeLosPines` (la misma traducción del
 * relleno de la migración y de la escritura doble de `reflejarPinesDelPlan`).
 * Con la tabla, el resultado es el mismo salvo que la temporada de un atleta
 * cuyos pines eran copia exacta de los del grupo sale como «hereda del grupo»
 * (mismas sesiones) y le llegan los cambios del grupo (decisión 6).
 *
 * El bloque NO pasa por aquí: su mini semana la lee `leerMiniSemanasDelPlan`.
 *
 * Fail-soft: si no se puede leer el plan, `ok: false`; un nivel que falla al
 * leerse queda como «no tiene la suya» y se dice en `noLeidos` (nunca se
 * inventa uno vacío como propio). Nunca lanza.
 *
 * Lo llaman las páginas de Temporada (`app/(app)/temporada/atleta/[id]` y
 * `…/grupo/[id]`) para `origenDeLaSemanaTipo` (lib/temporada/rellenar.ts).
 */

import { leerCoachWeekPattern } from "@/lib/periodization/coach-week-pattern";
import { leerDayPreferences, type DayPreferenceItem } from "@/lib/periodization/day-preferences";
import { sesionesDesdeLosPines, type SesionTipo } from "@/lib/periodization/mini-semana";
import { propuestaDelEntrenador } from "@/lib/grupos/semana-tipo-del-grupo";
import { leerSemanasTipoDeLaTabla } from "./semanas-tipo-tabla";
import { duenoDeLaCadena, propiaSiHayFilas, type DuenoDeLaCadena, type NivelDeLaSemanaTipo, type NivelesDeLaSemanaTipo } from "./semana-tipo-herencia";

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export type NivelesDeArribaLeidos =
  | {
      ok: true;
      dueno: DuenoDeLaCadena;
      /** temporada, grupo y entrenador (el bloque lo pone quien llama). */
      niveles: NivelesDeLaSemanaTipo<SesionTipo>;
      /** Los niveles que no se pudieron leer (quedan como «hereda»). */
      noLeidos: NivelDeLaSemanaTipo[];
    }
  | { ok: false; error: string };

function aSesiones(pines: readonly DayPreferenceItem[], nivel: NivelDeLaSemanaTipo): readonly SesionTipo[] | null {
  let n = 0;
  return propiaSiHayFilas(sesionesDesdeLosPines(pines, () => `${nivel}-${n++}`));
}

/** Las semanas tipo de los niveles por encima del bloque del plan `planId`. */
export async function leerNivelesDeArriba(supabase: SupabaseLike, planId: string): Promise<NivelesDeArribaLeidos> {
  try {
    const { data: plan, error } = await supabase
      .from("periodizations")
      .select("id, group_id, group_plan_id")
      .eq("id", planId)
      .maybeSingle();
    if (error) return { ok: false, error: error.message ?? "Error de lectura" };
    if (!plan) return { ok: false, error: "No encuentro la temporada." };
    const p = plan as { id: string; group_id: string | null; group_plan_id: string | null };
    const dueno = duenoDeLaCadena(p);

    const nivelDelPlan: NivelDeLaSemanaTipo = dueno === "grupo" ? "grupo" : "temporada";
    const grupoPlanId = dueno === "atleta_en_grupo" ? p.group_plan_id : null;
    const niveles: NivelesDeLaSemanaTipo<SesionTipo> = {};
    const noLeidos: NivelDeLaSemanaTipo[] = [];

    // 1. La tabla nueva, si existe.
    const tabla = await leerSemanasTipoDeLaTabla(supabase, grupoPlanId ? [p.id, grupoPlanId] : [p.id]);
    if (tabla.estado === "ok") {
      if (tabla.porPlan) {
        niveles[nivelDelPlan] = propiaSiHayFilas(tabla.porPlan.get(p.id));
        if (grupoPlanId) niveles.grupo = propiaSiHayFilas(tabla.porPlan.get(grupoPlanId));
      } else {
        noLeidos.push(nivelDelPlan);
        if (grupoPlanId) noLeidos.push("grupo");
      }
      if (tabla.delEntrenador) niveles.entrenador = propiaSiHayFilas(tabla.delEntrenador);
      else noLeidos.push("entrenador");
      return { ok: true, dueno, niveles, noLeidos };
    }

    // 2. Sin la tabla (migración sin aplicar): las de siempre.
    const [delPlan, delGrupo, delEntrenador] = await Promise.all([
      leerDayPreferences(supabase, p.id),
      grupoPlanId ? leerDayPreferences(supabase, grupoPlanId) : null,
      leerCoachWeekPattern(supabase),
    ]);

    if (delPlan.ok) niveles[nivelDelPlan] = aSesiones(delPlan.prefs, nivelDelPlan);
    else noLeidos.push(nivelDelPlan);
    if (delGrupo) {
      if (delGrupo.ok) niveles.grupo = aSesiones(delGrupo.prefs, "grupo");
      else noLeidos.push("grupo");
    }
    if (delEntrenador.estado === "ok") niveles.entrenador = aSesiones(propuestaDelEntrenador(delEntrenador.items), "entrenador");
    else if (delEntrenador.estado === "error") noLeidos.push("entrenador");
    return { ok: true, dueno, niveles, noLeidos };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error de lectura" };
  }
}
