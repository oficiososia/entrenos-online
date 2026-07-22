/**
 * assign-strength-sessions.ts — La FUERZA llega al CALENDARIO (fase 2b).
 *
 * El hueco que cierra este modulo (verificado en codigo antes de escribirlo):
 * `gimnasio` (id 4) YA existe como disciplina, la fila «GYM Nº ses» de la Foto
 * YA se pinta (periodization-foto.tsx) y `seed-plan-volume-core.ts` YA siembra
 * sesiones de gym en `microcycle_plan_volume` cuando `athletes.includes_gym`.
 * PERO la fuerza no llegaba nunca al calendario: `assignCatalogWorkouts`
 * construye sus sesiones SOLO desde `microcycle_zone_distribution`, y el
 * gimnasio no tiene filas ahi porque no tiene zonas. La fuerza se veia en la
 * foto y desaparecia en el plan del atleta.
 *
 * Camino limpio (fase2-disciplinas-y-fuerza.md §4.4), SIN tocar el catalogo ni
 * la rejilla de zonas:
 *   1. lee las sesiones de gym ya sembradas en `microcycle_plan_volume`;
 *   2. les da DIA con `placeStrengthSessions` (evita los dias duros; NO pasa
 *      por `buildWeekSchedule`, cuya entrada es `ZoneCount`);
 *   3. crea `workout_assignments` con `workout_id: null` y la DOSIS en
 *      `custom_description` — `3 x 8 (20) ~65% 1RM. R:1m30`, el formato literal
 *      del entrenador, que escribe la dosis en el titulo (analisis-y-
 *      adaptacion.md §5.1). Sin necesidad de zonas de gimnasio, `objective_id`
 *      ni `level_id`: una sesion de fuerza no tiene coordenada de catalogo.
 *
 * La dosis progresa por la escalera INVERSA de P12 (`strengthDoseForStep`):
 * peldano = semana dentro del mesociclo.
 *
 * Idempotente SIN borrar nada ajeno: un `workout_id` nulo tambien lo tienen las
 * asignaciones de sesion de biblioteca (`session_id`) y el texto libre que el
 * coach escribe a mano (`assignWorkout`, actions.ts:479). Por eso aqui NO se
 * hace el delete-y-recrea de `assignCatalogWorkouts`, sino que se SALTAN los
 * (semana, dia) que ya tienen fuerza — reconocida por `isStrengthDoseTitle`.
 *
 * No-fatal por contrato del caller (fillFotoGridCore), igual que su hermana.
 * Sin `server-only`: SupabaseLike para SSR (accion) y service-role (harness).
 */

import {
  isStrengthDoseTitle,
  placeStrengthSessions,
  strengthDoseForStep,
  type StrengthPlacementDay,
} from "./strength-volume";

export interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

/**
 * Semana de endurance ya colocada en dias, tal y como la devuelve
 * `assignCatalogWorkouts` (que ya la calcula con `buildWeekSchedule`; volver a
 * calcularla aqui seria duplicar el reparto y arriesgarse a que los dos no
 * coincidan). Ausente → la fuerza se coloca sin informacion de dias duros:
 * reparte por los dias disponibles, que es lo mejor que se puede hacer.
 */
export interface WeekSchedule {
  microcycle_id: string;
  days: StrengthPlacementDay[];
}

export type StrengthAssignResult =
  | {
      ok: true;
      /** Asignaciones de fuerza creadas. */
      created: number;
      /** Sesiones de fuerza omitidas porque ese (semana, dia) ya tenia una. */
      skipped: number;
      /** Semanas con al menos una sesion de fuerza prevista. */
      weeks: number;
    }
  | { ok: false; error: string };

/** ISO date + n dias (UTC, sin dependencias — mismo helper que su hermana). */
function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!) + n * 86400000).toISOString().slice(0, 10);
}

/**
 * Crea las `workout_assignments` de FUERZA de una periodizacion a partir de las
 * sesiones de gym ya sembradas en `microcycle_plan_volume`.
 *
 * `weekSchedules` viene de `assignCatalogWorkouts` (misma llamada de
 * `fillFotoGridCore`) para poder esquivar los dias duros de verdad.
 */
