/**
 * estructura-guardada-queries.ts — Lee los BLOQUES de un plan cualquiera tal
 * como están en BD (mesociclos, semanas y la casilla de cada deporte) en la
 * forma del mapa de temporada (`EstructuraGuardada`, cambios-de-bloques.ts).
 *
 * Lo que cuelga de cada semana (los huecos del plan de un grupo, los entrenos
 * del plan de un atleta) NO se decide aquí: lo cuenta quien llama
 * (`contarPorSemana`), porque es lo único que cambia entre los dos.
 *
 * ORIGEN: es la parte común de `leerPlanDelMapa`
 * (`lib/grupos/bloques-del-plan-queries.ts`), sin los huecos del grupo y sin
 * el `training_phases ( code )` embebido (la fase se traduce con una lectura
 * de `training_phases`). Al juntar, `leerPlanDelMapa` puede llamar a esta con
 * su contador de huecos (cambio exacto en el informe del 14-oct-2026).
 * Además devuelve lo que el entrenador fijó A MANO en cada bloque fuera de su
 * casilla (modo, limitador, «ajustado»), que el plan de un atleta no deja
 * perder al quitar un bloque.
 *
 * Lo llaman `plan-del-atleta-queries.ts` y sus tests. Cliente estructural.
 */

import type { EstructuraGuardada } from "./cambios-de-bloques";
import { leerCasillas, type SupabaseLike } from "./casillas-queries";
import type { BloqueAMano } from "./fuente-del-atleta";

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface EstructuraLeida {
  guardado: EstructuraGuardada;
  /** Bloque (`mesocycles.id`) → lo fijado a mano fuera de la casilla. Solo los que tienen algo. */
  bloquesAMano: Record<string, BloqueAMano>;
  /** ¿Están las columnas de la casilla (migración 20261014163000)? */
  casillasCompletas: boolean;
  /** Avisos que no impiden leer (p. ej. no se pudieron leer las casillas). */
  avisos: string[];
}

export type ResultadoEstructura = { ok: true; data: EstructuraLeida } | { ok: false; error: string };

/** La estructura del plan `p`. `contarPorSemana` da lo que cuelga de cada semana (id → n). */
export async function leerEstructuraGuardada(
  supabase: SupabaseLike,
  p: { id: string; start_date: string; end_date: string },
  contarPorSemana: (semanaIds: readonly string[]) => Promise<{ porSemana: Map<string, number>; error: string | null }>,
): Promise<ResultadoEstructura> {
  const [mRes, fRes] = await Promise.all([
    supabase
      .from("mesocycles")
      .select(
        "id, start_date, end_date, order_index, phase_id, coach_block_objective, weekly_hours_target, coach_block_mode, coach_limiter_discipline, coach_block_adjusted",
      )
      .eq("periodization_id", p.id),
    supabase.from("training_phases").select("id, code"),
  ]);
  if (mRes.error) return { ok: false, error: `No se pudieron leer los bloques del plan (${mRes.error.message ?? "error"}).` };
  if (fRes.error) return { ok: false, error: `No se pudieron leer las fases (${fRes.error.message ?? "error"}).` };
  const codigoDeFase = new Map(((fRes.data ?? []) as Array<{ id: number; code: string }>).map((f) => [f.id, f.code] as const));
  const mesos = (mRes.data ?? []) as Array<{
    id: string;
    start_date: string;
    end_date: string;
    order_index: number;
    phase_id: number | null;
    coach_block_objective: string | null;
    weekly_hours_target: unknown;
    coach_block_mode: string | null;
    coach_limiter_discipline: string | null;
    coach_block_adjusted: boolean | null;
  }>;
  const ids = mesos.map((m) => m.id);
  const [sRes, casillas] = await Promise.all([
    ids.length > 0
      ? supabase.from("microcycles").select("id, mesocycle_id, week_start, microcycle_type").in("mesocycle_id", ids)
      : Promise.resolve({ data: [], error: null }),
    leerCasillas(supabase, ids),
  ]);
  if (sRes.error) return { ok: false, error: `No se pudieron leer las semanas del plan (${sRes.error.message ?? "error"}).` };
  const avisos: string[] = [];
  if (casillas.error) avisos.push(`No se pudieron leer las casillas de los deportes (${casillas.error}).`);
  const semanas = (sRes.data ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string; microcycle_type: string | null }>;
  const cuenta = await contarPorSemana(semanas.map((s) => s.id));
  if (cuenta.error) return { ok: false, error: cuenta.error };

  const bloquesAMano: Record<string, BloqueAMano> = {};
  for (const m of mesos) {
    const modo = m.coach_block_mode ?? null;
    const limitador = m.coach_limiter_discipline ?? null;
    const ajustado = m.coach_block_adjusted === true;
    if (modo || limitador || ajustado) bloquesAMano[m.id] = { modo, limitador, ajustado };
  }

  const guardado: EstructuraGuardada = {
    inicio: p.start_date,
    fin: p.end_date,
    bloques: [...mesos]
      .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.order_index - b.order_index)
      .map((m) => ({
        id: m.id,
        inicio: m.start_date,
        fin: m.end_date,
        phase_code: m.phase_id != null ? (codigoDeFase.get(m.phase_id) ?? null) : null,
        objetivo: m.coach_block_objective ?? null,
        horas: num(m.weekly_hours_target),
        tipos: casillas.porBloque.get(m.id) ?? {},
      })),
    semanas: semanas.map((s) => ({
      id: s.id,
      lunes: s.week_start,
      mesocycle_id: s.mesocycle_id,
      microcycle_type: s.microcycle_type,
      huecos: cuenta.porSemana.get(s.id) ?? 0,
    })),
  };
  return { ok: true, data: { guardado, bloquesAMano, casillasCompletas: casillas.migracion, avisos } };
}
