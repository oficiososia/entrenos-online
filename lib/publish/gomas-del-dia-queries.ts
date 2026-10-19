/**
 * gomas-del-dia-queries.ts — LAS ASIGNACIONES DEL MISMO DÍA que una, para
 * decidir si le toca la línea de gomas (`linea-de-gomas.ts`). Solo lee.
 *
 * Existe para quien compone con UNA sola asignación en la mano y no tiene el
 * plan cargado: lo que se copia desde la ficha (`componerSesionParaCopiar`).
 * Quien ya tiene el plan o la semana (intervals.icu, .zwo, TrainingPeaks) no
 * pasa por aquí: filtra sus propias asignaciones.
 *
 * Lecturas PLANAS por columna indexada (el mismo motivo que
 * `asignaciones-de-semanas-queries.ts`: un embed anidado de tres niveles tumba
 * la RLS con el `statement_timeout`): la fila, las del mismo microciclo y día,
 * y la disciplina de sus entrenos y sesiones. Un día cae dentro de UN
 * microciclo (la semana), así que no hace falta subir hasta el atleta.
 *
 * Un fallo de lectura NO se sirve como «no hay más nados»: devuelve `error`, y
 * quien llama decide (la acción lo muestra, no lo calla).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { AsignacionParaGomas } from "@/lib/publish/linea-de-gomas";

export type AsignacionesDelDia =
  | { ok: true; propia: AsignacionParaGomas; delDia: AsignacionParaGomas[] }
  | { ok: false; error: string };

type Embed<T> = T | T[] | null | undefined;
function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

interface FilaAsignacion {
  id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  status: string | null;
  workout_id: number | null;
  session_id: string | null;
}

export async function leerAsignacionesDelDia(
  supabase: SupabaseClient,
  assignmentId: string,
): Promise<AsignacionesDelDia> {
  const propia = await supabase
    .from("workout_assignments")
    .select("microcycle_id, scheduled_date")
    .eq("id", assignmentId)
    .maybeSingle();
  if (propia.error) return { ok: false, error: propia.error.message };
  if (!propia.data) return { ok: false, error: "La asignación no existe o no es tuya." };

  const filasRes = await supabase
    .from("workout_assignments")
    .select("id, scheduled_date, scheduled_time, status, workout_id, session_id")
    .eq("microcycle_id", propia.data.microcycle_id)
    .eq("scheduled_date", propia.data.scheduled_date);
  if (filasRes.error) return { ok: false, error: filasRes.error.message };
  const filas = (filasRes.data ?? []) as FilaAsignacion[];

  const workoutIds = [...new Set(filas.map((f) => f.workout_id).filter((x): x is number => x != null))];
  const sessionIds = [...new Set(filas.map((f) => f.session_id).filter((x): x is string => x != null))];

  const [workoutsRes, sesionesRes] = await Promise.all([
    workoutIds.length > 0
      ? supabase.from("workouts").select("id, workout_blocks(disciplines(code))").in("id", workoutIds)
      : Promise.resolve({ data: [], error: null }),
    sessionIds.length > 0
      ? supabase.from("workout_sessions").select("id, disciplines(code)").in("id", sessionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (workoutsRes.error) return { ok: false, error: workoutsRes.error.message };
  if (sesionesRes.error) return { ok: false, error: sesionesRes.error.message };

  const discDeWorkout = new Map<number, string>();
  for (const w of (workoutsRes.data ?? []) as Array<{
    id: number;
    workout_blocks: Embed<{ disciplines: Embed<{ code: string }> }>;
  }>) {
    const code = pick(pick(w.workout_blocks)?.disciplines)?.code;
    if (code) discDeWorkout.set(w.id, code);
  }
  const discDeSesion = new Map<string, string>();
  for (const s of (sesionesRes.data ?? []) as Array<{ id: string; disciplines: Embed<{ code: string }> }>) {
    const code = pick(s.disciplines)?.code;
    if (code) discDeSesion.set(s.id, code);
  }

  const delDia: AsignacionParaGomas[] = filas.map((f) => {
    const sesion = f.session_id ? discDeSesion.get(f.session_id) : undefined;
    const workout = f.workout_id != null ? discDeWorkout.get(f.workout_id) : undefined;
    return {
      id: f.id,
      scheduled_date: f.scheduled_date,
      scheduled_time: f.scheduled_time,
      status: f.status,
      session: sesion ? { discipline: { code: sesion } } : null,
      workout: workout ? { block: { disc_code: workout } } : null,
    };
  });
  const yo = delDia.find((a) => a.id === assignmentId);
  if (!yo) return { ok: false, error: "La asignación no aparece entre las de su día." };
  return { ok: true, propia: yo, delDia };
}
