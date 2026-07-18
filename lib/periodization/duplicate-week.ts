import { addDays, formatDate, parseDate } from "./utils";

/**
 * duplicate-week.ts — lógica PURA de "Duplicar semana" (Fase 1 de "autoría
 * directa del entrenador", docs/specs/autoria-directa-entrenador/diagnostico.md:
 * nada permitía repetir/duplicar una semana — en planes de 12-24 semanas
 * repetir un patrón de carga varias veces seguidas es habitual, y hasta
 * ahora el coach tenía que recrear cada asignación a mano, día a día).
 *
 * Mismo patrón que lib/periodization/drag-drop.ts: módulo PLANO (sin
 * "use client" ni "server-only"), importable tanto desde el test (vitest,
 * sin Supabase) como desde la server action
 * (app/(app)/periodization/actions.ts:duplicateMicrocycleAssignments) que sí
 * toca la BD — esta última decide además el manejo defensivo de la columna
 * `generated_status` (mismo patrón que
 * lib/periodization/assign-catalog-workouts.ts:toInsertRow), que
 * deliberadamente NO vive aquí.
 *
 * Contrato de "duplicar": lunes de la semana origen → lunes de la semana
 * destino, martes→martes… — mapeo POR DÍA DE SEMANA, no por posición en el
 * array ni por índice de asignación (dos asignaciones el mismo día de la
 * semana origen aterrizan las DOS en ese mismo día de la semana destino).
 */

/** Campos de una asignación origen que SÍ definen el entreno y por tanto se copian. */
export interface CopyableAssignmentFields {
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
}

/**
 * Fila lista para el INSERT que duplica una asignación en la semana destino.
 * Deliberadamente NO incluye `status`/`athlete_feedback` de la fila origen —
 * la copia nace SIEMPRE "planned" y sin feedback del atleta (son datos de
 * EJECUCIÓN de la semana origen, no del entreno en sí) — ni `generated_status`
 * (decisión de "columna existe o no en BD todavía" que le corresponde a la
 * action, no a esta lógica pura; ver el docblock de arriba).
 */
export interface DuplicatedAssignmentRow {
  microcycle_id: string;
  scheduled_date: string;
  scheduled_time: string | null;
  workout_id: number | null;
  session_id: string | null;
  custom_description: string | null;
  status: "planned";
  override_warmup_session_id: string | null;
  override_cooldown_session_id: string | null;
}

/**
 * Offset en días (0=lunes..6=domingo) de `date` dentro de la semana que
 * arranca en `weekStart` (debe ser un lunes ISO — mismo contrato que
 * `microcycles.week_start` en toda la base, ver getISOWeekStart en
 * lib/periodization/utils.ts).
 *
 * Defensivo ("bordes con gracia"): si `date` cae FUERA de los 7 días de esa
 * semana — nunca debería ocurrir por el flujo normal (assignWorkout/
 * moveAssignment siempre alinean microcycle_id con la semana real de
 * scheduled_date), pero una fila con datos históricos/anómalos, o un
 * microciclo cuyo `week_start` no fuera exactamente un lunes, no debe romper
 * la duplicación entera — se pliega al rango 0..6 con módulo en vez de
 * propagar un offset fuera de rango que tiraría la fecha destino a otra
 * semana (o incluso fuera de la periodización).
 */
export function dayOffsetInWeek(weekStart: string, date: string): number {
  const diffDays = Math.round(
    (parseDate(date).getTime() - parseDate(weekStart).getTime()) / 86_400_000,
  );
  return ((diffDays % 7) + 7) % 7;
}

/**
 * Mapea la fecha de una asignación de la semana origen a su equivalente en
 * la semana destino, por DÍA DE SEMANA (lunes→lunes, martes→martes…). Pura:
 * solo fechas ISO `week_start` (lunes), nunca IDs ni Supabase. Usa
 * `addDays`/`formatDate`/`parseDate` (UTC-noon, ver utils.ts) para que un
 * destino que cruce mes/año (dic→ene) no sufra ningún off-by-one de DST —
 * exactamente el motivo por el que esos helpers ya existen en el resto del
 * módulo de periodización.
 */
export function mapDateToTargetWeek(
  sourceWeekStart: string,
  targetWeekStart: string,
  sourceDate: string,
): string {
  const offset = dayOffsetInWeek(sourceWeekStart, sourceDate);
  return formatDate(addDays(parseDate(targetWeekStart), offset));
}

/**
 * Construye las filas listas para INSERT que duplican las asignaciones de
 * la semana origen (`assignments`) en la semana destino
 * (`targetMicrocycleId`, cuya semana arranca en `targetWeekStart`).
 * Determinista y sin efectos — el caller (server action) decide cómo
 * insertar (batching, columna `generated_status` defensiva, etc.) y qué
 * hacer si `opts.replace` pide vaciar antes el destino.
 */
export function buildDuplicatedAssignmentRows(args: {
  sourceWeekStart: string;
  targetWeekStart: string;
  targetMicrocycleId: string;
  assignments: readonly CopyableAssignmentFields[];
}): DuplicatedAssignmentRow[] {
  const { sourceWeekStart, targetWeekStart, targetMicrocycleId, assignments } = args;
  return assignments.map((a) => ({
    microcycle_id: targetMicrocycleId,
    scheduled_date: mapDateToTargetWeek(sourceWeekStart, targetWeekStart, a.scheduled_date),
    scheduled_time: a.scheduled_time,
    workout_id: a.workout_id,
    session_id: a.session_id,
    custom_description: a.custom_description,
    status: "planned",
    override_warmup_session_id: a.override_warmup_session_id,
    override_cooldown_session_id: a.override_cooldown_session_id,
  }));
}