export async function assignStrengthSessions(
  supabase: SupabaseLike,
  periodizationId: string,
  weekSchedules?: readonly WeekSchedule[],
): Promise<StrengthAssignResult> {
  const empty = { ok: true as const, created: 0, skipped: 0, weeks: 0 };

  // 1. La disciplina gimnasio. Si el despliegue no la tiene, no hay fuerza que
  //    colocar (no es un error: es un plan sin gimnasio).
  const { data: discs } = await supabase.from("disciplines").select("id, code");
  const gymId = ((discs ?? []) as Array<{ id: number; code: string }>).find(
    (d) => d.code === "gimnasio",
  )?.id;
  if (gymId == null) return empty;

  // 2. Estructura del plan.
  const { data: mesoRows } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("periodization_id", periodizationId);
  const mesoIds = ((mesoRows ?? []) as Array<{ id: string }>).map((m) => m.id);
  if (mesoIds.length === 0) return { ok: false, error: "El plan no tiene mesociclos." };

  const { data: microRows } = await supabase
    .from("microcycles")
    .select("id, week_start, mesocycle_id")
    .in("mesocycle_id", mesoIds);
  const micros = (microRows ?? []) as Array<{ id: string; week_start: string; mesocycle_id: string }>;
  if (micros.length === 0) return { ok: false, error: "El plan no tiene microciclos." };
  const microIds = micros.map((m) => m.id);

  // 3. Sesiones de gym ya sembradas. Si no hay ninguna, el atleta no hace
  //    fuerza (includes_gym=false) y aqui no hay nada que hacer.
  const { data: pvRows } = await supabase
    .from("microcycle_plan_volume")
    .select("microcycle_id, discipline_id, planned_sessions_count")
    .in("microcycle_id", microIds);
  const gymSessionsByMicro = new Map<string, number>();
  for (const r of (pvRows ?? []) as Array<{
    microcycle_id: string;
    discipline_id: number;
    planned_sessions_count: number | null;
  }>) {
    if (r.discipline_id !== gymId) continue;
    const n = r.planned_sessions_count ?? 0;
    if (n > 0) gymSessionsByMicro.set(r.microcycle_id, n);
  }
  if (gymSessionsByMicro.size === 0) return empty;

  // 4. Dias entrenables del atleta (mismo criterio que assignCatalogWorkouts).
  let availableDays: number[] = [1, 2, 3, 4, 5, 6, 7];
  {
    const { data: perRow } = await supabase
      .from("periodizations")
      .select("athlete_id")
      .eq("id", periodizationId)
      .single();
    const athleteId = (perRow as { athlete_id: string } | null)?.athlete_id;
    if (athleteId) {
      const { data: ath } = await supabase
        .from("athletes")
        .select("available_days")
        .eq("id", athleteId)
        .single();
      const ad = (ath as { available_days: number[] | null } | null)?.available_days;
      if (Array.isArray(ad) && ad.length > 0) {
        const filtered = ad.filter((d) => d >= 1 && d <= 7);
        if (filtered.length > 0) availableDays = filtered;
      }
    }
  }

  // 5. PELDANO = semana dentro del mesociclo (0-based, por fecha). Es el
  //    contrato de fase 2b: la escalera de fuerza avanza con la semana del
  //    bloque y se acota arriba (strengthDoseForStep) en los mesociclos largos.
  const stepByMicro = new Map<string, number>();
  const byMeso = new Map<string, typeof micros>();
  for (const m of micros) {
    const arr = byMeso.get(m.mesocycle_id);
    if (arr) arr.push(m);
    else byMeso.set(m.mesocycle_id, [m]);
  }
  for (const arr of byMeso.values()) {
    [...arr]
      .sort((a, b) => a.week_start.localeCompare(b.week_start))
      .forEach((m, i) => stepByMicro.set(m.id, i));
  }

  // 6. Fuerza que YA existe: (microciclo, fecha) que no hay que volver a crear.
  //    Solo cuentan las filas que son de fuerza de VERDAD — sin workout, sin
  //    sesion de biblioteca y con titulo de dosis— para no confundirlas con el
  //    texto libre del coach ni con una sesion asignada a mano.
  const { data: existing } = await supabase
    .from("workout_assignments")
    .select("microcycle_id, scheduled_date, workout_id, session_id, custom_description, status")
    .in("microcycle_id", microIds)
    .eq("status", "planned");
  const alreadyPlaced = new Set<string>();
  const alreadyByMicro = new Map<string, number>();
  for (const a of (existing ?? []) as Array<{
    microcycle_id: string;
    scheduled_date: string;
    workout_id: number | null;
    session_id: string | null;
    custom_description: string | null;
  }>) {
    if (a.workout_id != null || a.session_id != null) continue;
    if (!isStrengthDoseTitle(a.custom_description)) continue;
    alreadyPlaced.add(`${a.microcycle_id}|${a.scheduled_date}`);
    alreadyByMicro.set(a.microcycle_id, (alreadyByMicro.get(a.microcycle_id) ?? 0) + 1);
  }

  // 7. Filas.
  const schedByMicro = new Map<string, StrengthPlacementDay[]>();
  for (const w of weekSchedules ?? []) schedByMicro.set(w.microcycle_id, w.days);

  const rows: Array<{
    microcycle_id: string;
    workout_id: null;
    scheduled_date: string;
    status: string;
    planned_tss: null;
    planned_duration_s: null;
    custom_description: string;
  }> = [];
  let skipped = 0;
  let weeks = 0;

  for (const micro of micros) {
    const nGym = gymSessionsByMicro.get(micro.id) ?? 0;
    if (nGym <= 0) continue;
    weeks += 1;

    // Ya cubierta esta semana (p.ej. segunda pasada del rellenado): ni se toca.
    const already = alreadyByMicro.get(micro.id) ?? 0;
    if (already >= nGym) {
      skipped += nGym;
      continue;
    }

    const dose = strengthDoseForStep(stepByMicro.get(micro.id) ?? 0);
    const days = placeStrengthSessions(schedByMicro.get(micro.id) ?? [], nGym, availableDays);
    for (const day of days) {
      const scheduledDate = addDays(micro.week_start, day - 1);
      const key = `${micro.id}|${scheduledDate}`;
      if (alreadyPlaced.has(key)) {
        skipped += 1;
        continue;
      }
      alreadyPlaced.add(key);
      rows.push({
        microcycle_id: micro.id,
        workout_id: null,
        scheduled_date: scheduledDate,
        status: "planned",
        // v1 sin dimension de carga para el gimnasio: `seed-plan-volume-core`
        // tampoco siembra horas de gym (planned_duration_s null). Poner un 0
        // seria mentir — para un entrenador "sin TSS" y "TSS cero" no son lo
        // mismo (ver queries.ts, contrato de planned_tss).
        planned_tss: null,
        planned_duration_s: null,
        custom_description: dose.title,
      });
    }
  }

  if (rows.length === 0) return { ok: true, created: 0, skipped, weeks };

  let created = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const batch = rows.slice(i, i + 500);
    const { error } = await supabase.from("workout_assignments").insert(batch);
    if (error) return { ok: false, error: error.message };
    created += batch.length;
  }
  return { ok: true, created, skipped, weeks };
}
