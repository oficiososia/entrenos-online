/**
 * semana-tipo-del-grupo-queries.ts — LA SEMANA TIPO DEL GRUPO, su lectura y
 * su escritura (decisión del entrenador, 18-oct-2026). Vive en
 * `periodization_day_preferences` del PLAN del grupo (el plan del grupo es una
 * periodización), con los lectores y escritores de
 * `lib/periodization/day-preferences.ts`: no hay tabla ni modelo nuevos.
 *
 *   · `leerSemanaTipoDelGrupo` — lo que pinta la tarjeta «Semana tipo» de la
 *     pestaña Grupo: sin plan, error de lectura, o las preferencias del plan.
 *     Si el plan aún no tiene ninguna, la PROPUESTA de la semana tipo del
 *     entrenador (`coach_week_pattern`), marcada como tal: no se guarda hasta
 *     que él toca algo. La herencia grupo → entrenador la decide
 *     `resolverSemanaTipo` (lib/temporada/semana-tipo-herencia.ts, fase 12).
 *   · `cambiarDiaDeLaSemanaTipo` — el gesto de un chip. Si viene con la
 *     propuesta y el plan sigue sin preferencias, primero la guarda (ON
 *     CONFLICT DO NOTHING, `sembrarPinesEnElPlan`: nunca pisa una suya) y
 *     luego aplica el gesto con `upsertDayPreference` / `deleteDayPreference`.
 *     Devuelve las preferencias como quedan. Escritura doble (fase 12): al
 *     acabar, `reflejarSinRomper` rehace la del plan del grupo en
 *     `semanas_tipo` (no hace nada sin la migración; no tumba el gesto).
 *
 * Fail-soft: un fallo de lectura es `error`, nunca «vacío». Sin la migración
 * 20261018150000 (la RLS de la tabla aún no conoce los planes de grupo) la
 * escritura choca con 42501 y se dice `MENSAJE_SEMANA_TIPO_PENDIENTE`.
 *
 * Lo llaman `app/(app)/athletes/grupos/[id]/page.tsx` (lectura) y
 * `app/(app)/athletes/grupos/semana-tipo-actions.ts` (escritura).
 */

import { leerCoachWeekPattern } from "@/lib/periodization/coach-week-pattern";
import {
  deleteDayPreference,
  leerDayPreferences,
  sembrarPinesEnElPlan,
  upsertDayPreference,
  type DayPreferenceItem,
  type SlotKind,
} from "@/lib/periodization/day-preferences";
import { propiaSiHayFilas, resolverSemanaTipo } from "@/lib/temporada/semana-tipo-herencia";
import { reflejarSinRomper } from "@/lib/temporada/semanas-tipo-tabla";
import type { SupabaseLike } from "./pertenencia";
import { propuestaDelEntrenador } from "./semana-tipo-del-grupo";

export const MENSAJE_SEMANA_TIPO_PENDIENTE =
  "Falta aplicar un cambio en la base (migración 20261018150000_day_preferences_del_grupo) para guardar la semana tipo del grupo.";

export type SemanaTipoDelGrupoLeida =
  | { estado: "sin_plan" }
  | { estado: "error"; mensaje: string }
  | {
      estado: "ok";
      planId: string;
      prefs: DayPreferenceItem[];
      /** `true` = `prefs` es la semana tipo del entrenador, aún sin guardar en el plan. */
      propuesta: boolean;
      /** La semana tipo del entrenador no se pudo leer (el plan no tiene la suya). */
      propuestaNoLeida: boolean;
    };

