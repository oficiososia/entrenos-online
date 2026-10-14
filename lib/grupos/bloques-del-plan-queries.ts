/**
 * bloques-del-plan-queries.ts — Lee los BLOQUES de un plan del grupo tal como
 * están en BD (mesociclos, semanas, huecos por semana y la casilla de cada
 * deporte) en la forma que entienden el mapa de temporada
 * (`EstructuraGuardada`, mapa-temporada/cambios-de-bloques.ts) y su
 * escritura. Cliente estructural, sin `server-only`: lo usan
 * `mapa-del-grupo-queries.ts` (la pantalla) y `bloques-del-plan-escritura.ts`
 * (vista previa y guardar), y sus tests con BD en memoria.
 */

import { leerCasillas } from "@/lib/periodization/mapa-temporada/casillas-queries";
import type { EstructuraGuardada } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import type { SupabaseLike } from "./pertenencia";

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface PlanDelMapa {
  id: string;
  nombre: string;
  inicio: string;
  fin: string;
  guardado: EstructuraGuardada;
  /** Huecos vivos del plan del grupo (los entrenos ya puestos). */
  huecos: number;
  /** Veces que se ha aplicado a los atletas. */
  aplicaciones: number;
  /** Planes de atletas que cuelgan de este. */
  planesDeAtletas: number;
  /** ¿Están las columnas de la casilla (migración 20261014163000)? */
  casillasCompletas: boolean;
}

/** El plan del grupo `p` con su estructura. `null` (y un aviso) si no se pudo leer. */
export async function leerPlanDelMapa(
  supabase: SupabaseLike,
  p: { id: string; name: string; start_date: string; end_date: string },
  avisos: string[],
): Promise<PlanDelMapa | null> {
  const [mRes, aRes, vRes] = await Promise.all([
    supabase
      .from("mesocycles")
      .select("id, start_date, end_date, order_index, coach_block_objective, weekly_hours_target, training_phases ( code )")
      .eq("periodization_id", p.id),
    supabase.from("group_plan_applications").select("id", { count: "exact", head: true }).eq("periodization_id", p.id),
    supabase.from("periodizations").select("id", { count: "exact", head: true }).eq("group_plan_id", p.id),
  ]);
  if (mRes.error) {
    avisos.push(`No se pudieron leer los bloques del plan (${mRes.error.message ?? "error"}).`);
    return null;
  }
  const mesos = (mRes.data ?? []) as Array<{
    id: string;
    start_date: string;
    end_date: string;
    order_index: number;
    coach_block_objective: string | null;
    weekly_hours_target: unknown;
    training_phases?: { code?: string } | Array<{ code?: string }> | null;
  }>;
  const ids = mesos.map((m) => m.id);
  const [sRes, hRes, casillas] = await Promise.all([
    ids.length > 0
      ? supabase.from("microcycles").select("id, mesocycle_id, week_start, microcycle_type").in("mesocycle_id", ids)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("group_plan_slots").select("microcycle_id").eq("periodization_id", p.id).is("borrado_en", null),
    leerCasillas(supabase, ids),
  ]);
  if (sRes.error) {
    avisos.push(`No se pudieron leer las semanas del plan (${sRes.error.message ?? "error"}).`);
    return null;
  }
  if (casillas.error) avisos.push(`No se pudieron leer las casillas de los deportes (${casillas.error}).`);
  const huecosPorSemana = new Map<string, number>();
  for (const h of (hRes.error ? [] : (hRes.data ?? [])) as Array<{ microcycle_id: string }>) {
    huecosPorSemana.set(h.microcycle_id, (huecosPorSemana.get(h.microcycle_id) ?? 0) + 1);
  }
  const guardado: EstructuraGuardada = {
    inicio: p.start_date,
    fin: p.end_date,
    bloques: mesos
      .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index)
      .map((m) => {
        const tp = Array.isArray(m.training_phases) ? m.training_phases[0] : m.training_phases;
        return {
          id: m.id,
          inicio: m.start_date,
          fin: m.end_date,
          phase_code: tp?.code ?? null,
          objetivo: m.coach_block_objective ?? null,
          horas: num(m.weekly_hours_target),
          tipos: casillas.porBloque.get(m.id) ?? {},
        };
      }),
    semanas: ((sRes.data ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string; microcycle_type: string | null }>).map(
      (s) => ({
        id: s.id,
        lunes: s.week_start,
        mesocycle_id: s.mesocycle_id,
        microcycle_type: s.microcycle_type,
        huecos: huecosPorSemana.get(s.id) ?? 0,
      }),
    ),
  };
  return {
    id: p.id,
    nombre: p.name,
    inicio: p.start_date,
    fin: p.end_date,
    guardado,
    huecos: [...huecosPorSemana.values()].reduce((s, n) => s + n, 0),
    aplicaciones: aRes.error ? 0 : (aRes.count ?? 0),
    planesDeAtletas: vRes.error ? 0 : (vRes.count ?? 0),
    casillasCompletas: casillas.migracion,
  };
}
