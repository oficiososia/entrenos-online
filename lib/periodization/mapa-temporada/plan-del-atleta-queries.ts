/**
 * plan-del-atleta-queries.ts — Lee el PLAN DE UN ATLETA en la forma del mapa
 * de temporada: sus bloques y semanas (`leerEstructuraGuardada`), lo que hay
 * puesto en cada semana (sus entrenos: cuántos, cuántos hechos y cuántos
 * tocados a mano) y si viene del plan de un grupo (`group_plan_id`).
 *
 * Los entrenos de cada semana son sus «huecos» para el mapa: quitar una
 * semana que tiene alguno se bloquea (`planificarCambios`).
 *
 * Lo llaman `fuente-del-atleta-queries.ts` (la pantalla) y
 * `plan-del-atleta-escritura.ts` (vista previa, guardar y deshacer).
 * Cliente estructural, sin `server-only`: lo prueban tests con BD en memoria.
 */

import type { SupabaseLike } from "./casillas-queries";
import { leerEstructuraGuardada } from "./estructura-guardada-queries";
import type { PlanDelAtletaEnElMapa, TrabajoDeSemana, VinculoConElGrupo } from "./fuente-del-atleta";

/** La fila del plan que hace falta. */
export interface FilaDePlanDelAtleta {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  athlete_id: string | null;
  group_plan_id?: string | null;
}

export const COLUMNAS_PLAN_DEL_ATLETA =
  "id, name, start_date, end_date, athlete_id, group_plan_id, methodology_id, recovery_cycle_weeks_override";

const TANDA = 50;

/** Lo puesto en cada semana: id de semana → entrenos, hechos y a mano. */
export async function leerTrabajoPorSemana(
  supabase: SupabaseLike,
  semanaIds: readonly string[],
): Promise<{ porSemana: Map<string, TrabajoDeSemana>; error: string | null }> {
  const porSemana = new Map<string, TrabajoDeSemana>();
  for (let i = 0; i < semanaIds.length; i += TANDA) {
    const { data, error } = await supabase
      .from("workout_assignments")
      .select("microcycle_id, status, is_manual_override")
      .in("microcycle_id", semanaIds.slice(i, i + TANDA));
    if (error) return { porSemana, error: `No se pudieron leer los entrenos del plan (${error.message ?? "error"}).` };
    for (const f of (data ?? []) as Array<{ microcycle_id: string; status: string | null; is_manual_override: boolean | null }>) {
      const t = porSemana.get(f.microcycle_id) ?? { entrenos: 0, hechos: 0, aMano: 0 };
      t.entrenos += 1;
      if (f.status === "completed") t.hechos += 1;
      if (f.is_manual_override === true) t.aMano += 1;
      porSemana.set(f.microcycle_id, t);
    }
  }
  return { porSemana, error: null };
}

/** De qué plan de grupo viene (null si de ninguno). Fail-soft en los nombres. */
export async function leerVinculoConElGrupo(
  supabase: SupabaseLike,
  groupPlanId: string | null | undefined,
): Promise<VinculoConElGrupo | null> {
  if (!groupPlanId) return null;
  const vinculo: VinculoConElGrupo = { planDelGrupoId: groupPlanId, planDelGrupoNombre: null, grupoId: null, grupoNombre: null };
  try {
    const { data } = await supabase.from("periodizations").select("id, name, group_id").eq("id", groupPlanId).maybeSingle();
    const p = data as { name?: string | null; group_id?: string | null } | null;
    vinculo.planDelGrupoNombre = p?.name ?? null;
    vinculo.grupoId = p?.group_id ?? null;
    if (vinculo.grupoId) {
      const { data: g } = await supabase.from("athlete_groups").select("id, name").eq("id", vinculo.grupoId).maybeSingle();
      vinculo.grupoNombre = (g as { name?: string | null } | null)?.name ?? null;
    }
  } catch {
    /* sin nombres: el vínculo sigue contando */
  }
  return vinculo;
}

/** El plan del atleta en la forma del mapa. */
export async function leerPlanDelAtleta(
  supabase: SupabaseLike,
  p: FilaDePlanDelAtleta,
): Promise<{ ok: true; data: PlanDelAtletaEnElMapa; avisos: string[] } | { ok: false; error: string }> {
  let trabajo = new Map<string, TrabajoDeSemana>();
  const [est, vinculo] = await Promise.all([
    leerEstructuraGuardada(supabase, p, async (ids) => {
      const r = await leerTrabajoPorSemana(supabase, ids);
      trabajo = r.porSemana;
      return { porSemana: new Map([...r.porSemana].map(([id, t]) => [id, t.entrenos] as const)), error: r.error };
    }),
    leerVinculoConElGrupo(supabase, p.group_plan_id),
  ]);
  if (!est.ok) return est;
  const trabajoPorSemana = Object.fromEntries(trabajo);
  const total = (k: keyof TrabajoDeSemana) => [...trabajo.values()].reduce((s, t) => s + t[k], 0);
  return {
    ok: true,
    avisos: est.data.avisos,
    data: {
      id: p.id,
      nombre: p.name,
      inicio: p.start_date,
      fin: p.end_date,
      guardado: est.data.guardado,
      trabajoPorSemana,
      bloquesAMano: est.data.bloquesAMano,
      entrenos: total("entrenos"),
      hechos: total("hechos"),
      aMano: total("aMano"),
      casillasCompletas: est.data.casillasCompletas,
      vinculo,
    },
  };
}