/** La semana tipo del plan del grupo `planId` (`null` = el grupo no tiene plan). */
export async function leerSemanaTipoDelGrupo(
  supabase: SupabaseLike,
  planId: string | null,
): Promise<SemanaTipoDelGrupoLeida> {
  if (!planId) return { estado: "sin_plan" };
  try {
    const delPlan = await leerDayPreferences(supabase, planId);
    if (!delPlan.ok) return { estado: "error", mensaje: delPlan.error };
    const delGrupo = propiaSiHayFilas(delPlan.prefs);
    // La del entrenador solo hace falta si el grupo no tiene la suya.
    const delEntrenador = delGrupo ? null : await leerCoachWeekPattern(supabase);
    if (delEntrenador?.estado === "error") {
      return { estado: "ok", planId, prefs: [], propuesta: false, propuestaNoLeida: true };
    }
    // La herencia grupo → entrenador, en su único sitio (semana-tipo-herencia.ts).
    const r = resolverSemanaTipo<DayPreferenceItem>({
      dueno: "grupo",
      desde: "grupo",
      niveles: {
        grupo: delGrupo,
        entrenador: delEntrenador?.estado === "ok" ? propiaSiHayFilas(propuestaDelEntrenador(delEntrenador.items)) : null,
      },
    });
    return { estado: "ok", planId, prefs: [...r.sesiones], propuesta: r.heredada, propuestaNoLeida: false };
  } catch (e) {
    return { estado: "error", mensaje: e instanceof Error ? e.message : "Error de lectura" };
  }
}

function mensajeDeEscritura(r: { error: string; code?: string }): string {
  return r.code === "42501" ? MENSAJE_SEMANA_TIPO_PENDIENTE : r.error;
}

export type CambioDeLaSemanaTipo = { ok: true; prefs: DayPreferenceItem[] } | { ok: false; error: string };

/**
 * Marca (`activar`) o quita un día de la semana tipo del plan del grupo.
 * Comprueba que el plan es de ESE grupo. `propuesta` = lo que la tarjeta
 * enseñaba como propuesta del entrenador: se guarda solo si el plan sigue sin
 * ninguna preferencia (si ya tiene, la suya manda y la propuesta se ignora).
 */
export async function cambiarDiaDeLaSemanaTipo(
  supabase: SupabaseLike,
  input: {
    grupoId: string;
    planId: string;
    disciplina: string;
    tipo: SlotKind;
    dia: number;
    activar: boolean;
    propuesta?: readonly DayPreferenceItem[] | null;
  },
): Promise<CambioDeLaSemanaTipo> {
  const { data: plan, error: planErr } = await supabase
    .from("periodizations")
    .select("id")
    .eq("id", input.planId)
    .eq("group_id", input.grupoId)
    .maybeSingle();
  if (planErr) return { ok: false, error: "No se pudo leer el plan del grupo." };
  if (!plan) return { ok: false, error: "Ese plan no es de este grupo." };

  if (input.propuesta && input.propuesta.length > 0) {
    const actual = await leerDayPreferences(supabase, input.planId);
    if (!actual.ok) return { ok: false, error: "No se pudo leer la semana tipo del grupo." };
    if (actual.prefs.length === 0) {
      const sembrada = await sembrarPinesEnElPlan(supabase, input.planId, input.propuesta);
      if (!sembrada.ok) return { ok: false, error: mensajeDeEscritura(sembrada) };
    }
  }

  const pin = {
    periodizationId: input.planId,
    disciplineCode: input.disciplina,
    slotKind: input.tipo,
    dayOfWeek: input.dia,
  };
  const r = input.activar ? await upsertDayPreference(supabase, pin) : await deleteDayPreference(supabase, pin);
  // Aunque el gesto falle: la propuesta pudo quedar sembrada arriba.
  await reflejarSinRomper(supabase, input.planId, "cambiarDiaDeLaSemanaTipo");
  if (!r.ok) return { ok: false, error: mensajeDeEscritura(r) };

  const despues = await leerDayPreferences(supabase, input.planId);
  if (!despues.ok) return { ok: false, error: "Guardado, pero no se pudo releer la semana tipo. Recarga la página." };
  return { ok: true, prefs: despues.prefs };
}
