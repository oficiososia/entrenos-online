import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

/* -------------------------------------------------------------------------- */
/* Shared input types                                                          */
/* -------------------------------------------------------------------------- */

const disciplineEnum = z.enum(["natacion", "ciclismo", "carrera"]);
const zoneRegex = z.string().regex(/^Z[1-8]$/);
const objectiveEnum = z.enum([
  "mantenimiento",
  "desarrollo_activar",
  "desarrollo_habilidad",
  "desarrollo_progresion",
  "desarrollo_generico",
]);

/* -------------------------------------------------------------------------- */
/* Tool: search_workouts                                                       */
/* -------------------------------------------------------------------------- */

interface FilterWorkoutsArgs {
  p_disc: string[] | null;
  p_zone: string[] | null;
  p_obj: string[] | null;
  p_lvl: number[] | null;
  p_q: string | null;
  p_limit: number;
  p_offset: number;
}

interface FilterWorkoutsRow {
  id: number;
  block_id: number;
  description: string;
  disc_code: string;
  disc_name: string;
  zone_code: string;
  obj_code: string;
  obj_name: string;
  level_n: number;
  variation_index: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  notes: string | null;
  total_count: number;
}

const searchWorkouts = tool({
  description:
    "Busca workouts en la biblioteca por disciplina, zona, objetivo, nivel y/o texto libre. Devuelve hasta 10 resultados ordenados por relevancia. Úsalo SIEMPRE antes de recomendar entrenos al coach.",
  inputSchema: z.object({
    discipline: disciplineEnum.optional(),
    zone: zoneRegex.optional(),
    objective: objectiveEnum.optional(),
    level: z.number().int().min(1).max(10).optional(),
    query: z.string().optional(),
  }),
  execute: async ({ discipline, zone, objective, level, query }) => {
    const supabase = await createClient();
    const args: FilterWorkoutsArgs = {
      p_disc: discipline ? [discipline] : null,
      p_zone: zone ? [zone] : null,
      p_obj: objective ? [objective] : null,
      p_lvl: level ? [level] : null,
      p_q: query && query.trim().length > 0 ? query.trim() : null,
      p_limit: 10,
      p_offset: 0,
    };

    const { data, error } = await supabase.rpc(
      "filter_workouts",
      args as unknown as Record<string, unknown>,
    );

    if (error) {
      return {
        error: "No hemos podido buscar workouts.",
        workouts: [] as Array<Record<string, unknown>>,
      };
    }

    const rows = (data as FilterWorkoutsRow[] | null) ?? [];
    const workouts = rows.map((r) => ({
      id: r.id,
      description: r.description,
      discipline: r.disc_code,
      zone: r.zone_code,
      objective: r.obj_code,
      level: r.level_n,
      variation_index: r.variation_index,
      target_duration_seconds: r.target_duration_seconds,
      target_volume_meters: r.target_volume_meters,
    }));

    return { workouts, total: rows.length > 0 ? rows[0].total_count : 0 };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: list_my_athletes                                                      */
/* -------------------------------------------------------------------------- */

const listMyAthletes = tool({
  description:
    "Lista los atletas activos del coach con sus niveles por disciplina, disponibilidad semanal y horas objetivo. Úsalo cuando el coach pregunte por sus atletas o necesites elegir uno.",
  inputSchema: z.object({}),
  execute: async () => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("athletes")
      .select(
        `id, first_name, last_name, email, available_days, weekly_hours_target, is_active,
         athlete_discipline_levels (
           discipline_id, level_id,
           disciplines ( code ),
           athlete_levels ( n )
         )`,
      )
      .eq("is_active", true)
      .order("first_name");

    if (error) {
      return { error: "No hemos podido cargar los atletas.", athletes: [] };
    }

    const athletes = (data ?? []).map((a) => {
      const levels = (
        a.athlete_discipline_levels as unknown as Array<{
          disciplines: { code: string } | null;
          athlete_levels: { n: number } | null;
        }>
      )
        .map((adl) => ({
          discipline: adl.disciplines?.code ?? null,
          level: adl.athlete_levels?.n ?? null,
        }))
        .filter((l) => l.discipline && l.level !== null);

      return {
        id: a.id,
        first_name: a.first_name,
        last_name: a.last_name,
        email: a.email,
        available_days: a.available_days,
        weekly_hours_target: a.weekly_hours_target,
        levels,
      };
    });

    return { athletes };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: get_athlete_profile                                                   */
/* -------------------------------------------------------------------------- */

const getAthleteProfile = tool({
  description:
    "Recupera el perfil completo de un atleta concreto: niveles por disciplina, disponibilidad, notas, restricciones.",
  inputSchema: z.object({ athlete_id: z.string().uuid() }),
  execute: async ({ athlete_id }) => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("athletes")
      .select(
        `id, first_name, last_name, email, birthdate, notes, constraints_notes,
         available_days, weekly_hours_target, is_active,
         athlete_discipline_levels (
           discipline_id, level_id,
           disciplines ( code, name ),
           athlete_levels ( n )
         )`,
      )
      .eq("id", athlete_id)
      .maybeSingle();

    if (error || !data) {
      return { error: "Atleta no encontrado." };
    }

    const levels = (
      data.athlete_discipline_levels as unknown as Array<{
        disciplines: { code: string; name: string } | null;
        athlete_levels: { n: number } | null;
      }>
    )
      .map((adl) => ({
        discipline: adl.disciplines?.code ?? null,
        discipline_name: adl.disciplines?.name ?? null,
        level: adl.athlete_levels?.n ?? null,
      }))
      .filter((l) => l.discipline && l.level !== null);

    return {
      athlete: {
        id: data.id,
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        birthdate: data.birthdate,
        notes: data.notes,
        constraints_notes: data.constraints_notes,
        available_days: data.available_days,
        weekly_hours_target: data.weekly_hours_target,
        is_active: data.is_active,
        levels,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: get_active_periodization                                              */
/* -------------------------------------------------------------------------- */

const getActivePeriodization = tool({
  description:
    "Obtiene la periodización activa de un atleta (la que contiene la fecha de hoy o, si no hay ninguna en curso, la más próxima en el futuro). Incluye mesociclos y la fase actual.",
  inputSchema: z.object({ athlete_id: z.string().uuid() }),
  execute: async ({ athlete_id }) => {
    const supabase = await createClient();
    const today = new Date().toISOString().slice(0, 10);

    // Try a periodization currently active.
    const { data: active, error: activeErr } = await supabase
      .from("periodizations")
      .select(
        `id, name, start_date, end_date, event_date, event_type, target_event, notes,
         mesocycles (
           id, order_index, start_date, end_date, weekly_hours_target,
           training_phases ( code, name )
         )`,
      )
      .eq("athlete_id", athlete_id)
      .lte("start_date", today)
      .gte("end_date", today)
      .order("start_date", { ascending: true })
      .limit(1);

    let periodization = active && active.length > 0 ? active[0] : null;

    if (!periodization && !activeErr) {
      const { data: upcoming } = await supabase
        .from("periodizations")
        .select(
          `id, name, start_date, end_date, event_date, event_type, target_event, notes,
           mesocycles (
             id, order_index, start_date, end_date, weekly_hours_target,
             training_phases ( code, name )
           )`,
        )
        .eq("athlete_id", athlete_id)
        .gt("start_date", today)
        .order("start_date", { ascending: true })
        .limit(1);

      periodization = upcoming && upcoming.length > 0 ? upcoming[0] : null;
    }

    if (!periodization) {
      return { periodization: null };
    }

    const mesocycles = (
      periodization.mesocycles as unknown as Array<{
        id: string;
        order_index: number;
        start_date: string;
        end_date: string;
        weekly_hours_target: number | null;
        training_phases: { code: string; name: string } | null;
      }>
    )
      .map((m) => ({
        id: m.id,
        order_index: m.order_index,
        start_date: m.start_date,
        end_date: m.end_date,
        weekly_hours_target: m.weekly_hours_target,
        phase: m.training_phases?.code ?? null,
        phase_name: m.training_phases?.name ?? null,
        is_current: m.start_date <= today && m.end_date >= today,
      }))
      .sort((a, b) => a.order_index - b.order_index);

    const currentMeso = mesocycles.find((m) => m.is_current) ?? null;

    return {
      periodization: {
        id: periodization.id,
        name: periodization.name,
        start_date: periodization.start_date,
        end_date: periodization.end_date,
        event_date: periodization.event_date,
        event_type: periodization.event_type,
        target_event: periodization.target_event,
        notes: periodization.notes,
        mesocycles,
        current_mesocycle: currentMeso,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: summarize_microcycle                                                  */
/* -------------------------------------------------------------------------- */

const summarizeMicrocycle = tool({
  description:
    "Resumen de un microciclo (una semana): workouts asignados por día, totales por disciplina y carga semanal.",
  inputSchema: z.object({ microcycle_id: z.string().uuid() }),
  execute: async ({ microcycle_id }) => {
    const supabase = await createClient();
    const { data: micro, error: microErr } = await supabase
      .from("microcycles")
      .select(
        `id, week_start, intensity_target, notes,
         mesocycles ( id, start_date, end_date, training_phases ( code, name ) ),
         workout_assignments (
           id, scheduled_date, scheduled_time, status, custom_description,
           workouts (
             id, description, variation_index,
             workout_blocks (
               target_duration_seconds, target_volume_meters,
               disciplines ( code ),
               zones ( code ),
               objectives ( code ),
               athlete_levels ( n )
             )
           )
         )`,
      )
      .eq("id", microcycle_id)
      .maybeSingle();

    if (microErr || !micro) {
      return { error: "Microciclo no encontrado." };
    }

    type Assignment = {
      id: string;
      scheduled_date: string;
      scheduled_time: string | null;
      status: string;
      custom_description: string | null;
      workouts: {
        id: number;
        description: string;
        variation_index: number;
        workout_blocks: {
          target_duration_seconds: number | null;
          target_volume_meters: number | null;
          disciplines: { code: string } | null;
          zones: { code: string } | null;
          objectives: { code: string } | null;
          athlete_levels: { n: number } | null;
        } | null;
      } | null;
    };

    const assignments =
      (micro.workout_assignments as unknown as Assignment[]) ?? [];

    const totalsByDiscipline: Record<string, { count: number; seconds: number }> = {};
    const byDay: Record<string, Array<Record<string, unknown>>> = {};

    for (const a of assignments) {
      const dateKey = a.scheduled_date;
      if (!byDay[dateKey]) byDay[dateKey] = [];

      const block = a.workouts?.workout_blocks ?? null;
      const disc = block?.disciplines?.code ?? "otros";
      const duration = block?.target_duration_seconds ?? 0;

      if (!totalsByDiscipline[disc]) {
        totalsByDiscipline[disc] = { count: 0, seconds: 0 };
      }
      totalsByDiscipline[disc].count += 1;
      totalsByDiscipline[disc].seconds += duration;

      byDay[dateKey].push({
        assignment_id: a.id,
        scheduled_time: a.scheduled_time,
        status: a.status,
        custom_description: a.custom_description,
        workout: a.workouts
          ? {
              id: a.workouts.id,
              description: a.workouts.description,
              discipline: block?.disciplines?.code ?? null,
              zone: block?.zones?.code ?? null,
              objective: block?.objectives?.code ?? null,
              level: block?.athlete_levels?.n ?? null,
              target_duration_seconds: block?.target_duration_seconds ?? null,
              target_volume_meters: block?.target_volume_meters ?? null,
            }
          : null,
      });
    }

    const meso = micro.mesocycles as unknown as {
      id: string;
      start_date: string;
      end_date: string;
      training_phases: { code: string; name: string } | null;
    } | null;

    return {
      microcycle: {
        id: micro.id,
        week_start: micro.week_start,
        intensity_target: micro.intensity_target,
        notes: micro.notes,
        mesocycle: meso
          ? {
              id: meso.id,
              start_date: meso.start_date,
              end_date: meso.end_date,
              phase: meso.training_phases?.code ?? null,
              phase_name: meso.training_phases?.name ?? null,
            }
          : null,
        by_day: byDay,
        totals_by_discipline: totalsByDiscipline,
        total_assignments: assignments.length,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: propose_assignment                                                    */
/* -------------------------------------------------------------------------- */

const proposeAssignment = tool({
  description:
    "Propone (NO crea) la asignación de un workout a un día concreto dentro de un microciclo. El cliente renderiza una tarjeta con botones Aceptar/Cancelar; el coach debe confirmar manualmente. NUNCA inventes el workout_id: úsalo siempre desde search_workouts.",
  inputSchema: z.object({
    microcycle_id: z.string().uuid().describe("UUID del microciclo (semana)"),
    scheduled_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .describe("Fecha en formato YYYY-MM-DD"),
    workout_id: z
      .number()
      .int()
      .positive()
      .describe("ID del workout en la biblioteca"),
    reason: z
      .string()
      .optional()
      .describe(
        "Frase corta que explica al coach por qué propones este workout en este día",
      ),
  }),
  execute: async ({ microcycle_id, scheduled_date, workout_id, reason }) => {
    const supabase = await createClient();

    // Verify the microcycle exists and is readable for this user (RLS).
    const { data: micro } = await supabase
      .from("microcycles")
      .select("id, week_start, mesocycles ( periodization_id )")
      .eq("id", microcycle_id)
      .maybeSingle();

    if (!micro) {
      return { error: "Microciclo no encontrado o sin acceso." };
    }

    // Fetch workout summary so the UI card can render decent info.
    const { data: workout } = await supabase
      .from("workouts")
      .select(
        `id, description, variation_index,
         workout_blocks (
           target_duration_seconds, target_volume_meters,
           disciplines ( code ),
           zones ( code ),
           objectives ( code ),
           athlete_levels ( n )
         )`,
      )
      .eq("id", workout_id)
      .maybeSingle();

    if (!workout) {
      return { error: "Workout no encontrado." };
    }

    const block = workout.workout_blocks as unknown as {
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
      disciplines: { code: string } | null;
      zones: { code: string } | null;
      objectives: { code: string } | null;
      athlete_levels: { n: number } | null;
    } | null;

    return {
      proposed: {
        microcycle_id,
        scheduled_date,
        workout_id,
        reason: reason ?? null,
      },
      workout: {
        id: workout.id,
        description: workout.description,
        variation_index: workout.variation_index,
        discipline: block?.disciplines?.code ?? null,
        zone: block?.zones?.code ?? null,
        objective: block?.objectives?.code ?? null,
        level: block?.athlete_levels?.n ?? null,
        target_duration_seconds: block?.target_duration_seconds ?? null,
        target_volume_meters: block?.target_volume_meters ?? null,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool set export                                                             */
/* -------------------------------------------------------------------------- */

export const chatTools = {
  search_workouts: searchWorkouts,
  list_my_athletes: listMyAthletes,
  get_athlete_profile: getAthleteProfile,
  get_active_periodization: getActivePeriodization,
  summarize_microcycle: summarizeMicrocycle,
  propose_assignment: proposeAssignment,
} as const;

export type ChatTools = typeof chatTools;
