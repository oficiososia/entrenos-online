/**
 * fuerza-del-hueco-queries.ts — LEER el bloque de fuerza en el que cae el hueco
 * del que se pide («Pide un entreno», fuerza): la FASE de fuerza del
 * mesociclo, la posición de la semana en él y si es de descarga. Lo puro, qué
 * sesión sale de ahí, está en `fuerza.ts`.
 *
 * Mismas fuentes que el plan, sin recalcular nada: `cargarEstructuraDelPlan`
 * (posición y descarga de cada semana: lo de «Duplicar») y
 * `resolveStrengthPhases` (mesociclo → fase del motor → fase de fuerza, con el
 * índice dentro de la racha de la fase: lo de `assignStrengthSessions`).
 *
 * Solo hay bloque cuando se pide para un PLAN con fecha (el pop-up del
 * hueco de un atleta). Para un grupo no hay un único plan en la petición:
 * `null`, y `fuerza.ts` cae a lo más conservador (`sinBloque`). Fail-soft:
 * si algo no se puede leer, `null`; nunca lanza.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts` (`proponerFuerza`).
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { resolveStrengthPhases } from "@/lib/periodization/assign-strength-sessions";
import { cargarEstructuraDelPlan } from "@/lib/periodization/duplicar-semanas";
import type { BloqueDeFuerza } from "./fuerza";

/** La última semana del plan que empieza en `fecha` o antes, si `fecha` cae en sus siete días. */
export function semanaQueContiene<T extends { week_start: string }>(semanas: readonly T[], fecha: string): T | null {
  const dia = (s: string) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);
  const f = dia(fecha);
  if (!Number.isFinite(f)) return null;
  let elegida: T | null = null;
  for (const s of semanas) {
    if (dia(s.week_start) <= f && (elegida == null || s.week_start > elegida.week_start)) elegida = s;
  }
  return elegida && f - dia(elegida.week_start) < 7 * 86_400_000 ? elegida : null;
}

export async function leerBloqueDeFuerza(
  supabase: SupabaseClient<Database>,
  para: { tipo: "atleta" | "grupo" | "plan"; id: string } | null | undefined,
  fecha: string | null | undefined,
): Promise<BloqueDeFuerza | null> {
  if (!para || para.tipo !== "plan" || !fecha) return null;
  try {
    // Estructural: el mismo cliente que usan las demás lecturas del plan.
    const db = supabase as unknown as Parameters<typeof cargarEstructuraDelPlan>[0];
    const estructura = await cargarEstructuraDelPlan(db, para.id);
    if (!estructura) return null;
    const semana = semanaQueContiene(estructura.semanas, fecha);
    if (!semana) return null;
    const destino = estructura.destino(semana.id, semana.week_start);
    if (!destino) return null;
    const { data } = await supabase.from("mesocycles").select("id, phase_id, order_index").eq("periodization_id", para.id);
    const mesos = (data ?? []) as Array<{ id: string; phase_id: number | null; order_index: number | null }>;
    if (mesos.length === 0) return null;
    const { strengthPhaseByMeso } = await resolveStrengthPhases(db as Parameters<typeof resolveStrengthPhases>[0], mesos);
    const fase = strengthPhaseByMeso.get(semana.mesocycle_id);
    if (!fase) return null;
    return { fase, semana: Math.max(1, destino.weekInBlock), descarga: destino.deload };
  } catch (err) {
    console.error("[leerBloqueDeFuerza]", err);
    return null;
  }
}
