/**
 * lib/temporada/semana-tipo-herencia-queries.ts — LAS SEMANAS TIPO POR ENCIMA
 * DEL BLOQUE, leídas de la base (fase 12, decisión 14). Es el ÚNICO sitio que
 * sabe en qué tablas viven los niveles temporada, grupo y entrenador; la
 * herencia la decide `semana-tipo-herencia.ts` (puro).
 *
 * HOY lee las tablas de siempre (la migración `20261223100000_semanas_tipo`
 * NO está aplicada: producción no debe leer `semanas_tipo` todavía):
 *   · temporada / grupo → `periodization_day_preferences` del plan (y, si el
 *     plan del atleta sigue a un grupo, la del plan del grupo, `group_plan_id`);
 *   · entrenador        → `coach_week_pattern` (normalizada con
 *     `propuestaDelEntrenador`, como la tarjeta del grupo).
 * Los pines se traducen a sesiones con `sesionesDesdeLosPines` (la misma
 * traducción que hace el relleno de la migración). Al aplicarla, se cambia
 * SOLO este fichero: leer `semanas_tipo` por `periodization_id` y `coach_id`.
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

    const [delPlan, delGrupo, delEntrenador] = await Promise.all([
      leerDayPreferences(supabase, p.id),
      dueno === "atleta_en_grupo" && p.group_plan_id ? leerDayPreferences(supabase, p.group_plan_id) : null,
      leerCoachWeekPattern(supabase),
    ]);

    const niveles: NivelesDeLaSemanaTipo<SesionTipo> = {};
    const noLeidos: NivelDeLaSemanaTipo[] = [];
    const nivelDelPlan: NivelDeLaSemanaTipo = dueno === "grupo" ? "grupo" : "temporada";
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
