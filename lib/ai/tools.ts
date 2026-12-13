/**
 * Registro único de tools del copiloto (`chatTools`). Define aquí las de consulta (metodología activa, catálogo,
 * atletas, periodización, microciclo, asignaciones y objetivos del mesociclo), las de propuesta y ajuste del plan
 * (propose_*, adjust_*, set_period_objective, set_inverse, compose_mesocycle, cancel_proposals_in_batch,
 * shape_foto_distribution) y las de entreno (explain, progress, generate_variation, modify_workout).
 * El resto llega por spread desde libraryWriteTools, knowledgeTools, swimTools y alternativeTools.
 * Lo monta app/api/chat/route.ts, que filtra por agente con `selectTools` y `agentToolNames` (lib/ai/agent-router.ts);
 * lo leen también los tests lib/ai/tools-schema.test.ts y lib/ai/agent-router.test.ts.
 * Los modelos que usan las tools se configuran en lib/ai/model-config.ts.
 */
import { ctlAnclaDeHoy } from "@/lib/periodization/ctl-de-hoy";
import { fichaDeportivaParaPrompt } from "@/lib/athletes/injuries-queries";
import {
  AVISO_DATOS_DEL_ATLETA,
  limpiarTextoDelAtleta,
  limpiarTextoDelAtletaONull,
  TOPE_NOMBRE_DEL_ATLETA,
} from "@/lib/ai/datos-del-atleta";
import { AVISO_SIN_SALUD, saludParaLaIA } from "@/lib/consentimientos/ia-salud";
import { leerPermisoSaludIA } from "@/lib/consentimientos/ia-salud-queries";
import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import { checkRateLimit } from "@/lib/rate-limit";
import { logEvent } from "@/lib/logger";
import { mensajeYRegistro } from "@/lib/errores-registro";
import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import { fetchMethodologyAiContextByPeriodizationId } from "@/lib/ai/methodology-context";
import {
  fetchMicrocycleZoneTargets,
  type MicrocycleZoneTargetRow,
} from "@/lib/methodologies/queries";
import {
  createSessionFromMain,
  createBrickSessionFromMains,
  type CreateSessionResult,
  type CreateBrickSessionResult,
  type BrickLeg,
  type SegmentSummary,
} from "@/lib/ai/sessions-helper";
import {
  isValidStructure,
  workoutStructureSchema,
  type WorkoutStructure,
} from "@/lib/workouts/structure";
import {
  parseWorkoutDescription,
  type DisciplineCode,
} from "@/lib/workouts/parser";
import { stringifyStructure } from "@/lib/workouts/stringify";
import {
  desplazarZona,
  proponerConLeyDura,
  rechazoDeProgresion,
  zonaDeTrabajo,
  type ControlDeLeyDura,
  type ReintentoDeLeyDura,
} from "@/lib/workouts/ley-dura-de-la-propuesta";
import { explainStructure } from "@/lib/workouts/explain";
import { duracionQueManda } from "@/lib/workouts/assignment-duration";
import { libraryWriteTools } from "@/lib/ai/library-write-tools";
import { knowledgeTools } from "@/lib/ai/knowledge-tools";
import { swimTools } from "@/lib/ai/swim-tools";
import { alternativeTools } from "@/lib/ai/alternative-tools";
import {
  addReps,
  shiftZone,
  scaleDistance,
  scaleDuration,
  reduceRest,
  summarizeWorkload,
  type WorkloadSummary,
} from "@/lib/workouts/progression";
import type { Database } from "@/lib/database.types";
import { selectWorkoutsForMicrocycle, type WorkoutSelectorInput } from "@/lib/planning/workout-selector"
import { motorPhaseFromTrainingPhaseCode } from "@/lib/periodization/phase-map"
import { isDeloadWeekType } from "@/lib/periodization/assign-catalog-workouts"
import { addDaysISO } from "@/lib/ai/generate-week-utils"
import {
  invertIntensityArc,
  rebalanceZoneTargets,
  renormalizeTo100,
  type MetaPhase,
  type PhaseTargets,
  type ZoneTargets,
} from "@/lib/periodization/foto-copilot-helpers"
import { plannedEcoFromZonePct } from "@/lib/planning/eco-load"
import { MICROCYCLE_TYPE_FACTORS } from "@/lib/periodization/microcycle-type-factors"
import { availableDaysOrAssumed, fallbackWeeklyHours } from "@/lib/periodization/discipline-volume"
import { MODALIDAD_ASUMIDA, modalidadDeFicha } from "@/lib/periodization/modalidad"
import { diasDelAtleta, horasDelAtleta, horasDelBloque, origenDeHorasTexto } from "@/lib/periodization/horas-del-bloque"
import { fetchPertenencia } from "@/lib/grupos/pertenencia"
import { tecnicaParaElCopiloto } from "@/lib/athletes/tecnica-natacion";
import { leerTecnicaNatacion, tecnicaOVacia } from "@/lib/athletes/tecnica-natacion-queries";
import { leerObjetivosEfectivos, leerPertenenciasDeVarios } from "@/lib/carreras/leer-carreras"
import {
  composeMesocycle,
  compositionToProposal,
  resolveBlockMode,
} from "@/lib/periodization/compose-mesocycle"
import {
  planTemporalState,
  pickFirstMicrocycle,
  pickLastMicrocycle,
  type PlanTemporalStatus,
} from "@/lib/periodization/plan-temporal-state"
import { asDisciplineCode } from "@/lib/workouts/codigos";

const PLAN_RATE_MAX = 5;
const PLAN_RATE_WINDOW_MS = 60_000;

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

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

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
    "Busca workouts en la biblioteca por disciplina, zona, objetivo, nivel y/o texto libre. Devuelve hasta 10 resultados (con su estructura de pasos y structure_status si está parseada) ordenados por relevancia. Úsalo SIEMPRE antes de recomendar entrenos al coach. Si un workout trae `structure`, puedes razonar sobre series/reps/zonas y proponer progresiones con progress_workout.",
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

    // La RPC no devuelve structure/structure_status: los traemos en una
    // segunda consulta acotada a los ids del resultado (RLS aplica).
    const ids = rows.map((r) => r.id);
    const structureById = new Map<
      number,
      { structure: WorkoutStructure | null; structure_status: string }
    >();
    if (ids.length > 0) {
      const { data: structRows } = await supabase
        .from("workouts")
        .select("id, structure, structure_status")
        .in("id", ids);
      for (const sr of structRows ?? []) {
        structureById.set(sr.id, {
          structure: isValidStructure(sr.structure) ? sr.structure : null,
          structure_status: sr.structure_status,
        });
      }
    }

    const workouts = rows.map((r) => {
      const struct = structureById.get(r.id);
      return {
        id: r.id,
        description: r.description,
        discipline: r.disc_code,
        zone: r.zone_code,
        objective: r.obj_code,
        level: r.level_n,
        variation_index: r.variation_index,
        target_duration_seconds: r.target_duration_seconds,
        target_volume_meters: r.target_volume_meters,
        structure: struct?.structure ?? null,
        structure_status: struct?.structure_status ?? "unparsed",
      };
    });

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
    const ATHLETES_SELECT = `id, first_name, last_name, email, available_days, weekly_hours_target, is_active,
         athlete_discipline_levels (
           discipline_id, level_id,
           disciplines ( code ),
           athlete_levels ( n )
         )`;

    // Los atletas de la batería de evaluación (`is_test`) quedan fuera: el
    // copiloto no debe proponerlos ni contarlos cuando el coach pregunta por
    // "sus atletas". Defensiva ante la columna sin migrar (ver
    // lib/athletes/test-visibility.ts).
    let { data, error } = await supabase
      .from("athletes")
      .select(ATHLETES_SELECT)
      .eq("is_active", true)
      .eq("is_test", false)
      .order("first_name");

    if (error && isMissingColumnError(error)) {
      ({ data, error } = await supabase
        .from("athletes")
        .select(ATHLETES_SELECT)
        .eq("is_active", true)
        .order("first_name"));
    }

    if (error) {
      return { error: "No hemos podido cargar los atletas.", athletes: [] };
    }

    // Días y horas que MANDAN (excepción → grupo → ficha), no los de la ficha.
    const pertenencias = await leerPertenenciasDeVarios(supabase, (data ?? []).map((a) => a.id));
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
        // Lo teclea el atleta: una línea, sin `<>` y recortado (N2, lib/ai/datos-del-atleta.ts).
        first_name: limpiarTextoDelAtleta(a.first_name, TOPE_NOMBRE_DEL_ATLETA),
        last_name: limpiarTextoDelAtleta(a.last_name, TOPE_NOMBRE_DEL_ATLETA),
        email: a.email,
        available_days: diasDelAtleta(a.available_days, pertenencias.get(a.id)).dias,
        weekly_hours_target: horasDelAtleta(a.weekly_hours_target, pertenencias.get(a.id)).horas,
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
    "Recupera el perfil completo de un atleta concreto: niveles por disciplina, disponibilidad, notas, lesiones y material (ficha_deportiva), vector rico de individualizacion (limitador declarado por disciplina, carencias de técnica de natación guardadas, genero, target_ctl/prioridad del evento A).",
  inputSchema: z.object({ athlete_id: z.string().uuid() }),
  execute: async ({ athlete_id }) => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("athletes")
      .select(
        `id, first_name, last_name, email, birthdate, coach_notes,
         available_days, weekly_hours_target, min_weekly_hours, max_weekly_hours,
         modality, includes_gym, is_active,
         gender, menstrual_cycle_tracking, body_weight_kg,
         performance_limiter_swim, performance_limiter_bike, performance_limiter_run,
         recovery_cycle_weeks,
         athlete_discipline_levels (
           discipline_id, level_id, years_experience,
           disciplines ( code, name ),
           athlete_levels ( n )
         )`,
      )
      .eq("id", athlete_id)
      .maybeSingle();

    if (error || !data) {
      return { error: "Atleta no encontrado." };
    }

    // El CTL de HOY, al vuelo (ya no hay columna guardada: se quedó congelada
    // el 29-ago y la IA citaba aquel número como el de hoy). `null` = sin
    // carga que lo sostenga.
    const ctlDeHoy = await ctlAnclaDeHoy(supabase, athlete_id);
    // Los datos de SALUD (lesiones, peso, ciclo) solo salen hacia la IA con el
    // consentimiento de IA del atleta (lib/consentimientos/ia-salud.ts; R-01).
    const permisoSalud = await leerPermisoSaludIA(supabase, athlete_id);
    const salud = saludParaLaIA(permisoSalud, {
      body_weight_kg: data.body_weight_kg,
      menstrual_cycle_tracking: data.menstrual_cycle_tracking,
    });
    // Lesiones en vigor (con sus restricciones) y material: la ficha
    // estructurada, la MISMA que recorta el plan del motor. Sustituye al texto
    // libre `constraints_notes`, retirado el 12-oct.
    const fichaDeportiva = await fichaDeportivaParaPrompt(athlete_id, permisoSalud);
    // Días y horas que MANDAN (excepción → grupo → ficha, los tres números de
    // las horas juntos): los que usa el motor, no los de la ficha.
    const pertenencia = await fetchPertenencia(supabase, athlete_id);
    const horasQueMandan = horasDelAtleta(data, pertenencia);
    // Problemas de técnica de natación guardados (carencias del repertorio de
    // Swim Pro + nota). Fail-soft: sin la columna, `null` y sigue.
    const tecnicaNatacion = tecnicaParaElCopiloto(
      tecnicaOVacia(await leerTecnicaNatacion(supabase, "athletes", athlete_id)),
    );

    const disciplineLevels = data.athlete_discipline_levels as unknown as Array<{
      years_experience: number | null;
      disciplines: { code: string; name: string } | null;
      athlete_levels: { n: number } | null;
    }>;

    // Años de experiencia POR DISCIPLINA — la única forma en que la ficha pide
    // los años (el global `years_training` salió de la interfaz el 11-oct).
    // Solo los declarados: un hueco es «no lo sé», nunca 0.
    const yearsExperienceByDiscipline: Record<string, number> = {};
    for (const adl of disciplineLevels) {
      const code = adl.disciplines?.code;
      if (code && adl.years_experience != null) {
        yearsExperienceByDiscipline[code] = adl.years_experience;
      }
    }

    const levels = disciplineLevels
      .map((adl) => ({
        discipline: adl.disciplines?.code ?? null,
        discipline_name: adl.disciplines?.name ?? null,
        level: adl.athlete_levels?.n ?? null,
      }))
      .filter((l) => l.discipline && l.level !== null);

    // Vector rico (Fase 2): evento de prioridad A vinculado (si existe), para
    // target_ctl/tsb_target_race_day/prioridad. Best-effort - un atleta puede
    // no tener eventos todavia.
    // Las que CUENTAN (las de su grupo ∪ las suyas, lib/carreras/), por fecha.
    const { data: goalEvents } = await leerObjetivosEfectivos(
      supabase,
      athlete_id,
      "event_date, priority, sport, distance, target_ctl, tsb_target_race_day",
      { pertenencia },
    );
    const priorityAEvent = (
      [...(goalEvents ?? [])].sort((a, b) => String(a.event_date).localeCompare(String(b.event_date))) as Array<{
        event_date: string;
        priority: string;
        sport: string | null;
        distance: string | null;
        target_ctl: number | null;
        tsb_target_race_day: number | null;
      }>
    ).find((ev) => ev.priority === "A") ?? null;

    return {
      athlete: {
        id: data.id,
        // Nombre y ficha los escribe el atleta: limpios y la ficha delimitada
        // como datos que no se obedecen (auditoría 13-dic, N2).
        aviso_datos_del_atleta: AVISO_DATOS_DEL_ATLETA,
        first_name: limpiarTextoDelAtleta(data.first_name, TOPE_NOMBRE_DEL_ATLETA),
        last_name: limpiarTextoDelAtleta(data.last_name, TOPE_NOMBRE_DEL_ATLETA),
        email: data.email,
        birthdate: data.birthdate,
        // Las notas del entrenador: UN campo, `coach_notes` (hasta el 12-oct
        // esta tool leía `athletes.notes`, el heredado, y NO las notas que el
        // entrenador escribe hoy en la ficha).
        coach_notes: data.coach_notes,
        ficha_deportiva: fichaDeportiva,
        available_days: diasDelAtleta(data.available_days, pertenencia).dias,
        weekly_hours_target: horasQueMandan.horas,
        min_weekly_hours: horasQueMandan.minimo,
        max_weekly_hours: horasQueMandan.maximo,
        weekly_hours_decided_by: origenDeHorasTexto(horasQueMandan),
        modality: data.modality,
        includes_gym: data.includes_gym,
        is_active: data.is_active,
        levels,
        // Vector rico de individualizacion (F1/Fase 2). confidence_note explica
        // al agente como citar estos datos: el LIMITADOR y su magnitud de sesgo
        // son [heuristica] (R4, Joyner & Coyle 2008 avala direccion, no %); el
        // genero/ciclo es dato declarado, no ajuste automatico de zonas (V2).
        performance_limiter: {
          natacion: data.performance_limiter_swim,
          ciclismo: data.performance_limiter_bike,
          carrera: data.performance_limiter_run,
        },
        // Carencias de técnica de natación (claves de technique-drills.ts):
        // generate_swim_technique_block las usa si se pide técnica sin decir cuál.
        tecnica_natacion: tecnicaNatacion,
        gender: data.gender,
        menstrual_cycle_tracking: salud.menstrual_cycle_tracking,
        years_experience_by_discipline: yearsExperienceByDiscipline,
        body_weight_kg: salud.body_weight_kg,
        datos_de_salud: permisoSalud.permitido ? "autorizados por el atleta" : AVISO_SIN_SALUD,
        current_ctl: ctlDeHoy,
        recovery_cycle_weeks: data.recovery_cycle_weeks,
        priority_a_event: priorityAEvent
          ? {
              event_date: priorityAEvent.event_date,
              sport: priorityAEvent.sport,
              distance: priorityAEvent.distance,
              target_ctl: priorityAEvent.target_ctl,
              tsb_target_race_day: priorityAEvent.tsb_target_race_day,
            }
          : null,
        confidence_note:
          "[heuristica] El limitador declarado y su magnitud de sesgo (k=0.10 default) NO tienen % validado por RCT " +
          "(Joyner & Coyle 2008 avala que el limitante es deporte-especifico, no cuantifica cuanto reasignar). " +
          "Cita el limitador como orientacion del coach, nunca como [evidencia]. Genero/ciclo menstrual es dato " +
          "declarado (V1): el ajuste fino de zonas por fase del ciclo es V2 - si esta activo, menciona que el " +
          "umbral puede diferir segun fase del ciclo.",
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: get_active_periodization                                              */
/* -------------------------------------------------------------------------- */

/**
 * Shape compartida por las 3 queries de getActivePeriodization (activa /
 * próxima / recién terminada) — factorizada para no triplicar el `.select()`
 * y para que las 3 devuelvan los mismos campos (incluye `microcycles` para
 * poder calcular first_microcycle/last_microcycle sin una query aparte).
 */
const PERIODIZATION_SELECT_WITH_MESOCYCLES = `id, name, start_date, end_date, notes,
     mesocycles (
       id, order_index, start_date, end_date, weekly_hours_target,
       training_phases ( code, name ),
       microcycles ( id, week_start )
     )`;

type RawMesocycleWithWeeks = {
  id: string;
  order_index: number;
  start_date: string;
  end_date: string;
  weekly_hours_target: number | null;
  training_phases: { code: string; name: string } | null;
  microcycles: Array<{ id: string; week_start: string }> | null;
};

const getActivePeriodization = tool({
  description:
    "Obtiene la periodización relevante de un atleta: la activa (contiene hoy) o, si no hay ninguna en curso, la más próxima en el futuro (plan aún no empezado) o, si tampoco hay ninguna futura, la más recientemente terminada — NUNCA un vacío ambiguo si el atleta tiene algún plan. Incluye mesociclos, fase actual y temporal_status ('not_started'|'active'|'finished') explícito; cuando no hay semana activa por ese motivo, incluye first_microcycle/last_microcycle para poder repasar la primera semana o resumir la última sin pedirle fechas al coach.",
  inputSchema: z.object({ athlete_id: z.string().uuid() }),
  execute: async ({ athlete_id }) => {
    const supabase = await createClient();
    const today = new Date().toISOString().slice(0, 10);

    // 1) Try a periodization currently active (contains today).
    const { data: active, error: activeErr } = await supabase
      .from("periodizations")
      .select(PERIODIZATION_SELECT_WITH_MESOCYCLES)
      .eq("athlete_id", athlete_id)
      .lte("start_date", today)
      .gte("end_date", today)
      .order("start_date", { ascending: true })
      .limit(1);

    let periodization = active && active.length > 0 ? active[0] : null;

    // 2) None active: the closest one still to come (not_started).
    if (!periodization && !activeErr) {
      const { data: upcoming } = await supabase
        .from("periodizations")
        .select(PERIODIZATION_SELECT_WITH_MESOCYCLES)
        .eq("athlete_id", athlete_id)
        .gt("start_date", today)
        .order("start_date", { ascending: true })
        .limit(1);

      periodization = upcoming && upcoming.length > 0 ? upcoming[0] : null;
    }

    // 3) Nada activo ni futuro: el coach puede seguir preguntando por un plan
    // que simplemente TERMINÓ (Hallazgo #6, Review 2.0 — el copiloto
    // respondía "no encuentro la semana activa, ¿me das el rango de
    // fechas?" en vez de decir la verdad). Sin este fallback, un plan
    // terminado era indistinguible de "este atleta nunca tuvo periodización"
    // — ambos devolvían `{ periodization: null }`.
    if (!periodization && !activeErr) {
      const { data: recentlyFinished } = await supabase
        .from("periodizations")
        .select(PERIODIZATION_SELECT_WITH_MESOCYCLES)
        .eq("athlete_id", athlete_id)
        .lt("end_date", today)
        .order("end_date", { ascending: false })
        .limit(1);

      periodization =
        recentlyFinished && recentlyFinished.length > 0
          ? recentlyFinished[0]
          : null;
    }

    if (!periodization) {
      return { periodization: null };
    }

    // Fetch the goal event linked to this periodization
    const { data: goalEventRows } = await supabase
      .from("athlete_goal_events")
      .select("event_date, name, priority, sport, distance")
      .eq("periodization_id", periodization.id)
      .eq("priority", "A")
      .limit(1);

    const primaryGoalEvent = goalEventRows && goalEventRows.length > 0
      ? goalEventRows[0]
      : null;

    const rawMesocycles =
      periodization.mesocycles as unknown as RawMesocycleWithWeeks[];

    const mesocycles = rawMesocycles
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

    // Estado temporal EXPLÍCITO del plan (Hallazgo #6): siempre presente
    // cuando `periodization` no es null — nunca un vacío ambiguo. Ver
    // lib/periodization/plan-temporal-state.ts para la convención de bordes.
    const temporalState = planTemporalState(
      { start_date: periodization.start_date, end_date: periodization.end_date },
      today,
    );

    const allMicrocycles = rawMesocycles.flatMap((m) => m.microcycles ?? []);
    const firstMicrocycle = pickFirstMicrocycle(allMicrocycles);
    const lastMicrocycle = pickLastMicrocycle(allMicrocycles);

    return {
      periodization: {
        id: periodization.id,
        name: periodization.name,
        start_date: periodization.start_date,
        end_date: periodization.end_date,
        event_date: primaryGoalEvent?.event_date ?? null,
        // El nombre de la carrera puede venir del atleta (Nexo): limpio (N2).
        event_name: limpiarTextoDelAtletaONull(primaryGoalEvent?.name, TOPE_NOMBRE_DEL_ATLETA),
        event_priority: primaryGoalEvent?.priority ?? null,
        event_distance: primaryGoalEvent?.distance ?? null,
        notes: periodization.notes,
        mesocycles,
        current_mesocycle: currentMeso,
        // --- Hallazgo #6: conciencia de estado del plan ---------------------
        temporal_status: temporalState.status as PlanTemporalStatus,
        ...(temporalState.status === "not_started"
          ? { days_until_start: temporalState.daysUntilStart }
          : {}),
        ...(temporalState.status === "finished"
          ? { days_since_end: temporalState.daysSinceEnd }
          : {}),
        // Semana más temprana/tardía del plan — permiten encadenar
        // summarize_microcycle(first_microcycle.id / last_microcycle.id) sin
        // depender de que el coach tenga una semana seleccionada en la UI
        // (el caso roto: plan terminado, sin semana activa en el cliente).
        first_microcycle: firstMicrocycle,
        last_microcycle: lastMicrocycle,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: summarize_microcycle                                                  */
/* -------------------------------------------------------------------------- */

const summarizeMicrocycle = tool({
  description:
    "Resumen de un microciclo (una semana): workouts asignados por día, totales por disciplina y carga semanal. Incluye el temporal_status ('not_started'|'active'|'finished') del plan al que pertenece esta semana, para poder decir si es la semana actual, una futura o la última de un plan ya terminado.",
  inputSchema: z.object({ microcycle_id: z.string().uuid() }),
  execute: async ({ microcycle_id }) => {
    const supabase = await createClient();
    const { data: micro, error: microErr } = await supabase
      .from("microcycles")
      .select(
        `id, week_start, notes,
         mesocycles (
           id, start_date, end_date, training_phases ( code, name ),
           periodizations ( id, start_date, end_date )
         ),
         workout_assignments (
           id, scheduled_date, scheduled_time, status, custom_description,
           planned_duration_s,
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
      /** La duración que el PLAN fija para esta sesión; manda sobre la del
       *  catálogo (`lib/workouts/assignment-duration.ts`). */
      planned_duration_s: number | null;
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
      // La del PLAN manda sobre la del catálogo: este resumen es la entrada del
      // copiloto, y con la columna del catálogo le contaba al modelo unas horas
      // que el plan ya había sustituido.
      const duration = duracionQueManda(
        a.planned_duration_s,
        block?.target_duration_seconds,
      );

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
              // La duración EFECTIVA de esta sesión, no la de la pieza
              // compartida del catálogo (ver `duration` arriba).
              target_duration_seconds:
                a.planned_duration_s ?? block?.target_duration_seconds ?? null,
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
      periodizations: { id: string; start_date: string; end_date: string } | null;
    } | null;

    // Hallazgo #6 (Review 2.0): esta semana pertenece a un plan que puede
    // estar activo, ya terminado o aún sin empezar — decirlo explícito evita
    // que el LLM asuma silenciosamente que "resumir el microciclo" implica
    // que es LA semana actual (p.ej. al resumir la última semana de un plan
    // ya terminado, encadenado desde get_active_periodization.last_microcycle).
    // `today` en UTC, misma convención que getActivePeriodization en este
    // fichero (no el local-time por defecto del helper).
    const today = new Date().toISOString().slice(0, 10);
    const periodizationInfo = meso?.periodizations
      ? {
          id: meso.periodizations.id,
          start_date: meso.periodizations.start_date,
          end_date: meso.periodizations.end_date,
          temporal_status: planTemporalState(meso.periodizations, today).status,
        }
      : null;

    return {
      microcycle: {
        id: micro.id,
        week_start: micro.week_start,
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
        periodization: periodizationInfo,
        by_day: byDay,
        totals_by_discipline: totalsByDiscipline,
        total_assignments: assignments.length,
      },
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Internal helpers                                                            */
/* -------------------------------------------------------------------------- */

type WorkoutBlockShape = {
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
  disciplines: { code: string } | null;
  zones: { code: string } | null;
  objectives: { code: string } | null;
  athlete_levels: { n: number } | null;
};

type WorkoutSummary = {
  id: number;
  description: string;
  discipline: string | null;
  zone: string | null;
  objective: string | null;
  level: number | null;
  variation_index: number;
  target_duration_seconds: number | null;
  target_volume_meters: number | null;
};

async function fetchWorkoutSummary(
  workout_id: number,
): Promise<WorkoutSummary | null> {
  const supabase = await createClient();
  const { data } = await supabase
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

  if (!data) return null;
  const block = data.workout_blocks as unknown as WorkoutBlockShape | null;
  return {
    id: data.id,
    description: data.description,
    variation_index: data.variation_index,
    discipline: block?.disciplines?.code ?? null,
    zone: block?.zones?.code ?? null,
    objective: block?.objectives?.code ?? null,
    level: block?.athlete_levels?.n ?? null,
    target_duration_seconds: block?.target_duration_seconds ?? null,
    target_volume_meters: block?.target_volume_meters ?? null,
  };
}

/** Distancia mínima de redondeo por disciplina al escalar (m). */
function roundToForDiscipline(code: DisciplineCode | null): number {
  return code === "natacion" ? 25 : 100;
}

type WorkoutWithStructure = {
  id: number;
  description: string;
  discipline: DisciplineCode | null;
  discipline_raw: string | null;
  zone: string | null;
  zone_raw: string | null;
  structure_status: string;
  /** Estructura resuelta: la de DB si es válida, o parseada al vuelo. */
  structure: WorkoutStructure | null;
  /** De dónde salió la estructura devuelta. */
  structure_source: "stored" | "parsed" | "none";
  /** Estado del parseo al vuelo (solo cuando structure_source === "parsed"). */
  parse_status?: "parsed" | "partial" | "unparsed";
};

/**
 * Carga un workout con su estructura. Prioriza `workouts.structure` (fuente de
 * verdad). Si no hay estructura válida pero sí descripción + disciplina,
 * intenta parsear al vuelo con `parseWorkoutDescription` (E2). No persiste nada.
 */
async function fetchWorkoutWithStructure(
  workout_id: number,
): Promise<WorkoutWithStructure | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("workouts")
    .select(
      `id, description, structure, structure_status,
       workout_blocks ( structure, disciplines ( code ), zones ( code ) )`,
    )
    .eq("id", workout_id)
    .maybeSingle();

  if (!data) return null;

  const block = data.workout_blocks as unknown as {
    structure: unknown;
    disciplines: { code: string } | null;
    zones: { code: string } | null;
  } | null;
  const disciplineRaw = block?.disciplines?.code ?? null;
  const discipline = asDisciplineCode(disciplineRaw);
  const zoneRaw = block?.zones?.code ?? null;

  const base: WorkoutWithStructure = {
    id: data.id,
    description: data.description,
    discipline,
    discipline_raw: disciplineRaw,
    zone: zoneRaw,
    zone_raw: zoneRaw,
    structure_status: data.structure_status,
    structure: null,
    structure_source: "none",
  };

  // 1) Estructura almacenada en workouts y válida → fuente de verdad.
  if (isValidStructure(data.structure)) {
    base.structure = data.structure;
    base.structure_source = "stored";
    return base;
  }

  // 2) Coalesce: cae a workout_blocks.structure antes de parsear al vuelo.
  if (isValidStructure(block?.structure)) {
    base.structure = block!.structure as WorkoutStructure;
    base.structure_source = "stored";
    return base;
  }

  // 3) Parse al vuelo si tenemos descripción + disciplina conocida.
  if (discipline && data.description) {
    const parsed = parseWorkoutDescription(data.description, discipline);
    base.parse_status = parsed.status;
    if (parsed.structure && isValidStructure(parsed.structure)) {
      base.structure = parsed.structure;
      base.structure_source = "parsed";
    }
  }

  return base;
}

/**
 * Encuentra el microciclo del atleta cuya semana contiene `scheduled_date`.
 * Devuelve `null` si no hay periodización activa en ese día.
 */
async function findMicrocycleForDate(
  athlete_id: string,
  scheduled_date: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("periodizations")
    .select(
      `id,
       mesocycles (
         id,
         microcycles ( id, week_start )
       )`,
    )
    .eq("athlete_id", athlete_id)
    .lte("start_date", scheduled_date)
    .gte("end_date", scheduled_date)
    .limit(1)
    .maybeSingle();

  if (!data) return null;

  const target = new Date(scheduled_date + "T00:00:00Z").getTime();
  const mesocycles = data.mesocycles as unknown as Array<{
    microcycles: Array<{ id: string; week_start: string }>;
  }>;

  for (const meso of mesocycles ?? []) {
    for (const micro of meso.microcycles ?? []) {
      const start = new Date(micro.week_start + "T00:00:00Z").getTime();
      const end = start + 7 * 24 * 60 * 60 * 1000;
      if (target >= start && target < end) return micro.id;
    }
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Tool: propose_assignment                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Convierte la salida de `createSessionFromMain` en un payload listo para
 * embeber en `session_summary` que la UI renderiza.
 */
function buildSessionSummary(
  res: CreateSessionResult,
  disciplineCode: string,
) {
  return {
    discipline: disciplineCode,
    total_duration_minutes: Math.round(res.total_duration_seconds / 60),
    segments: res.segments.map((s: SegmentSummary) => ({
      kind: s.kind,
      description: s.description,
      duration_minutes: s.duration_minutes,
      workout_id: s.workout_id,
    })),
  };
}

const proposeAssignment = tool({
  description:
    "Crea una PROPUESTA de asignación de un workout a un día (estado pending). NUNCA crea el workout_assignment real — eso lo hace el coach pulsando Aceptar. Si no conoces el microcycle_id, pasa athlete_id y se infiere a partir de scheduled_date. Por defecto envuelve el workout en una sesión completa (warmup + main + cooldown). Pasa wrap_in_session=false si quieres solo el bloque suelto.",
  inputSchema: z.object({
    athlete_id: z.string().uuid().describe("UUID del atleta dueño del plan"),
    scheduled_date: isoDate.describe("Fecha en formato YYYY-MM-DD"),
    workout_id: z.number().int().positive().describe("ID del workout en la biblioteca"),
    rationale: z
      .string()
      .describe(
        "Frase corta que explica al coach por qué propones este workout en este día",
      ),
    microcycle_id: z.string().uuid().optional(),
    batch_id: z.string().uuid().optional(),
    scheduled_time: hhmm.optional(),
    conversation_id: z.string().uuid().optional(),
    wrap_in_session: z
      .boolean()
      .default(true)
      .describe(
        "Si true (default), envuelve el workout en una sesión completa con calentamiento y vuelta a la calma. Si false, propone solo el bloque suelto.",
      ),
  }),
  execute: async ({
    athlete_id,
    scheduled_date,
    workout_id,
    rationale,
    microcycle_id,
    batch_id,
    scheduled_time,
    conversation_id,
    wrap_in_session,
  }) => {
    const user = await requireCoach();
    const supabase = await createClient();

    // Resolve microcycle if not provided.
    let resolvedMicro = microcycle_id ?? null;
    if (!resolvedMicro) {
      resolvedMicro = await findMicrocycleForDate(athlete_id, scheduled_date);
      if (!resolvedMicro) {
        return {
          error:
            "No hay microciclo que contenga esa fecha. Pide al coach que cree una periodización primero, o pasa microcycle_id explícito.",
        };
      }
    }

    const workout = await fetchWorkoutSummary(workout_id);
    if (!workout) {
      return { error: "Workout no encontrado." };
    }

    // --- Rama A: envolver en sesión completa ---------------------------
    if (wrap_in_session) {
      const disc = workout.discipline;
      if (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera") {
        return {
          error: `No podemos envolver en sesión un workout sin disciplina válida (${disc ?? "null"}).`,
        };
      }
      let sessionResult: CreateSessionResult;
      try {
        sessionResult = await createSessionFromMain({
          userId: user.id,
          disciplineCode: disc,
          mainWorkoutId: workout_id,
          durationTargetMinutes:
            workout.target_duration_seconds != null
              ? Math.round(workout.target_duration_seconds / 60)
              : null,
        });
      } catch (err) {
        // Todos los `catch` de este fichero seguían el mismo molde: una frase
        // buena en español y, pegada detrás, `err.message` CRUDO. El prefijo se
        // conserva tal cual (es lo que el entrenador necesita saber que se quedó
        // sin hacer); lo que desaparece es la cola en inglés, que con la cuenta
        // de OpenAI sin saldo era literalmente el texto de facturación con su
        // enlace. Ese detalle no se pierde: `mensajeYRegistro` lo manda al
        // registro, donde sirve para diagnosticar, y no a su pantalla.
        return {
          error: mensajeYRegistro("tools.propose_assignment", err, {
            queIntentaba: "No hemos podido crear la sesión",
            userId: user.id,
            contexto: { workout_id },
          }),
        };
      }

      type ProposalInsertWithSession = Omit<
        Database["public"]["Tables"]["ai_workout_proposals"]["Insert"],
        "workout_id"
      > & {
        session_id?: string | null;
        workout_id?: number | null;
      };
      const insertPayload: ProposalInsertWithSession = {
        user_id: user.id,
        conversation_id: conversation_id ?? null,
        microcycle_id: resolvedMicro,
        // workout_id se omite (la migración lo hizo nullable y el check XOR lo permite con session_id)
        workout_id: null,
        session_id: sessionResult.session_id,
        scheduled_date,
        scheduled_time: scheduled_time ?? null,
        rationale,
        batch_id: batch_id ?? null,
      };

      const { data: inserted, error: insertErr } = await supabase
        .from("ai_workout_proposals")
        .insert(insertPayload as never)
        .select("id")
        .single();

      if (insertErr || !inserted) {
        // Ojo al caso sin error: si el insert devuelve cero filas, `insertErr`
        // es null y la puerta recibe `null`. Lo clasifica como "desconocido",
        // que es justo la respuesta honesta —no se guardó y no sabemos por qué—
        // en vez del «: desconocido» que había antes y no decía nada.
        return {
          error: mensajeYRegistro("tools.propose_assignment", insertErr, {
            queIntentaba: "No hemos podido crear la propuesta",
            userId: user.id,
            contexto: { workout_id, con_sesion: true },
          }),
        };
      }

      return {
        proposal_id: inserted.id,
        session_id: sessionResult.session_id,
        scheduled_date,
        scheduled_time: scheduled_time ?? null,
        microcycle_id: resolvedMicro,
        batch_id: batch_id ?? null,
        rationale,
        session_summary: buildSessionSummary(sessionResult, disc),
      };
    }

    // --- Rama B: bloque suelto (compat) --------------------------------
    const { data: inserted, error: insertErr } = await supabase
      .from("ai_workout_proposals")
      .insert({
        user_id: user.id,
        conversation_id: conversation_id ?? null,
        microcycle_id: resolvedMicro,
        workout_id,
        scheduled_date,
        scheduled_time: scheduled_time ?? null,
        rationale,
        batch_id: batch_id ?? null,
      })
      .select("id")
      .single();

    if (insertErr || !inserted) {
      return {
        error: mensajeYRegistro("tools.propose_assignment", insertErr, {
          queIntentaba: "No hemos podido crear la propuesta",
          userId: user.id,
          contexto: { workout_id, con_sesion: false },
        }),
      };
    }

    return {
      proposal_id: inserted.id,
      scheduled_date,
      scheduled_time: scheduled_time ?? null,
      microcycle_id: resolvedMicro,
      batch_id: batch_id ?? null,
      rationale,
      workout_summary: workout,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: list_recent_assignments                                               */
/* -------------------------------------------------------------------------- */

const listRecentAssignments = tool({
  description:
    "Lista los workouts asignados a un atleta en los últimos N días. Útil para evitar repetir entrenos al proponer un plan semanal.",
  inputSchema: z.object({
    athlete_id: z.string().uuid(),
    days_back: z.number().int().min(1).max(180).default(30),
    discipline: disciplineEnum.optional(),
  }),
  execute: async ({ athlete_id, days_back, discipline }) => {
    const supabase = await createClient();

    const today = new Date();
    const from = new Date(today);
    from.setDate(from.getDate() - days_back);
    const fromIso = from.toISOString().slice(0, 10);
    const toIso = today.toISOString().slice(0, 10);

    const { data, error } = await supabase
      .from("workout_assignments")
      .select(
        `id, scheduled_date, status, workout_id,
         microcycles!inner (
           mesocycles!inner ( periodization_id, periodizations!inner ( athlete_id ) )
         ),
         workouts (
           id,
           workout_blocks (
             disciplines ( code ),
             zones ( code ),
             athlete_levels ( n )
           )
         )`,
      )
      .gte("scheduled_date", fromIso)
      .lte("scheduled_date", toIso)
      .order("scheduled_date", { ascending: false })
      .limit(200);

    if (error) {
      return { error: "No hemos podido cargar las asignaciones.", assignments: [] };
    }

    type Row = {
      id: string;
      scheduled_date: string;
      status: string;
      workout_id: number | null;
      microcycles: {
        mesocycles: {
          periodization_id: string;
          periodizations: { athlete_id: string };
        };
      };
      workouts: {
        id: number;
        workout_blocks: {
          disciplines: { code: string } | null;
          zones: { code: string } | null;
          athlete_levels: { n: number } | null;
        } | null;
      } | null;
    };

    const rows = (data as unknown as Row[]) ?? [];

    const filtered = rows
      .filter(
        (r) =>
          r.microcycles?.mesocycles?.periodizations?.athlete_id === athlete_id,
      )
      .map((r) => ({
        scheduled_date: r.scheduled_date,
        workout_id: r.workout_id,
        disc_code: r.workouts?.workout_blocks?.disciplines?.code ?? null,
        zone_code: r.workouts?.workout_blocks?.zones?.code ?? null,
        level_n: r.workouts?.workout_blocks?.athlete_levels?.n ?? null,
        status: r.status,
      }))
      .filter((r) => (discipline ? r.disc_code === discipline : true));

    return { assignments: filtered };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: get_mesocycle_targets                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Heurística de distribución de intensidad por fase (proporciones aproximadas
 * del tiempo total). Se documenta aquí porque la IA la usa para construir
 * planes coherentes. NO es validación dura.
 *  - base: aerobic-dominant — 80% Z1-Z3 / 15% Z4-Z5 / 5% Z6+
 *  - build: introduce umbral — 60% Z1-Z3 / 30% Z4-Z5 / 10% Z6+
 *  - peak: alta intensidad — 50% Z1-Z3 / 30% Z4-Z5 / 20% Z6+
 *  - taper: reduce volumen pero mantiene chispa — 60% Z1-Z3 / 30% Z4-Z5 / 10% Z6+
 *  - recovery: todo aeróbico — 95% Z1-Z3 / 5% Z4-Z5 / 0% Z6+
 */
function intensityDistributionForPhase(code: string | null): {
  z1_3: number;
  z4_5: number;
  z6_plus: number;
} {
  switch ((code ?? "").toLowerCase()) {
    case "base":
      return { z1_3: 0.8, z4_5: 0.15, z6_plus: 0.05 };
    case "build":
      return { z1_3: 0.6, z4_5: 0.3, z6_plus: 0.1 };
    case "peak":
      return { z1_3: 0.5, z4_5: 0.3, z6_plus: 0.2 };
    case "taper":
      return { z1_3: 0.6, z4_5: 0.3, z6_plus: 0.1 };
    case "recovery":
      return { z1_3: 0.95, z4_5: 0.05, z6_plus: 0 };
    default:
      return { z1_3: 0.75, z4_5: 0.2, z6_plus: 0.05 };
  }
}

const getMesocycleTargets = tool({
  description:
    "Obtiene los objetivos del mesociclo: fase, horas semanales objetivo, distribución estimada de intensidad y atleta dueño. Úsalo ANTES de proponer un plan semanal.",
  inputSchema: z.object({ mesocycle_id: z.string().uuid() }),
  execute: async ({ mesocycle_id }) => {
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("mesocycles")
      .select(
        `id, start_date, end_date, weekly_hours_target, periodization_id,
         training_phases ( code, name ),
         periodizations ( athlete_id )`,
      )
      .eq("id", mesocycle_id)
      .maybeSingle();

    if (error || !data) {
      return { error: "Mesociclo no encontrado." };
    }

    const phase = data.training_phases as unknown as {
      code: string;
      name: string;
    } | null;
    const periodization = data.periodizations as unknown as {
      athlete_id: string;
    } | null;

    return {
      mesocycle_id: data.id,
      phase: phase ? { code: phase.code, name: phase.name } : null,
      weekly_hours_target: data.weekly_hours_target,
      intensity_distribution: intensityDistributionForPhase(phase?.code ?? null),
      start_date: data.start_date,
      end_date: data.end_date,
      periodization_id: data.periodization_id,
      athlete_id: periodization?.athlete_id ?? null,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: cancel_proposals_in_batch                                             */
/* -------------------------------------------------------------------------- */

const cancelProposalsInBatch = tool({
  description:
    "Cancela (status='rejected') todas las propuestas pendientes de un batch. Útil cuando el coach descarta un plan semanal entero.",
  inputSchema: z.object({ batch_id: z.string().uuid() }),
  execute: async ({ batch_id }) => {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("ai_workout_proposals")
      .update({ status: "rejected", decided_at: new Date().toISOString() })
      .eq("batch_id", batch_id)
      .eq("status", "pending")
      .select("id");

    if (error) {
      return {
        error: mensajeYRegistro("tools.cancel_proposals_in_batch", error, {
          queIntentaba: "No hemos podido cancelar",
          contexto: { batch_id },
        }),
        cancelled: 0,
      };
    }
    return { cancelled: (data ?? []).length };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: propose_microcycle_plan                                               */
/* -------------------------------------------------------------------------- */

const proposeMicrocyclePlan = tool({
  description:
    "Genera un PLAN COMPLETO para un microciclo (semana entera) respetando la disponibilidad del atleta, las horas objetivo del mesociclo y los entrenos ya asignados recientemente. Crea N propuestas en estado pending agrupadas por un batch_id. Por defecto cada propuesta es una sesión completa (warmup + main + cooldown). Pasa wrap_in_session=false si quieres solo bloques sueltos. El coach las acepta/rechaza desde la UI.",
  inputSchema: z.object({
    microcycle_id: z.string().uuid(),
    hours_target: z.number().positive().optional(),
    allowed_days: z
      .array(z.number().int().min(1).max(7))
      .optional()
      .describe("Días permitidos (1=L .. 7=D). Si no llega, usa disponibilidad del atleta."),
    exclude_workout_ids: z.array(z.number().int().positive()).optional(),
    conversation_id: z.string().uuid().optional(),
    wrap_in_session: z
      .boolean()
      .default(true)
      .describe(
        "Si true (default), cada propuesta se materializa como sesión completa. Si false, cada propuesta es un bloque suelto.",
      ),
  }),
  execute: async ({
    microcycle_id,
    hours_target,
    allowed_days,
    exclude_workout_ids,
    conversation_id,
    wrap_in_session,
  }) => {
    const user = await requireCoach();

    // Rate-limit interno para generación de plan: 5/min/user. Si se rebasa,
    // se devuelve un error claro que el modelo verá y comunicará al usuario.
    const rl = checkRateLimit(
      `${user.id}:plan`,
      PLAN_RATE_MAX,
      PLAN_RATE_WINDOW_MS,
    );
    if (!rl.ok) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((rl.retryAfterMs ?? 1000) / 1000),
      );
      logEvent({
        event: "chat.plan.rate_limited",
        level: "warn",
        user_id: user.id,
        status: "rate_limited",
        retry_after_s: retryAfterSec,
      });
      return {
        error: `Has alcanzado el límite de generación de planes semanales (${PLAN_RATE_MAX}/min). Espera ${retryAfterSec}s y vuelve a intentarlo.`,
      };
    }

    const supabase = await createClient();

    // --- 1) Recoger contexto: microciclo + mesociclo + atleta -------------
    const { data: micro, error: microErr } = await supabase
      .from("microcycles")
      .select(
        `id, week_start, notes, microcycle_type,
         mesocycles (
           id, weekly_hours_target, start_date, end_date,
           training_phases ( code, name ),
           periodizations (
             id,
             methodology_id,
             athletes (
               id, first_name, last_name, available_days, weekly_hours_target,
               min_weekly_hours, max_weekly_hours, modality, includes_gym,
                              athlete_discipline_levels (
                 disciplines ( code ),
                 athlete_levels ( n )
               )
             )
           )
         )`,
      )
      .eq("id", microcycle_id)
      .maybeSingle();

    if (microErr || !micro) {
      return { error: "Microciclo no encontrado." };
    }

    type MesoCtx = {
      id: string;
      weekly_hours_target: number | null;
      training_phases: { code: string; name: string } | null;
      periodizations: {
        id: string;
        methodology_id: string | null;
        athletes: {
          id: string;
          first_name: string;
          last_name: string;
          // NULL = el atleta no ha declarado sus días (columna anulable desde
          // 20260815140000). El tipo escrito a mano decía `number[]` y MENTÍA:
          // `tsc` no puede ver dentro de un cast de PostgREST, así que un NULL
          // habría viajado hasta abajo sin que nada lo detectara.
          available_days: number[] | null;
          weekly_hours_target: number | null;
          min_weekly_hours: number | null;
          max_weekly_hours: number | null;
          modality: string | null;
          includes_gym: boolean | null;
          athlete_discipline_levels: Array<{
            disciplines: { code: string } | null;
            athlete_levels: { n: number } | null;
          }>;
        };
      };
    };
    const meso = micro.mesocycles as unknown as MesoCtx | null;
    if (!meso) {
      return { error: "Microciclo sin mesociclo asociado." };
    }
    const athlete = meso.periodizations.athletes;

    const phaseCode = meso.training_phases?.code ?? null;

    // Obtener zone_targets reales de la DB (tabla microcycle_zone_targets).
    // El motor los usa internamente; si no hay datos, cae en su heurística por fase.
    const zoneTargetsMap = await fetchMicrocycleZoneTargets([microcycle_id]);
    const dbZoneTargets: MicrocycleZoneTargetRow[] = zoneTargetsMap.get(microcycle_id) ?? [];

    // Presupuesto ASUMIDO cuando no hay horas por ningún lado: la MISMA fuente
    // que el motor determinista (`fallbackWeeklyHours`, discipline-volume.ts).
    // Antes era un `?? 6` a pelo, una hora MENOS que las 7 del motor y cuatro
    // menos que las 10 de `generate-week-v2` — el mismo atleta recibía tres
    // presupuestos distintos según por dónde entrara, y solo el del motor
    // levantaba el aviso `horas_asumidas`.
    //
    // `athlete.modality` habla el vocabulario de la FICHA
    // (`triathlon|running_only|cycling_only|swimming_only`), NO el del motor
    // (`triathlon|running|cycling|swimming|duathlon`). El `as Modality | null`
    // que había aquí se lo hacía creer a `tsc` y dejaba
    // `FALLBACK_WEEKLY_HOURS["running_only"] → undefined → .beginner →
    // TypeError` armado para los 6 atletas mono-deporte de la base. Se traduce
    // con el traductor único (`modalidadDeFicha`) y, si la ficha no lo dice, se
    // asume la modalidad por defecto explícitamente.
    // Las del bloque, si no las del grupo (salvo excepción), si no las de la
    // ficha: la regla única (`horasDelBloque`) que usa el sembrado del motor.
    const pertenencia = await fetchPertenencia(supabase, athlete.id);
    // Los tres números de QUIEN MANDA, juntos: la referencia y su rango (el
    // mínimo y el máximo del grupo si manda el grupo, nunca los de la ficha).
    const horasQueMandan = horasDelBloque(meso.weekly_hours_target, athlete, pertenencia);
    const hours =
      hours_target ??
      horasQueMandan.horas ??
      fallbackWeeklyHours(modalidadDeFicha(athlete.modality) ?? MODALIDAD_ASUMIDA);
    // Sin días declarados se asumen los 7 (`availableDaysOrAssumed`), la misma
    // suposición que el motor determinista y con el mismo nombre — antes esto
    // pasaba el valor crudo y un NULL habría llegado a un `.length` aguas abajo.
    const days = allowed_days && allowed_days.length > 0
      ? allowed_days
      : availableDaysOrAssumed(diasDelAtleta(athlete.available_days, pertenencia).dias);

    const levelsByDiscipline = athlete.athlete_discipline_levels
      .map((l) => ({
        discipline: l.disciplines?.code ?? null,
        level: l.athlete_levels?.n ?? null,
      }))
      .filter((l): l is { discipline: string; level: number } =>
        Boolean(l.discipline && l.level !== null),
      );

    // --- 2) Recoger asignaciones recientes para evitar repetir ----------
    // Mira los últimos 21 días del ATLETA (no solo el microciclo actual),
    // de forma que semanas previas también excluyan workouts repetidos.
    const recentFrom = new Date();
    recentFrom.setDate(recentFrom.getDate() - 21);
    const { data: recent } = await supabase
      .from("workout_assignments")
      .select(
        `workout_id, scheduled_date,
         microcycles!inner ( mesocycles!inner ( periodization_id ) )`,
      )
      .gte("scheduled_date", recentFrom.toISOString().slice(0, 10))
      .eq("microcycles.mesocycles.periodization_id", meso.periodizations.id)
      .limit(200);

    const recentWorkoutIds = new Set<number>();
    for (const r of (recent as Array<{ workout_id: number | null }> | null) ?? []) {
      if (r.workout_id != null) recentWorkoutIds.add(r.workout_id);
    }
    for (const id of exclude_workout_ids ?? []) recentWorkoutIds.add(id);

    // Obtener methodologyCode para el motor compartido.
    //
    // SIN METODOLOGÍA = SIN METODOLOGÍA. Aquí había un fallback a
    // "polarized_80_20" (un código REAL, no un centinela): un plan al que el
    // coach no le puso escuela se planificaba como polarizado y nadie se
    // enteraba — ni el plan, ni la telemetría, ni él. Era la mentira que la
    // spec fase3 §5.1 señala como la peor de las dos, porque el otro camino
    // (el 400 de generate-week-v2) al menos se veía.
    //
    // Ahora se propaga `null` hasta planWeekStructure, que arma la semana sobre
    // un andamio DECLARADO y devuelve el aviso en `warnings`/`notes`. Lo que se
    // pierde sin metodología no es la semana: es el juez.
    const methodologyId: string | null = meso.periodizations.methodology_id ?? null
    let methodologyCode: string | null = null
    if (methodologyId) {
      const methodCtx = await fetchMethodologyAiContextByPeriodizationId(meso.periodizations.id)
      if (methodCtx) methodologyCode = methodCtx.methodology_code
    }

    // Nivel global del atleta (promedio redondeado de sus disciplinas)
    const athleteLevelN = levelsByDiscipline.length > 0
      ? Math.round(levelsByDiscipline.reduce((sum, l) => sum + l.level, 0) / levelsByDiscipline.length)
      : 5

    // phaseCode viene de training_phases.code (espanol: base/especifico/pico/
    // descarga/transicion). Mapeamos a la meta-fase del motor; un whitelist
    // ingenuo colapsaba todo salvo "base" al fallback "base".
    const normalizedPhase: WorkoutSelectorInput["phase"] =
      motorPhaseFromTrainingPhaseCode(phaseCode)

    // Semana de descarga: mismo criterio que isDeloadWeekType (Motor A,
    // lib/periodization/assign-catalog-workouts.ts) — REC/RECU son descarga
    // real y AJUSTE es la semana recortada del taper. Sin esto,
    // selectWorkoutsForMicrocycle recibía isDeloadWeek=false (su default)
    // SIEMPRE, así que toda semana de descarga generada por el chat intentaba
    // SUBIR peldaño en vez de bajarlo.
    const isDeloadWeek = isDeloadWeekType(micro.microcycle_type)

    const selectorOutput = await selectWorkoutsForMicrocycle(
      {
        athleteId: athlete.id,
        microcycleId: microcycle_id,
        phase: normalizedPhase,
        // `null`, no el centinela "none": el motor ya acepta la ausencia y
        // fingir un id que no existe solo servía para callar al compilador.
        methodologyId,
        methodologyCode,
        availableDays: days,
        weeklyHours: hours,
        zoneTargets: dbZoneTargets,
        recentWorkoutIds,
        athleteLevelN,
        isDeloadWeek,
        weeklyHoursMin: horasQueMandan.minimo,
        weeklyHoursMax: horasQueMandan.maximo,
        athleteModality: athlete.modality,
        includesGym: athlete.includes_gym,
      },
      supabase,
    )

    const motorSlots = selectorOutput.slots
    const warnings: string[] = [...selectorOutput.warnings]

    // Slots sin workout: se omiten de las propuestas con un warning por slot
    const slotsWithWorkout = motorSlots.filter(s => {
      if (s.workoutId === null) {
        warnings.push(`slot_omitido_sin_workout:dia${s.dayOfWeek}:${s.zoneCode}`)
        return false
      }
      return true
    })

    if (slotsWithWorkout.length === 0) {
      return { error: "El motor no encontró workouts para ningún slot del microciclo." }
    }

    const weekStart = micro.week_start

    // --- 7) Insertar las propuestas en batch ----------------------------
    const batch_id = crypto.randomUUID();

    type ProposalInsertWithSession = Omit<
      Database["public"]["Tables"]["ai_workout_proposals"]["Insert"],
      "workout_id"
    > & {
      session_id?: string | null;
      workout_id?: number | null;
    };
    type BatchRowOut = {
      proposal_id: string;
      scheduled_date: string;
      workout_id: number | null;
      session_id: string | null;
      rationale: string;
      session_summary: ReturnType<typeof buildSessionSummary> | null;
      workout_summary: WorkoutSummary | null;
    };
    const outRows: BatchRowOut[] = [];

    if (wrap_in_session) {
      // Crear una sesión por slot y guardar session_id en cada row.
      for (const slot of slotsWithWorkout) {
        const scheduledDate = addDaysISO(weekStart, slot.dayOfWeek - 1)
        const workoutId = slot.workoutId!
        const rationale = `Seleccionado por motor determinista: zona ${slot.zoneCode}, razón: ${slot.selectionReason}`
        const disc = slot.disciplineCode
        if (
          disc !== "natacion" &&
          disc !== "ciclismo" &&
          disc !== "carrera"
        ) {
          // Fallback: si la disciplina no es válida, insertar como bloque suelto.
          const payload: ProposalInsertWithSession = {
            user_id: user.id,
            conversation_id: conversation_id ?? null,
            microcycle_id,
            workout_id: workoutId,
            scheduled_date: scheduledDate,
            scheduled_time: null,
            rationale,
            batch_id,
          };
          const { data: ins, error: insErr } = await supabase
            .from("ai_workout_proposals")
            .insert(payload as never)
            .select("id")
            .single();
          if (insErr || !ins) {
            return {
              error: mensajeYRegistro("tools.propose_microcycle_plan", insErr, {
                queIntentaba: "No hemos podido insertar las propuestas",
                userId: user.id,
                contexto: { microcycle_id, batch_id, workout_id: workoutId, rama: "bloque_suelto" },
              }),
            };
          }
          outRows.push({
            proposal_id: ins.id,
            scheduled_date: scheduledDate,
            workout_id: workoutId,
            session_id: null,
            rationale,
            session_summary: null,
            workout_summary: null,
          });
          continue;
        }

        // BRICK: si el motor resolvió DOS patas (bici + carrera), la sesión se
        // construye con el constructor de brick (main disc1 → transición →
        // main disc2, cada segmento con su discipline_id). Si no hay dos patas
        // válidas, cae al camino mono-disciplina normal de abajo.
        const brickLegs =
          slot.brickLegs && slot.brickLegs.length >= 2 ? slot.brickLegs : null;

        let sessionResult: CreateSessionResult | CreateBrickSessionResult;
        let summaryDiscipline: string = disc;
        try {
          if (brickLegs) {
            const legs: BrickLeg[] = brickLegs.map((l) => ({
              disciplineCode: l.disciplineCode as BrickLeg["disciplineCode"],
              mainWorkoutId: l.workoutId,
            }));
            const brickResult = await createBrickSessionFromMains({
              userId: user.id,
              legs,
            });
            sessionResult = brickResult;
            // La cabecera/resumen del día usa la disciplina LÍDER del brick.
            summaryDiscipline = brickResult.lead_discipline;
          } else {
            sessionResult = await createSessionFromMain({
              userId: user.id,
              disciplineCode: disc,
              mainWorkoutId: workoutId,
              durationTargetMinutes: slot.plannedDurationSeconds > 0
                ? Math.round(slot.plannedDurationSeconds / 60)
                : null,
            });
          }
        } catch (err) {
          return {
            error: mensajeYRegistro("tools.propose_microcycle_plan", err, {
              queIntentaba: "No hemos podido crear una sesión del plan",
              userId: user.id,
              contexto: { microcycle_id, batch_id, workout_id: workoutId },
            }),
          };
        }

        const payload: ProposalInsertWithSession = {
          user_id: user.id,
          conversation_id: conversation_id ?? null,
          microcycle_id,
          workout_id: null,
          session_id: sessionResult.session_id,
          scheduled_date: scheduledDate,
          scheduled_time: null,
          rationale,
          batch_id,
        };
        const { data: ins, error: insErr } = await supabase
          .from("ai_workout_proposals")
          .insert(payload as never)
          .select("id")
          .single();
        if (insErr || !ins) {
          return {
            error: mensajeYRegistro("tools.propose_microcycle_plan", insErr, {
              queIntentaba: "No hemos podido insertar las propuestas",
              userId: user.id,
              contexto: { microcycle_id, batch_id, workout_id: workoutId, rama: "sesion" },
            }),
          };
        }
        outRows.push({
          proposal_id: ins.id,
          scheduled_date: scheduledDate,
          workout_id: workoutId,
          session_id: sessionResult.session_id,
          rationale,
          session_summary: buildSessionSummary(sessionResult, summaryDiscipline),
          workout_summary: null,
        });
      }
    } else {
      // Rama clásica: bloques sueltos vía insert único.
      const insertRows = slotsWithWorkout.map((slot) => {
        const scheduledDate = addDaysISO(weekStart, slot.dayOfWeek - 1)
        return {
          user_id: user.id,
          conversation_id: conversation_id ?? null,
          microcycle_id,
          workout_id: slot.workoutId!,
          scheduled_date: scheduledDate,
          scheduled_time: null,
          rationale: `Seleccionado por motor determinista: zona ${slot.zoneCode}, razón: ${slot.selectionReason}`,
          batch_id,
        }
      });

      const { data: inserted, error: insertErr } = await supabase
        .from("ai_workout_proposals")
        .insert(insertRows)
        .select("id, scheduled_date, workout_id, rationale");

      if (insertErr || !inserted) {
        return {
          error: mensajeYRegistro("tools.propose_microcycle_plan", insertErr, {
            queIntentaba: "No hemos podido insertar las propuestas",
            userId: user.id,
            contexto: { microcycle_id, batch_id, filas: insertRows.length, rama: "insert_unico" },
          }),
        };
      }
      for (const row of inserted) {
        outRows.push({
          proposal_id: row.id,
          scheduled_date: row.scheduled_date,
          workout_id: row.workout_id,
          session_id: null,
          rationale: row.rationale ?? "",
          session_summary: null,
          workout_summary: null,
        });
      }
    }

    // --- 8) Construir distribución por disciplina y horas totales -------
    // Build a quick lookup from workoutId to slot data for duration/discipline
    const slotByWorkoutId = new Map(slotsWithWorkout.map(s => [s.workoutId!, s]))
    let hoursTotalSeconds = 0;
    const byDiscipline: Record<string, number> = {};
    for (const row of outRows) {
      if (row.workout_id == null) {
        // Sesión: estimar via session_summary (suma de duraciones)
        const total = (row.session_summary?.total_duration_minutes ?? 0) * 60;
        hoursTotalSeconds += total;
        const disc = row.session_summary?.discipline ?? "otros";
        byDiscipline[disc] = (byDiscipline[disc] ?? 0) + total;
      } else {
        const slot = slotByWorkoutId.get(row.workout_id)
        const secs = slot?.plannedDurationSeconds ?? 0;
        hoursTotalSeconds += secs;
        const disc = slot?.disciplineCode ?? "otros";
        byDiscipline[disc] = (byDiscipline[disc] ?? 0) + secs;
      }
    }

    return {
      batch_id,
      microcycle_id,
      week_start: weekStart,
      proposals: outRows.map((row) => ({
        proposal_id: row.proposal_id,
        scheduled_date: row.scheduled_date,
        workout_id: row.workout_id,
        session_id: row.session_id,
        rationale: row.rationale,
        session_summary: row.session_summary,
      })),
      hours_total: Math.round((hoursTotalSeconds / 3600) * 10) / 10,
      target_hours: hours,
      distribution_by_discipline: Object.fromEntries(
        Object.entries(byDiscipline).map(([k, v]) => [
          k,
          Math.round((v / 3600) * 10) / 10,
        ]),
      ),
      // gym_sessions_hint: numero orientativo de sesiones de fuerza a proponer
      // cuando el atleta tiene includes_gym=true. La generacion real es v2.
      ...(selectorOutput.gymSessionsHint !== undefined
        ? { gym_sessions_hint: selectorOutput.gymSessionsHint }
        : {}),
      warnings,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: propose_session                                                       */
/* -------------------------------------------------------------------------- */

const proposeSession = tool({
  description:
    "Crea una PROPUESTA de SESIÓN COMPLETA (warmup + main + cooldown) para un día (estado pending). Es la forma preferida por defecto: el atleta ve una unidad coherente con calentamiento y vuelta a la calma. Si no llega main_workout_id, se elige el primer candidato vía búsqueda con discipline + objective + zone + duration_target. NUNCA crea workout_assignment real — el coach acepta desde la UI.",
  inputSchema: z.object({
    athlete_id: z.string().uuid(),
    scheduled_date: isoDate,
    discipline: disciplineEnum,
    main_workout_id: z.number().int().positive().optional(),
    objective_code: objectiveEnum.optional(),
    zone_code: zoneRegex.optional(),
    duration_target_minutes: z.number().int().min(15).max(360).optional(),
    rationale: z
      .string()
      .min(10)
      .describe("Justificación específica (>=10 chars) para esta sesión en este día"),
    microcycle_id: z.string().uuid().optional(),
    scheduled_time: hhmm.optional(),
    batch_id: z.string().uuid().optional(),
    conversation_id: z.string().uuid().optional(),
  }),
  execute: async ({
    athlete_id,
    scheduled_date,
    discipline,
    main_workout_id,
    objective_code,
    zone_code,
    duration_target_minutes,
    rationale,
    microcycle_id,
    scheduled_time,
    batch_id,
    conversation_id,
  }) => {
    const user = await requireCoach();
    const supabase = await createClient();

    // 1) Resolve microcycle si no llega
    let resolvedMicro = microcycle_id ?? null;
    if (!resolvedMicro) {
      resolvedMicro = await findMicrocycleForDate(athlete_id, scheduled_date);
      if (!resolvedMicro) {
        return {
          error:
            "No hay microciclo que contenga esa fecha. Crea una periodización antes, o pasa microcycle_id.",
        };
      }
    }

    // 2) Resolve main_workout_id si falta — vía filter_workouts
    let resolvedMain = main_workout_id ?? null;
    if (!resolvedMain) {
      const args: FilterWorkoutsArgs = {
        p_disc: [discipline],
        p_zone: zone_code ? [zone_code] : null,
        p_obj: objective_code ? [objective_code] : null,
        p_lvl: null,
        p_q: null,
        p_limit: 5,
        p_offset: 0,
      };
      const { data } = await supabase.rpc(
        "filter_workouts",
        args as unknown as Record<string, unknown>,
      );
      const rows = (data as FilterWorkoutsRow[] | null) ?? [];
      if (rows.length === 0) {
        return {
          error: "No hay workouts candidatos para el filtro propuesto.",
        };
      }
      resolvedMain = rows[0].id;
    }

    // 3) Crear la sesión completa
    let sessionResult: CreateSessionResult;
    try {
      sessionResult = await createSessionFromMain({
        userId: user.id,
        disciplineCode: discipline,
        mainWorkoutId: resolvedMain,
        durationTargetMinutes: duration_target_minutes ?? null,
      });
    } catch (err) {
      return {
        error: mensajeYRegistro("tools.propose_session", err, {
          queIntentaba: "No hemos podido crear la sesión",
          userId: user.id,
          contexto: { discipline, main_workout_id: resolvedMain },
        }),
      };
    }

    // 4) Insertar la propuesta apuntando a session_id
    type ProposalInsertWithSession = Omit<
      Database["public"]["Tables"]["ai_workout_proposals"]["Insert"],
      "workout_id"
    > & {
      session_id?: string | null;
      workout_id?: number | null;
    };
    const insertPayload: ProposalInsertWithSession = {
      user_id: user.id,
      conversation_id: conversation_id ?? null,
      microcycle_id: resolvedMicro,
      workout_id: null,
      session_id: sessionResult.session_id,
      scheduled_date,
      scheduled_time: scheduled_time ?? null,
      rationale,
      batch_id: batch_id ?? null,
    };

    const { data: inserted, error: insertErr } = await supabase
      .from("ai_workout_proposals")
      .insert(insertPayload as never)
      .select("id")
      .single();

    if (insertErr || !inserted) {
      return {
        error: mensajeYRegistro("tools.propose_session", insertErr, {
          queIntentaba: "No hemos podido crear la propuesta",
          userId: user.id,
          contexto: { discipline, main_workout_id: resolvedMain },
        }),
      };
    }

    return {
      proposal_id: inserted.id,
      session_id: sessionResult.session_id,
      scheduled_date,
      scheduled_time: scheduled_time ?? null,
      microcycle_id: resolvedMicro,
      batch_id: batch_id ?? null,
      rationale,
      session_summary: buildSessionSummary(sessionResult, discipline),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tools sobre la ESTRUCTURA de los entrenos (E5)                              */
/*                                                                            */
/* Decisión de persistencia: explain/progress/generate/modify SOLO PROPONEN.  */
/* Ninguna escribe en `workouts`. Devuelven la nueva estructura + su texto     */
/* legible (stringifyStructure) + carga antes/después. La creación de una      */
/* variación real (status structure_status='manual') es decisión del coach y   */
/* se hará vía el editor de pasos (E6) o una acción de "guardar variación"     */
/* posterior. Así evitamos generar ruido en la biblioteca por cada propuesta.  */
/* -------------------------------------------------------------------------- */

/** Resumen de carga legible para devolver junto a una propuesta de estructura. */
function workloadReadable(w: WorkloadSummary): {
  total_distance_m: number;
  total_duration_s: number;
  total_reps: number;
} {
  return {
    total_distance_m: w.total_distance_m,
    total_duration_s: w.total_duration_s,
    total_reps: w.total_reps,
  };
}

/* ----------------------------- explain_workout ---------------------------- */

const explainWorkout = tool({
  description:
    "Explica un workout de la biblioteca en lenguaje natural (cuántas series, reps, distancias/tiempos, zonas, recuperaciones y volumen total). Usa la estructura almacenada; si no la hay, la parsea al vuelo desde la descripción. Úsalo cuando el coach pregunte '¿qué es este entreno?' o '¿en qué consiste el #123?'.",
  inputSchema: z.object({
    workout_id: z.number().int().positive(),
  }),
  execute: async ({ workout_id }) => {
    const w = await fetchWorkoutWithStructure(workout_id);
    if (!w) return { error: "Workout no encontrado." };

    if (!w.structure) {
      return {
        workout_id,
        description: w.description,
        discipline: w.discipline_raw,
        structure_status: w.structure_status,
        explainable: false,
        message:
          "Este workout no tiene estructura parseable todavía; solo disponemos de la descripción en texto.",
      };
    }

    const explanation = explainStructure(
      w.structure,
      w.discipline ?? undefined,
    );

    return {
      workout_id,
      description: w.description,
      discipline: w.discipline_raw,
      structure_status: w.structure_status,
      structure_source: w.structure_source,
      explainable: true,
      explanation_text: explanation.text,
      steps: explanation.lines,
      workload: workloadReadable(explanation.workload),
      workload_summary: explanation.workload_summary,
    };
  },
});

/* ---------------------------- progress_workout ---------------------------- */

const progressOperationEnum = z.enum([
  "add_reps",
  "raise_zone",
  "scale_distance",
  "scale_duration",
  "reduce_rest",
]);

const progressWorkout = tool({
  description:
    "Aplica una progresión (sobrecarga progresiva) a la estructura de un workout y devuelve la PROPUESTA: nueva estructura, su texto legible y la carga antes/después. NO persiste nada — el coach decide si la guarda. Operaciones: add_reps (+/- repeticiones en los repeats de primer nivel), raise_zone (+/- niveles de zona, clamp Z1-Z8), scale_distance (factor multiplicativo sobre distancias), scale_duration (factor sobre duraciones), reduce_rest (factor < 1 sobre las recuperaciones por tiempo). `amount` es el delta entero para add_reps/raise_zone, y el factor (p.ej. 1.1 = +10%, 0.9 = -10%) para scale_* y reduce_rest.",
  inputSchema: z.object({
    workout_id: z.number().int().positive(),
    operation: progressOperationEnum,
    amount: z
      .number()
      .describe(
        "Delta entero para add_reps/raise_zone (p.ej. 1, 2, -1); factor para scale_distance/scale_duration/reduce_rest (p.ej. 1.1, 0.9).",
      ),
  }),
  execute: async ({ workout_id, operation, amount }) => {
    const w = await fetchWorkoutWithStructure(workout_id);
    if (!w) return { error: "Workout no encontrado." };
    if (!w.structure) {
      return {
        error:
          "Este workout no tiene estructura parseable; no se puede progresar automáticamente. Estructúralo primero en el editor.",
      };
    }

    const before = w.structure;
    let after: WorkoutStructure;
    try {
      switch (operation) {
        case "add_reps":
          after = addReps(before, Math.round(amount), "outermost");
          break;
        case "raise_zone":
          after = shiftZone(before, Math.round(amount));
          break;
        case "scale_distance":
          after = scaleDistance(
            before,
            amount,
            roundToForDiscipline(w.discipline),
          );
          break;
        case "scale_duration":
          after = scaleDuration(before, amount);
          break;
        case "reduce_rest":
          after = reduceRest(before, { factor: amount });
          break;
        default:
          return { error: `Operación desconocida: ${operation as string}` };
      }
    } catch (err) {
      return {
        error: mensajeYRegistro("tools.progress_workout", err, {
          queIntentaba: "No hemos podido aplicar la progresión",
          contexto: { workout_id, operation, amount },
        }),
      };
    }

    const disc = w.discipline;
    // La ley dura: una progresión que la rompe (tope continuo, repeticiones,
    // descanso bajo su suelo) NO se propone.
    const zonaAntes = zonaDeTrabajo(before, w.zone);
    if (disc && zonaAntes) {
      const zonaDespues = operation === "raise_zone" ? desplazarZona(zonaAntes, amount) : zonaAntes;
      const rechazo = rechazoDeProgresion(before, after, disc, zonaAntes, zonaDespues);
      if (rechazo.length > 0) {
        return {
          error: `Esa progresión rompe su doctrina y no se propone: ${rechazo.join("; ")}.`,
          workout_id,
          operation,
          amount,
          doctrine_violations: rechazo,
        };
      }
    }
    const afterText = disc ? stringifyStructure(after, disc) : null;

    return {
      workout_id,
      operation,
      amount,
      discipline: w.discipline_raw,
      persisted: false,
      proposed_structure: after,
      proposed_text: afterText,
      proposed_description: afterText ?? w.description,
      workload_before: workloadReadable(summarizeWorkload(before)),
      workload_after: workloadReadable(summarizeWorkload(after)),
    };
  },
});

/* --------------------- generate_variation / modify ------------------------ */

/**
 * Lo que el chat tiene que enseñar de la ley dura de una propuesta: los
 * descansos acotados y, si quedan, las violaciones (con un aviso que no se
 * puede leer como «vale»).
 */
function leyDuraParaElChat(res: { control: ControlDeLeyDura | null; intentos: number }) {
  if (!res.control) {
    return {
      doctrine_checked: false,
      doctrine_message: "No se ha podido comprobar la ley dura (el entreno no tiene disciplina o zona).",
    };
  }
  const { violaciones, correcciones } = res.control;
  return {
    doctrine_checked: true,
    doctrine_ok: violaciones.length === 0,
    doctrine_violations: violaciones,
    rest_corrections: correcciones,
    ai_attempts: res.intentos,
    ...(violaciones.length > 0
      ? {
          doctrine_message: `Esta propuesta NO cumple la ley dura: ${violaciones.join("; ")}. Díselo al entrenador; no la presentes como válida.`,
        }
      : {}),
  };
}

/**
 * Llama a GPT-5 con `generateObject` y el schema estricto de estructura para
 * obtener una variación/modificación coherente. Comparte la mecánica entre
 * generate_variation (cambio temático) y modify_workout (instrucción libre).
 */
async function structureFromModel(opts: {
  base: WorkoutStructure;
  discipline: DisciplineCode | null;
  zone: string | null;
  description: string;
  instruction: string;
  kind: "variation" | "modify";
  conversation_id?: string;
  /** El reintento de la ley dura: lo anterior y por qué no vale. */
  reintento?: ReintentoDeLeyDura | null;
}): Promise<
  | { ok: true; structure: WorkoutStructure }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const startedAt = Date.now();

  let object: WorkoutStructure;
  let usage:
    | {
        inputTokens?: number;
        outputTokens?: number;
        cachedInputTokens?: number;
        inputTokenDetails?: { cacheReadTokens?: number };
      }
    | undefined;
  try {
    // generateObjectGuarded (no generateObject crudo): esta llamada usa
    // modelFor("chat") = gpt-5 con razonamiento por defecto sobre un schema
    // grande de structured output — el MISMO perfil que hizo que
    // generate_swim_session se colgara ">7 min" antes de que
    // generateSwimObject tuviera timeout (swim-generator.ts). Mismo
    // presupuesto (75 s) y esfuerzo de razonamiento acotado ("low") que ESE
    // fix probado, para no inventar un número nuevo (audit
    // motores-duplicados, 2026-08-11).
    const result = await generateObjectGuarded(
      {
        model: modelFor("chat"),
        schema: workoutStructureSchema,
        schemaName: "WorkoutStructure",
        schemaDescription:
          "Estructura de un entreno: árbol de pasos (repeat/interval/rest/ramp). interval/rest requieren distance_m XOR duration_s. repeat requiere reps>=1 y children no vacío.",
        system: [
          "Eres un experto en planificación de entrenamiento de triatlón.",
          "Recibes la ESTRUCTURA base de un entreno (árbol de pasos) y una",
          "instrucción de cambio. Devuelves la NUEVA estructura completa,",
          "coherente y entrenable, respetando el schema:",
          "- version siempre = 1.",
          "- interval/rest: exactamente uno de distance_m o duration_s.",
          "- repeat: reps>=1 y children no vacío.",
          "- Mantén las unidades coherentes con la disciplina:",
          "  natacion/carrera en metros, ciclismo en segundos (duration_s).",
          "- Conserva la intención del entreno; cambia SOLO lo que pide la instrucción.",
          "- No inventes campos fuera del schema.",
        ].join(" "),
        prompt: JSON.stringify(
          {
            discipline: opts.discipline,
            zone: opts.zone,
            original_description: opts.description,
            base_structure: opts.base,
            instruction: opts.instruction,
          },
          null,
          2,
        ) +
          (opts.reintento
            ? `\n\nTu propuesta anterior era ${JSON.stringify(opts.reintento.anterior)} y NO vale por esto:\n` +
              opts.reintento.violaciones.map((v) => `- ${v}`).join("\n") +
              "\nCorrígela."
            : ""),
      },
      { timeoutMs: 75_000, reasoningEffort: "low" },
    );
    object = result.object;
    usage = result.usage;
  } catch (err) {
    console.error(`[${opts.kind}] generateObject error:`, err);
    return { ok: false, error: "No hemos podido generar la estructura con la IA." };
  }

  await recordAiUsage({
    task: opts.kind === "variation" ? "workout_variation" : "workout_modify",
    tool: opts.kind === "variation" ? "generate_variation" : "modify_workout",
    usage,
    // Esta llamada usa `modelFor("chat")` (gpt-5), NO el modelo de la task
    // (gpt-5-mini): se fuerza para que el coste registrado sea el REAL.
    model: "openai/gpt-5",
    conversationId: opts.conversation_id ?? null,
    durationMs: Date.now() - startedAt,
    metadata: { kind: opts.kind },
    supabase,
  });

  if (!isValidStructure(object)) {
    return {
      ok: false,
      error: "La IA devolvió una estructura inválida (no cumple el schema).",
    };
  }
  return { ok: true, structure: object };
}

const generateVariation = tool({
  description:
    "Genera una VARIACIÓN coherente de un workout estructurado usando IA, guiada por un cambio temático ('hazlo más corto', 'mete más Z2', 'cámbialo a series más largas'). Parte de la estructura base y devuelve la nueva estructura + su texto + carga antes/después. NO persiste — es una propuesta para que el coach revise y, si quiere, guarde.",
  inputSchema: z.object({
    workout_id: z.number().int().positive(),
    change: z
      .string()
      .min(3)
      .describe("Cambio deseado en lenguaje natural (p.ej. 'hazlo más corto')."),
    conversation_id: z.string().uuid().optional(),
  }),
  execute: async ({ workout_id, change, conversation_id }) => {
    const w = await fetchWorkoutWithStructure(workout_id);
    if (!w) return { error: "Workout no encontrado." };
    if (!w.structure) {
      return {
        error:
          "Este workout no tiene estructura parseable; estructúralo primero para generar variaciones.",
      };
    }

    const base = w.structure;
    const res = await proponerConLeyDura(
      (reintento) =>
        structureFromModel({
          base,
          discipline: w.discipline,
          zone: w.zone,
          description: w.description,
          instruction: change,
          kind: "variation",
          conversation_id,
          reintento,
        }),
      w.discipline,
      w.zone,
    );
    if (!res.ok) return { error: res.error };

    const disc = w.discipline;
    const text = disc ? stringifyStructure(res.structure, disc) : null;
    return {
      workout_id,
      change,
      discipline: w.discipline_raw,
      persisted: false,
      proposed_structure: res.structure,
      proposed_text: text,
      proposed_description: text ?? w.description,
      workload_before: workloadReadable(summarizeWorkload(w.structure)),
      workload_after: workloadReadable(summarizeWorkload(res.structure)),
      ...leyDuraParaElChat(res),
    };
  },
});

const modifyWorkout = tool({
  description:
    "Modifica libremente la estructura de un workout siguiendo una instrucción del coach ('quita la última serie', 'sube la recuperación a 30 segundos', 'añade un bloque de técnica al inicio'). Usa IA validada contra el schema. Devuelve la nueva estructura + texto + carga antes/después. NO persiste — es una propuesta.",
  inputSchema: z.object({
    workout_id: z.number().int().positive(),
    instruction: z
      .string()
      .min(3)
      .describe("Instrucción de modificación en lenguaje natural."),
    conversation_id: z.string().uuid().optional(),
  }),
  execute: async ({ workout_id, instruction, conversation_id }) => {
    const w = await fetchWorkoutWithStructure(workout_id);
    if (!w) return { error: "Workout no encontrado." };
    if (!w.structure) {
      return {
        error:
          "Este workout no tiene estructura parseable; estructúralo primero para poder modificarlo.",
      };
    }

    const base = w.structure;
    const res = await proponerConLeyDura(
      (reintento) =>
        structureFromModel({
          base,
          discipline: w.discipline,
          zone: w.zone,
          description: w.description,
          instruction,
          kind: "modify",
          conversation_id,
          reintento,
        }),
      w.discipline,
      w.zone,
    );
    if (!res.ok) return { error: res.error };

    const disc = w.discipline;
    const text = disc ? stringifyStructure(res.structure, disc) : null;
    return {
      workout_id,
      instruction,
      discipline: w.discipline_raw,
      persisted: false,
      proposed_structure: res.structure,
      proposed_text: text,
      proposed_description: text ?? w.description,
      workload_before: workloadReadable(summarizeWorkload(w.structure)),
      workload_after: workloadReadable(summarizeWorkload(res.structure)),
      ...leyDuraParaElChat(res),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: get_active_methodology                                                */
/* -------------------------------------------------------------------------- */

const getActiveMethodology = tool({
  description:
    "Obtiene la metodología de entrenamiento activa para un atleta basándose en su periodización vigente. Devuelve las instrucciones y el patrón semanal recomendado por fase. SIEMPRE invoca esta tool antes de proponer cualquier asignación, sesión o microciclo para asegurar que la propuesta respeta la metodología del coach.",
  inputSchema: z.object({
    athlete_id: z.string().uuid().describe("UUID del atleta"),
  }),
  execute: async ({ athlete_id }) => {
    const supabase = await createClient();
    const today = new Date().toISOString().slice(0, 10);

    // Buscar la periodización activa del atleta (la que cubre hoy)
    const { data: periodization } = await supabase
      .from("periodizations")
      .select("id, methodology_id, name, start_date, end_date")
      .eq("athlete_id", athlete_id)
      .lte("start_date", today)
      .gte("end_date", today)
      .order("start_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!periodization?.methodology_id) {
      return {
        active: false,
        message:
          "El atleta no tiene una periodización activa con metodología asignada. Las propuestas usarán la distribución de intensidad estándar por fase.",
      };
    }

    const ctx = await fetchMethodologyAiContextByPeriodizationId(
      periodization.id,
    );
    if (!ctx) {
      return {
        active: false,
        message: "No se encontró la metodología asociada a la periodización.",
      };
    }

    return {
      active: true,
      methodology_name: ctx.methodology_name,
      methodology_code: ctx.methodology_code,
      // Resumen imperativo de las instrucciones generales (primeros 800 chars)
      summary: ctx.ai_system_instructions.slice(0, 800),
      phases: ctx.phases,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: shape_foto_distribution                                               */
/* -------------------------------------------------------------------------- */

/**
 * Mapea el codigo real de fase (training_phases.code, en espanol) a la
 * meta-fase del modelo de zonas de la foto (base|build|peak|race).
 *
 * El motor general (phase-map.ts) usa 6 meta-fases (incluye taper/recovery),
 * pero la foto y los helpers deterministas solo razonan sobre 4 fases. Aqui
 * colapsamos:
 *   base, transicion        -> base   (fase aerobica / fuera de temporada)
 *   especifico              -> build
 *   pico                    -> peak
 *   descarga (taper)        -> race   (el taper vive junto a la competicion)
 *
 * Reusamos motorPhaseFromTrainingPhaseCode para no duplicar el diccionario y
 * solo reasignamos taper/recovery a las 4 meta-fases de la foto.
 */
function fotoPhaseFromTrainingPhaseCode(
  phaseCode: string | null | undefined,
): MetaPhase {
  const motor = motorPhaseFromTrainingPhaseCode(phaseCode);
  switch (motor) {
    case "build":
      return "build";
    case "peak":
      return "peak";
    case "race":
      return "race";
    case "taper":
      return "race";
    case "recovery":
      return "base";
    case "base":
    default:
      return "base";
  }
}

const fotoOperationEnum = z.enum([
  "invert",
  "polarize",
  "pyramidalize",
  "emphasize_threshold",
  "more_base_volume",
  "reduce_peak_intensity",
  "custom",
]);

const PHASE_LABEL_ES: Record<MetaPhase, string> = {
  base: "base",
  build: "construccion",
  peak: "pico",
  race: "competicion",
};

/**
 * Resumen legible antes->despues de una distribucion por zona, ordenado por
 * codigo de zona (Z1..Z9). Ej: "Z1 18->24, Z2 52->58, Z4 20->12".
 */
function summarizeZoneDelta(before: ZoneTargets, after: ZoneTargets): string {
  const zones = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const parts: string[] = [];
  for (const z of zones) {
    const b = Math.round(before[z] ?? 0);
    const a = Math.round(after[z] ?? 0);
    if (b === 0 && a === 0) continue;
    parts.push(b === a ? `${z} ${a}` : `${z} ${b}->${a}`);
  }
  return parts.join(", ");
}

const shapeFotoDistribution = tool({
  description:
    "Da forma a la DISTRIBUCION DE ZONAS de la foto (periodizacion) a partir de la intencion del coach en lenguaje natural. NO persiste: PROPONE una nueva distribucion por microciclo que el coach acepta/descarta desde la UI. Opera SIEMPRE en el modelo de 8 zonas del app (Z1-Z2 facil, Z3-Z4 tempo/umbral, Z5+ VO2max y arriba), NUNCA en el modelo de 3 zonas de la investigacion. La matematica es determinista (helpers); tu solo interpretas la intencion y rellenas los parametros. periodizationId viene del CONTEXTO DE PLANIFICACION del prompt.",
  inputSchema: z.object({
    periodizationId: z
      .string()
      .uuid()
      .describe(
        "UUID de la periodizacion activa. Toma este valor del CONTEXTO DE PLANIFICACION del prompt; no lo inventes.",
      ),
    level: z
      .enum(["macro", "meso"])
      .describe(
        "macro = toda la progresion (todas las fases). meso = una sola fase/bloque.",
      ),
    phase: z
      .enum(["base", "build", "peak", "race"])
      .optional()
      .describe("Meta-fase a la que aplicar cuando level='meso'. Requerido si meso."),
    operation: fotoOperationEnum.describe(
      "invert (macro): periodizacion inversa, invierte el arco de intensidad. polarize: mucho Z1-Z2 + algo de Z5+, poco Z3-Z4. pyramidalize: Z1>Z2>Z3>Z4. emphasize_threshold: sube Z3-Z4 (umbral/sweet spot). more_base_volume: sube Z1-Z2. reduce_peak_intensity: baja Z5+. custom: usa emphasizeZones/deemphasizeZones.",
    ),
    emphasizeZones: z
      .array(zoneRegex)
      .optional()
      .describe("Zonas a enfatizar (solo operation='custom'). Codigos Z1..Z8."),
    deemphasizeZones: z
      .array(zoneRegex)
      .optional()
      .describe("Zonas a quitar enfasis (solo operation='custom'). Codigos Z1..Z8."),
    strength: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe("Intensidad del ajuste 0..1 (default 0.3). Mas alto = cambio mas agresivo."),
    rationale: z
      .string()
      .describe("Por que aplicas este cambio, para mostrar al coach en la propuesta."),
  }),
  execute: async ({
    periodizationId,
    level,
    phase,
    operation,
    emphasizeZones,
    deemphasizeZones,
    strength,
    rationale,
  }) => {
    if (level === "meso" && !phase) {
      return {
        error:
          "Para nivel 'meso' necesito la fase (base|build|peak|race). Pregunta al coach o indica el bloque.",
      };
    }
    if (operation === "custom" && !emphasizeZones?.length && !deemphasizeZones?.length) {
      return {
        error:
          "operation='custom' requiere al menos emphasizeZones o deemphasizeZones.",
      };
    }

    await requireCoach();
    const supabase = await createClient();

    // --- 1) Leer microciclos de la periodizacion + su fase real ----------
    const { data: periodData, error: pErr } = await supabase
      .from("periodizations")
      .select(
        `id,
         mesocycles (
           id, order_index, start_date,
           training_phases ( code ),
           microcycles ( id, week_start )
         )`,
      )
      .eq("id", periodizationId)
      .maybeSingle();

    if (pErr || !periodData) {
      return { error: "Periodizacion no encontrada." };
    }

    type MesoRow = {
      id: string;
      order_index: number | null;
      start_date: string | null;
      training_phases: { code: string | null } | null;
      microcycles: Array<{ id: string; week_start: string | null }>;
    };
    const mesos = ((periodData as unknown as { mesocycles: MesoRow[] }).mesocycles ?? [])
      .slice()
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

    // microcycleId -> meta-fase de la foto.
    const phaseByMicro = new Map<string, MetaPhase>();
    const microIds: string[] = [];
    for (const m of mesos) {
      const metaPhase = fotoPhaseFromTrainingPhaseCode(m.training_phases?.code ?? null);
      for (const mc of m.microcycles ?? []) {
        phaseByMicro.set(mc.id, metaPhase);
        microIds.push(mc.id);
      }
    }

    if (microIds.length === 0) {
      return { error: "La periodizacion no tiene microciclos todavia." };
    }

    // --- 2) Leer los targets de zona actuales por microciclo -------------
    const targetsByMicro = await fetchMicrocycleZoneTargets(microIds);
    if (targetsByMicro.size === 0) {
      return {
        error:
          "Los microciclos no tienen targets de zona sembrados. Rellena la foto (Rellenar foto) antes de reformar la distribucion.",
      };
    }

    function rowsToZoneTargets(rows: MicrocycleZoneTargetRow[]): ZoneTargets {
      const t: ZoneTargets = {};
      for (const r of rows) t[r.zone_code] = r.target_pct;
      return t;
    }

    // --- 3) Aplicar la operacion (determinista, via helpers) -------------
    // Para 'invert' (macro) operamos sobre el perfil POR FASE; para el resto,
    // reponderamos cada microciclo afectado individualmente.
    const proposed: Array<{ microcycleId: string; targets: ZoneTargets }> = [];
    // before/after por fase para el resumen legible (perfil representativo: el
    // primer microciclo de cada fase tocada).
    const beforeByPhase: Partial<Record<MetaPhase, ZoneTargets>> = {};
    const afterByPhase: Partial<Record<MetaPhase, ZoneTargets>> = {};
    const caveats: string[] = [];

    // Microciclos en alcance segun el nivel.
    const inScope = microIds.filter((id) => {
      if (level === "macro") return true;
      return phaseByMicro.get(id) === phase;
    });
    if (inScope.length === 0) {
      return {
        error:
          level === "meso"
            ? `No hay microciclos en la fase '${phase}'.`
            : "No hay microciclos en alcance.",
      };
    }

    const applyRebalance = (current: ZoneTargets): ZoneTargets => {
      switch (operation) {
        case "polarize":
          return rebalanceZoneTargets(current, {
            emphasize: ["Z1", "Z2", "Z5", "Z6", "Z7", "Z8"],
            deemphasize: ["Z3", "Z4"],
            strength,
          });
        case "pyramidalize":
          // Escalonar Z1>Z2>Z3>Z4: enfatiza las bajas pero mantiene Z3-Z4
          // presentes (no las quitamos, solo subimos la base).
          return rebalanceZoneTargets(current, {
            emphasize: ["Z1", "Z2"],
            deemphasize: ["Z5", "Z6", "Z7", "Z8"],
            strength,
          });
        case "emphasize_threshold":
          return rebalanceZoneTargets(current, {
            emphasize: ["Z3", "Z4"],
            strength,
          });
        case "more_base_volume":
          return rebalanceZoneTargets(current, {
            emphasize: ["Z1", "Z2"],
            strength,
          });
        case "reduce_peak_intensity":
          return rebalanceZoneTargets(current, {
            deemphasize: ["Z5", "Z6", "Z7", "Z8"],
            strength,
          });
        case "custom":
          return rebalanceZoneTargets(current, {
            emphasize: emphasizeZones ?? [],
            deemphasize: deemphasizeZones ?? [],
            strength,
          });
        default:
          return renormalizeTo100(current);
      }
    };

    if (operation === "invert") {
      if (level !== "macro") {
        return {
          error:
            "operation='invert' (periodizacion inversa) es de nivel macro: invierte el arco entre fases.",
        };
      }
      // Construir un perfil representativo por fase (primer microciclo con
      // targets de cada fase) y invertir el arco de intensidad entre fases.
      const PHASE_ORDER: MetaPhase[] = ["base", "build", "peak", "race"];
      const repMicroByPhase = new Map<MetaPhase, string>();
      const byPhase: PhaseTargets = {};
      for (const id of microIds) {
        const ph = phaseByMicro.get(id);
        if (!ph) continue;
        const rows = targetsByMicro.get(id);
        if (!rows?.length) continue;
        if (!byPhase[ph]) {
          byPhase[ph] = rowsToZoneTargets(rows);
          repMicroByPhase.set(ph, id);
        }
      }
      const presentPhases = PHASE_ORDER.filter((p) => byPhase[p] != null);
      if (presentPhases.length <= 1) {
        return {
          error:
            "La periodizacion inversa necesita al menos 2 fases con targets distintos para invertir el arco.",
        };
      }
      const inverted = invertIntensityArc(byPhase);
      // Cada fase recibe el perfil reasignado; lo aplicamos a TODOS sus micros.
      for (const ph of presentPhases) {
        beforeByPhase[ph] = byPhase[ph]!;
        afterByPhase[ph] = inverted[ph]!;
      }
      for (const id of microIds) {
        const ph = phaseByMicro.get(id);
        if (!ph || !inverted[ph]) continue;
        proposed.push({ microcycleId: id, targets: renormalizeTo100(inverted[ph]!) });
      }
      caveats.push(
        "Periodizacion inversa = igual de efectiva que la tradicional (revision sistematica Gonzalez-Rave 2022), no superior; es una opcion con su propio perfil de adaptacion.",
      );
    } else {
      // Reponderacion por microciclo.
      for (const id of inScope) {
        const rows = targetsByMicro.get(id);
        if (!rows?.length) continue;
        const before = rowsToZoneTargets(rows);
        const after = applyRebalance(before);
        proposed.push({ microcycleId: id, targets: after });

        const ph = phaseByMicro.get(id);
        if (ph && !beforeByPhase[ph]) {
          beforeByPhase[ph] = before;
          afterByPhase[ph] = after;
        }
      }
    }

    if (proposed.length === 0) {
      return {
        error:
          "Ningun microciclo en alcance tenia targets de zona; no hay nada que reformar.",
      };
    }

    // --- 4) Resumen legible antes->despues por fase ----------------------
    const PHASE_ORDER: MetaPhase[] = ["base", "build", "peak", "race"];
    const summaryLines: string[] = [];
    for (const ph of PHASE_ORDER) {
      const b = beforeByPhase[ph];
      const a = afterByPhase[ph];
      if (!b || !a) continue;
      summaryLines.push(`${PHASE_LABEL_ES[ph]}: ${summarizeZoneDelta(b, a)}`);
    }

    // Cautelas doctrinales segun la operacion.
    if (operation === "emphasize_threshold") {
      caveats.push(
        "Sweet spot/umbral (Z3-Z4) es heuristica de entrenador con evidencia baja; vigila no dejar la fase demasiado anclada en Z3-Z4 sin intencion.",
      );
    }
    caveats.push(
      "Los % parten de la metodologia del atleta y se renormalizan a 100; revisa que respeten sus restricciones (tope de HIT/semana, etc.) antes de aceptar.",
    );

    return {
      periodization_id: periodizationId,
      level,
      phase: level === "meso" ? phase : null,
      operation,
      proposed: proposed.map((p) => ({
        microcycleId: p.microcycleId,
        targets: p.targets,
      })),
      microcycles_affected: proposed.length,
      summary: summaryLines.length
        ? summaryLines.join(" | ")
        : "Sin cambios apreciables por fase.",
      rationale,
      caveats,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: adjust_plan_volume                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Etiquetas legibles por codigo de disciplina.
 */
const DISC_LABEL_ES: Record<string, string> = {
  natacion: "natacion",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

function discLabel(code: string): string {
  return DISC_LABEL_ES[code] ?? code;
}

/**
 * Formatea segundos como "Xh Ym" legible.
 */
function fmtSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

const adjustPlanVolume = tool({
  description:
    "PROPONE un ajuste de VOLUMEN en la foto: cambia sesiones planificadas (planned_sessions_count) y/o duracion (planned_duration_s) por disciplina en uno o varios microciclos. NO persiste — el coach acepta desde la UI. Incluye en la propuesta el impacto: delta horas, delta sesiones, delta ECO (estimado), y aviso si la semana sale del rango de horas del atleta. periodizationId viene del CONTEXTO DE PLANIFICACION del prompt.",
  inputSchema: z.object({
    periodizationId: z
      .string()
      .uuid()
      .describe(
        "UUID de la periodizacion activa. Toma este valor del CONTEXTO DE PLANIFICACION; no lo inventes.",
      ),
    microcycleIds: z
      .array(z.string().uuid())
      .min(1)
      .describe(
        "UUIDs de los microciclos a editar. Puedes pasar 1 (semana puntual) o varios (rango/fase entera).",
      ),
    changes: z
      .array(
        z.object({
          disciplineCode: z
            .enum(["natacion", "ciclismo", "carrera"])
            .describe("Codigo de disciplina a ajustar."),
          planned_sessions_count: z
            .number()
            .int()
            .nonnegative()
            .nullable()
            .optional()
            .describe(
              "Nuevo numero de sesiones planificadas. Null = no cambiar. 0 = quitar.",
            ),
          planned_duration_s: z
            .number()
            .int()
            .nonnegative()
            .nullable()
            .optional()
            .describe(
              "Nueva duracion total planificada en segundos. Null = no cambiar.",
            ),
        }),
      )
      .min(1)
      .describe("Lista de ajustes por disciplina. Al menos uno."),
    rationale: z
      .string()
      .describe("Por que propones este ajuste de volumen, para mostrarlo al coach."),
  }),
  execute: async ({
    periodizationId,
    microcycleIds,
    changes,
    rationale,
  }) => {
    await requireCoach();
    const supabase = await createClient();

    // --- 1) Validar que los microciclos pertenecen a la periodizacion ----
    const { data: microData, error: microErr } = await supabase
      .from("microcycles")
      .select(
        `id, week_start, microcycle_type,
         mesocycles!inner (
           id, weekly_hours_target,
           periodizations!inner ( id, athlete_id )
         )`,
      )
      .in("id", microcycleIds);

    if (microErr || !microData || microData.length === 0) {
      return { error: "No se encontraron los microciclos indicados." };
    }

    type MicroRow = {
      id: string;
      week_start: string;
      microcycle_type: string | null;
      mesocycles: {
        id: string;
        weekly_hours_target: number | null;
        periodizations: { id: string; athlete_id: string };
      };
    };
    const rows = microData as unknown as MicroRow[];

    // Verificar que todos pertenecen a la periodizacion correcta
    for (const r of rows) {
      if (r.mesocycles.periodizations.id !== periodizationId) {
        return {
          error: `El microciclo ${r.id} no pertenece a la periodizacion ${periodizationId}.`,
        };
      }
    }

    const athleteId = rows[0].mesocycles.periodizations.athlete_id;

    // --- 2) Leer perfil del atleta (horas min/max para el aviso de rango) --
    const { data: athleteData } = await supabase
      .from("athletes")
      .select("weekly_hours_target, min_weekly_hours, max_weekly_hours")
      .eq("id", athleteId)
      .maybeSingle();

    // Las de QUIEN MANDA (excepción → grupo → ficha, los tres juntos).
    const horasQueMandan = horasDelAtleta(athleteData, await fetchPertenencia(supabase, athleteId));
    const weeklyTarget = horasQueMandan.horas;
    const weeklyMin = horasQueMandan.minimo;
    const weeklyMax = horasQueMandan.maximo;

    // --- 3) Leer volumen actual de los microciclos -----------------------
    const { data: currentVolumeData } = await supabase
      .from("microcycle_plan_volume")
      .select(
        "microcycle_id, discipline_id, planned_duration_s, planned_sessions_count",
      )
      .in("microcycle_id", microcycleIds);

    // Necesitamos discipline_id -> code
    const { data: disciplinesData } = await supabase
      .from("disciplines")
      .select("id, code");
    const discCodeById = new Map<number, string>(
      (disciplinesData ?? []).map((d) => [d.id, d.code]),
    );
    const discIdByCode = new Map<string, number>(
      (disciplinesData ?? []).map((d) => [d.code, d.id]),
    );

    type PlanVolumeRow = {
      microcycle_id: string;
      discipline_id: number;
      planned_duration_s: number | null;
      planned_sessions_count: number | null;
    };
    const currentVolumeMap = new Map<string, Map<string, PlanVolumeRow>>();
    for (const r of (currentVolumeData ?? []) as PlanVolumeRow[]) {
      const discCode = discCodeById.get(r.discipline_id) ?? String(r.discipline_id);
      let inner = currentVolumeMap.get(r.microcycle_id);
      if (!inner) {
        inner = new Map();
        currentVolumeMap.set(r.microcycle_id, inner);
      }
      inner.set(discCode, r);
    }

    // --- 4) Leer zone targets actuales para estimar ECO antes/despues ----
    const { data: zoneTargetsData } = await supabase
      .from("microcycle_zone_targets")
      .select("microcycle_id, zone_code, target_pct")
      .in("microcycle_id", microcycleIds);

    type ZoneTargetRow2 = {
      microcycle_id: string;
      zone_code: string;
      target_pct: number;
    };
    const zoneTargetsByMicro = new Map<string, Record<string, number>>();
    for (const r of (zoneTargetsData ?? []) as ZoneTargetRow2[]) {
      const rec = zoneTargetsByMicro.get(r.microcycle_id) ?? {};
      rec[r.zone_code] = Number(r.target_pct);
      zoneTargetsByMicro.set(r.microcycle_id, rec);
    }

    // --- 5) Construir la propuesta y calcular el impacto -----------------
    type ProposedMicro = {
      microcycleId: string;
      week_start: string;
      changes: Array<{
        disciplineCode: string;
        before_sessions: number | null;
        after_sessions: number | null;
        before_duration_s: number | null;
        after_duration_s: number | null;
        eco_before: number | null;
        eco_after: number | null;
        delta_eco: number | null;
      }>;
      total_before_s: number;
      total_after_s: number;
      out_of_range: boolean;
      range_note: string | null;
    };

    const proposed: ProposedMicro[] = [];
    let deltaEcoTotal = 0;
    let deltaHoursTotal = 0;
    let deltaSessionsTotal = 0;
    const outOfRangeMicros: string[] = [];

    for (const row of rows) {
      const microId = row.id;
      const volumeMap = currentVolumeMap.get(microId) ?? new Map();
      const zonePct = zoneTargetsByMicro.get(microId) ?? {};

      // Horas actuales por disciplina (para ECO y rango)
      const currentHoursByDisc: Record<string, number> = {};
      for (const [code, v] of volumeMap.entries()) {
        if (v.planned_duration_s != null && v.planned_duration_s > 0) {
          currentHoursByDisc[code] = v.planned_duration_s;
        }
      }

      const afterHoursByDisc: Record<string, number> = { ...currentHoursByDisc };
      const microChanges: ProposedMicro["changes"] = [];

      for (const change of changes) {
        const disc = change.disciplineCode;
        const current = volumeMap.get(disc);
        const beforeSessions = current?.planned_sessions_count ?? null;
        const beforeDuration = current?.planned_duration_s ?? null;

        const afterSessions =
          change.planned_sessions_count !== undefined
            ? change.planned_sessions_count
            : beforeSessions;
        const afterDuration =
          change.planned_duration_s !== undefined
            ? change.planned_duration_s
            : beforeDuration;

        // ECO antes y despues (si hay zone targets)
        let ecoBefore: number | null = null;
        let ecoAfter: number | null = null;
        let deltaEco: number | null = null;

        if (Object.keys(zonePct).length > 0) {
          if (beforeDuration != null && beforeDuration > 0) {
            ecoBefore = plannedEcoFromZonePct(
              { [disc]: beforeDuration },
              zonePct,
            ).totalEco;
          }
          if (afterDuration != null && afterDuration > 0) {
            ecoAfter = plannedEcoFromZonePct(
              { [disc]: afterDuration },
              zonePct,
            ).totalEco;
          }
          if (ecoBefore !== null && ecoAfter !== null) {
            deltaEco = ecoAfter - ecoBefore;
            deltaEcoTotal += deltaEco;
          }
        }

        // Sesiones
        const dSessions =
          afterSessions != null && beforeSessions != null
            ? afterSessions - beforeSessions
            : null;
        if (dSessions !== null) deltaSessionsTotal += dSessions;

        // Duracion
        if (afterDuration != null) {
          afterHoursByDisc[disc] = afterDuration;
        } else {
          delete afterHoursByDisc[disc];
        }

        microChanges.push({
          disciplineCode: disc,
          before_sessions: beforeSessions,
          after_sessions: afterSessions,
          before_duration_s: beforeDuration,
          after_duration_s: afterDuration,
          eco_before: ecoBefore,
          eco_after: ecoAfter,
          delta_eco: deltaEco,
        });
      }

      const totalBeforeS = Object.values(currentHoursByDisc).reduce(
        (a, b) => a + b,
        0,
      );
      const totalAfterS = Object.values(afterHoursByDisc).reduce(
        (a, b) => a + b,
        0,
      );
      deltaHoursTotal += totalAfterS - totalBeforeS;

      // Comprobar si sale del rango
      const afterHoursH = totalAfterS / 3600;
      const minH = weeklyMin ?? 0;
      const maxH = weeklyMax ?? (weeklyTarget ? weeklyTarget * 1.3 : Infinity);
      const outOfRange =
        (weeklyMin != null && afterHoursH < minH) ||
        (weeklyMax != null && afterHoursH > maxH);

      let rangeNote: string | null = null;
      if (outOfRange) {
        if (weeklyMin != null && afterHoursH < minH) {
          rangeNote = `La semana quedaria en ${fmtSeconds(totalAfterS)}, por debajo del minimo del atleta (${fmtSeconds(weeklyMin * 3600)}).`;
        } else if (weeklyMax != null && afterHoursH > maxH) {
          rangeNote = `La semana quedaria en ${fmtSeconds(totalAfterS)}, por encima del maximo del atleta (${fmtSeconds(weeklyMax * 3600)}).`;
        }
        outOfRangeMicros.push(row.week_start);
      }

      proposed.push({
        microcycleId: microId,
        week_start: row.week_start,
        changes: microChanges,
        total_before_s: totalBeforeS,
        total_after_s: totalAfterS,
        out_of_range: outOfRange,
        range_note: rangeNote,
      });
    }

    // Verificar que los discipline_id existen (validacion temprana para la UI)
    for (const change of changes) {
      if (!discIdByCode.has(change.disciplineCode)) {
        return {
          error: `Disciplina '${change.disciplineCode}' no encontrada en la base de datos.`,
        };
      }
    }

    // --- 6) Resumen de impacto legible ----------------------------------
    const summaryLines: string[] = [];
    const signStr = (n: number) => (n >= 0 ? `+${n}` : String(n));
    for (const change of changes) {
      const parts: string[] = [];
      if (
        change.planned_sessions_count !== undefined &&
        change.planned_sessions_count !== null
      ) {
        parts.push(`sesiones: ${change.planned_sessions_count}`);
      }
      if (
        change.planned_duration_s !== undefined &&
        change.planned_duration_s !== null
      ) {
        parts.push(`duracion: ${fmtSeconds(change.planned_duration_s)}`);
      }
      if (parts.length > 0) {
        summaryLines.push(`${discLabel(change.disciplineCode)}: ${parts.join(", ")}`);
      }
    }
    const summaryImpact = [
      `Delta horas: ${signStr(Math.round(deltaHoursTotal / 360) / 10)}h`,
      `Delta sesiones: ${signStr(deltaSessionsTotal)}`,
      deltaEcoTotal !== 0 ? `Delta ECO: ${signStr(Math.round(deltaEcoTotal))}` : null,
      outOfRangeMicros.length > 0
        ? `AVISO: ${outOfRangeMicros.length} semana(s) fuera del rango de horas del atleta.`
        : null,
    ]
      .filter(Boolean)
      .join(" | ");

    return {
      periodization_id: periodizationId,
      kind: "adjust_plan_volume" as const,
      proposed,
      changes_requested: changes,
      microcycles_affected: proposed.length,
      summary: summaryLines.join("; "),
      impact: summaryImpact,
      rationale,
      out_of_range_weeks: outOfRangeMicros,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: adjust_global_volume (Fase 6)                                         */
/* -------------------------------------------------------------------------- */

/**
 * Cap de rampa D-B trasladado a un delta% de volumen semanal (no CTL): el
 * mismo limite de seguridad (parametros-y-variables.md D-B, 30% relativo,
 * heuristica de practitioner) se aplica aqui como techo del |deltaPct| que la
 * tool acepta subir de una vez. Bajar volumen no tiene el mismo riesgo de
 * sobrecarga (igual criterio que computeRampRate: raw<=0 no se capa), asi que
 * el cap solo aplica a incrementos.
 */
const GLOBAL_VOLUME_RAMP_CAP_PCT = 30;

const globalVolumeScopeEnum = z.enum(["remaining_weeks", "phase", "date_range"]);

/**
 * Resuelve el subconjunto de microciclos afectado por el scope pedido.
 * `today` se inyecta para poder testear "remaining_weeks" de forma
 * determinista; en produccion es `new Date()`.
 */
function resolveGlobalVolumeScope(
  scope: "remaining_weeks" | "phase" | "date_range",
  sortedMicros: Array<{ id: string; week_start: string; phaseCode: string | null }>,
  opts: { phase?: "base" | "build" | "peak" | "race"; from?: string; to?: string; today: Date },
): { microIds: string[]; error?: string } {
  if (scope === "remaining_weeks") {
    const todayIso = opts.today.toISOString().slice(0, 10);
    const remaining = sortedMicros.filter((m) => m.week_start >= todayIso);
    // Si el plan ya termino (todas las semanas en el pasado), no hay nada que
    // ajustar "a futuro"; caemos a la ultima semana disponible para no dejar
    // la propuesta vacia sin explicacion.
    const microIds = remaining.length > 0
      ? remaining.map((m) => m.id)
      : sortedMicros.slice(-1).map((m) => m.id);
    return { microIds };
  }
  if (scope === "phase") {
    if (!opts.phase) {
      return { microIds: [], error: "scope='phase' requiere el parametro 'phase' (base|build|peak|race)." };
    }
    const microIds = sortedMicros
      .filter((m) => fotoPhaseFromTrainingPhaseCode(m.phaseCode) === opts.phase)
      .map((m) => m.id);
    return { microIds };
  }
  // date_range
  if (!opts.from || !opts.to) {
    return { microIds: [], error: "scope='date_range' requiere 'from' y 'to' (YYYY-MM-DD)." };
  }
  const microIds = sortedMicros
    .filter((m) => m.week_start >= opts.from! && m.week_start <= opts.to!)
    .map((m) => m.id);
  return { microIds };
}

const adjustGlobalVolume = tool({
  description:
    "PROPONE un ajuste de volumen GLOBAL (todas las disciplinas o una concreta) aplicando un %+/- sobre las horas planificadas de un rango de semanas. Alcance (scope): remaining_weeks (desde hoy hasta el final del plan), phase (una meta-fase base|build|peak|race), o date_range (from/to explicitos). NO persiste -- el coach acepta desde la UI (Modo B, obligatorio: nunca aplica directo por ser multi-semana). Reusa la misma matematica de reparto que adjust_plan_volume; respeta el cap de rampa D-B (no propone subir mas de 30% de una vez) y el floor de horas; NUNCA toca microciclos con is_manual_override=true en microcycle_plan_volume (contrato SAVED_WEEKS). Usa esta tool para peticiones como 'baja el volumen un 15% las ultimas 3 semanas' o 'sube un 10% el volumen de bici en la fase de construccion'; para un microciclo puntual o valores absolutos usa adjust_plan_volume.",
  inputSchema: z.object({
    periodizationId: z
      .string()
      .uuid()
      .describe("UUID de la periodizacion activa. Toma este valor del CONTEXTO DE PLANIFICACION; no lo inventes."),
    scope: globalVolumeScopeEnum.describe(
      "remaining_weeks: desde hoy hasta el final del plan. phase: una meta-fase completa (requiere 'phase'). date_range: rango explicito (requiere 'from'/'to').",
    ),
    phase: z
      .enum(["base", "build", "peak", "race"])
      .optional()
      .describe("Meta-fase objetivo. Requerido si scope='phase'."),
    from: isoDate.optional().describe("Fecha de inicio (YYYY-MM-DD). Requerido si scope='date_range'."),
    to: isoDate.optional().describe("Fecha de fin (YYYY-MM-DD, inclusive). Requerido si scope='date_range'."),
    deltaPct: z
      .number()
      .min(-60)
      .max(60)
      .describe("Delta porcentual sobre las horas planificadas actuales. Positivo sube volumen, negativo lo baja. Ej. -15 = -15%."),
    disciplineCode: z
      .enum(["natacion", "ciclismo", "carrera"])
      .optional()
      .describe("Disciplina a la que limitar el ajuste. Si se omite, aplica a las 3 disciplinas por igual."),
    rationale: z
      .string()
      .describe("Por que propones este ajuste de volumen global, para mostrarlo al coach."),
  }),
  execute: async ({ periodizationId, scope, phase, from, to, deltaPct, disciplineCode, rationale }) => {
    if (scope === "date_range" && from && to && from > to) {
      return { error: "'from' debe ser anterior o igual a 'to'." };
    }

    await requireCoach();
    const supabase = await createClient();

    // --- 1) Cargar microciclos de la periodizacion + fase real ------------
    const { data: periodData, error: pErr } = await supabase
      .from("periodizations")
      .select(
        `id,
         mesocycles (
           id, order_index,
           training_phases ( code ),
           microcycles ( id, week_start )
         )`,
      )
      .eq("id", periodizationId)
      .maybeSingle();

    if (pErr || !periodData) {
      return { error: "Periodizacion no encontrada." };
    }

    type MesoRow = {
      id: string;
      order_index: number | null;
      training_phases: { code: string | null } | null;
      microcycles: Array<{ id: string; week_start: string }>;
    };
    const mesos = ((periodData as unknown as { mesocycles: MesoRow[] }).mesocycles ?? [])
      .slice()
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

    const sortedMicros = mesos
      .flatMap((m) => (m.microcycles ?? []).map((mc) => ({ ...mc, phaseCode: m.training_phases?.code ?? null })))
      .sort((a, b) => a.week_start.localeCompare(b.week_start));

    if (sortedMicros.length === 0) {
      return { error: "La periodizacion no tiene microciclos todavia." };
    }

    const scoped = resolveGlobalVolumeScope(scope, sortedMicros, { phase, from, to, today: new Date() });
    if (scoped.error) {
      return { error: scoped.error };
    }
    if (scoped.microIds.length === 0) {
      return { error: "No hay microciclos en el alcance solicitado." };
    }
    const microIds = scoped.microIds;
    const weekStartById = new Map(sortedMicros.map((m) => [m.id, m.week_start]));

    // --- 2) Leer volumen actual + flag de override (SAVED_WEEKS) ----------
    const { data: currentVolumeData } = await supabase
      .from("microcycle_plan_volume")
      .select("microcycle_id, discipline_id, planned_duration_s, planned_sessions_count, is_manual_override")
      .in("microcycle_id", microIds);

    const { data: disciplinesData } = await supabase.from("disciplines").select("id, code");
    const discCodeById = new Map<number, string>((disciplinesData ?? []).map((d) => [d.id, d.code]));

    type PlanVolumeRow2 = {
      microcycle_id: string;
      discipline_id: number;
      planned_duration_s: number | null;
      planned_sessions_count: number | null;
      is_manual_override: boolean;
    };
    const volumeByMicro = new Map<string, PlanVolumeRow2[]>();
    for (const r of (currentVolumeData ?? []) as PlanVolumeRow2[]) {
      const arr = volumeByMicro.get(r.microcycle_id) ?? [];
      arr.push(r);
      volumeByMicro.set(r.microcycle_id, arr);
    }

    // --- 3) Leer zone targets actuales para estimar ECO antes/despues -----
    const { data: zoneTargetsData } = await supabase
      .from("microcycle_zone_targets")
      .select("microcycle_id, zone_code, target_pct")
      .in("microcycle_id", microIds);
    type ZoneTargetRow3 = { microcycle_id: string; zone_code: string; target_pct: number };
    const zoneTargetsByMicro = new Map<string, Record<string, number>>();
    for (const r of (zoneTargetsData ?? []) as ZoneTargetRow3[]) {
      const rec = zoneTargetsByMicro.get(r.microcycle_id) ?? {};
      rec[r.zone_code] = Number(r.target_pct);
      zoneTargetsByMicro.set(r.microcycle_id, rec);
    }

    // --- 4) Aplicar el cap de rampa D-B al deltaPct pedido -----------------
    const cappedDeltaPct =
      deltaPct > 0 ? Math.min(deltaPct, GLOBAL_VOLUME_RAMP_CAP_PCT) : deltaPct;
    const wasClipped = cappedDeltaPct !== deltaPct;
    const ratio = 1 + cappedDeltaPct / 100;

    // --- 5) Construir la propuesta por microciclo, saltando overrides ------
    type ProposedDiscChange = {
      disciplineCode: string;
      before_duration_s: number | null;
      after_duration_s: number | null;
      before_sessions: number | null;
      eco_before: number | null;
      eco_after: number | null;
      delta_eco: number | null;
    };
    type ProposedGlobalMicro = {
      microcycleId: string;
      week_start: string;
      changes: ProposedDiscChange[];
      total_before_s: number;
      total_after_s: number;
      skipped: boolean;
      skipped_reason?: "manual_override" | "no_volume";
    };

    const proposed: ProposedGlobalMicro[] = [];
    let deltaHoursTotal = 0;
    let deltaEcoTotal = 0;
    let skippedLocked = 0;

    for (const microId of microIds) {
      const rows = volumeByMicro.get(microId) ?? [];
      const weekStart = weekStartById.get(microId) ?? "";

      if (rows.length === 0) {
        proposed.push({
          microcycleId: microId,
          week_start: weekStart,
          changes: [],
          total_before_s: 0,
          total_after_s: 0,
          skipped: true,
          skipped_reason: "no_volume",
        });
        continue;
      }

      // Filas a tocar: la disciplina pedida (si hay filtro) y NUNCA overrides
      // manuales (contrato SAVED_WEEKS, P0.2). Si TODAS las filas relevantes
      // estan bloqueadas, la semana entera se salta.
      const relevantRows = disciplineCode
        ? rows.filter((r) => discCodeById.get(r.discipline_id) === disciplineCode)
        : rows;
      const editableRows = relevantRows.filter((r) => !r.is_manual_override);

      if (relevantRows.length > 0 && editableRows.length === 0) {
        skippedLocked += 1;
        proposed.push({
          microcycleId: microId,
          week_start: weekStart,
          changes: [],
          total_before_s: relevantRows.reduce((s, r) => s + (r.planned_duration_s ?? 0), 0),
          total_after_s: relevantRows.reduce((s, r) => s + (r.planned_duration_s ?? 0), 0),
          skipped: true,
          skipped_reason: "manual_override",
        });
        continue;
      }

      const zonePct = zoneTargetsByMicro.get(microId) ?? {};
      const microChanges: ProposedDiscChange[] = [];
      let totalBeforeS = 0;
      let totalAfterS = 0;

      for (const row of rows) {
        const discCode = discCodeById.get(row.discipline_id) ?? String(row.discipline_id);
        const beforeDuration = row.planned_duration_s ?? 0;
        totalBeforeS += beforeDuration;

        const isEditable = editableRows.includes(row);
        const isTargeted = !disciplineCode || discCode === disciplineCode;

        if (!isTargeted || !isEditable || beforeDuration <= 0) {
          totalAfterS += beforeDuration;
          continue;
        }

        const afterDuration = Math.round(beforeDuration * ratio);
        totalAfterS += afterDuration;

        let ecoBefore: number | null = null;
        let ecoAfter: number | null = null;
        let deltaEco: number | null = null;
        if (Object.keys(zonePct).length > 0) {
          ecoBefore = plannedEcoFromZonePct({ [discCode]: beforeDuration }, zonePct).totalEco;
          ecoAfter = plannedEcoFromZonePct({ [discCode]: afterDuration }, zonePct).totalEco;
          deltaEco = ecoAfter - ecoBefore;
          deltaEcoTotal += deltaEco;
        }

        microChanges.push({
          disciplineCode: discCode,
          before_duration_s: beforeDuration,
          after_duration_s: afterDuration,
          before_sessions: row.planned_sessions_count,
          eco_before: ecoBefore,
          eco_after: ecoAfter,
          delta_eco: deltaEco,
        });
      }

      deltaHoursTotal += totalAfterS - totalBeforeS;

      proposed.push({
        microcycleId: microId,
        week_start: weekStart,
        changes: microChanges,
        total_before_s: totalBeforeS,
        total_after_s: totalAfterS,
        skipped: microChanges.length === 0,
        skipped_reason: microChanges.length === 0 ? "no_volume" : undefined,
      });
    }

    const weeksWithChanges = proposed.filter((p) => p.changes.length > 0).length;
    if (weeksWithChanges === 0) {
      return {
        error:
          skippedLocked > 0
            ? `Las ${skippedLocked} semana(s) del alcance tienen edicion manual (is_manual_override); no hay nada que proponer sin pisarlas.`
            : "Ningun microciclo en el alcance tenia volumen planificado que ajustar.",
      };
    }

    const signStr = (n: number) => (n >= 0 ? `+${n}` : String(n));
    const scopeLabel =
      scope === "remaining_weeks" ? "semanas restantes" : scope === "phase" ? `fase ${phase}` : `${from} a ${to}`;
    const summary = `${disciplineCode ? discLabel(disciplineCode) : "todas las disciplinas"} · ${scopeLabel} · ${signStr(cappedDeltaPct)}%`;
    const impact = [
      `Delta horas: ${signStr(Math.round(deltaHoursTotal / 360) / 10)}h`,
      deltaEcoTotal !== 0 ? `Delta ECO: ${signStr(Math.round(deltaEcoTotal))}` : null,
      `${weeksWithChanges} semana(s) afectadas`,
      skippedLocked > 0 ? `${skippedLocked} semana(s) con edicion manual (sin tocar)` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    return {
      periodization_id: periodizationId,
      kind: "adjust_global_volume" as const,
      scope,
      phase: scope === "phase" ? phase : null,
      date_range: scope === "date_range" ? { from, to } : null,
      discipline_code: disciplineCode ?? null,
      delta_pct_requested: deltaPct,
      delta_pct_applied: cappedDeltaPct,
      clipped: wasClipped,
      proposed,
      weeks_affected: weeksWithChanges,
      weeks_locked: skippedLocked,
      summary,
      impact,
      rationale,
      caveats: [
        wasClipped
          ? `Se limita a +${GLOBAL_VOLUME_RAMP_CAP_PCT}% (cap de rampa D-B; heuristica de practitioner, no evidencia solida) en vez de +${deltaPct}%.`
          : null,
        skippedLocked > 0
          ? `${skippedLocked} semana(s) con edicion manual del coach se dejan intactas (contrato SAVED_WEEKS).`
          : null,
        "Los % parten del volumen guardado actual (SAVED_WEEKS), no del snapshot original del motor.",
      ].filter((c): c is string => c !== null),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: adjust_microcycle_load                                                */
/* -------------------------------------------------------------------------- */

const MICROCYCLE_TYPE_LABELS: Record<string, string> = {
  AJUSTE: "Ajuste (x0.8)",
  CARGA: "Carga normal (x1.0)",
  REC: "Recuperacion (x0.5)",
  IMPACTO: "Impacto/sobrecarga (x1.1)",
  RECU: "Recuperacion profunda (x0.4)",
  // Solo la pone el entrenador en el mapa de temporada; aquí, para nombrar el «antes».
  ENTRADA: "Entrada, carga suave (x0.82)",
};

const adjustMicrocycleLoad = tool({
  description:
    "PROPONE cambiar el tipo de microciclo (AJUSTE|CARGA|REC|IMPACTO|RECU) de una o varias semanas. El tipo modula el volumen/TSS de esa semana segun el factor asociado. NO persiste — el coach acepta desde la UI. Incluye en la propuesta como cambian las horas estimadas y el TSS objetivo. periodizationId viene del CONTEXTO DE PLANIFICACION del prompt.",
  inputSchema: z.object({
    periodizationId: z
      .string()
      .uuid()
      .describe(
        "UUID de la periodizacion activa. Toma este valor del CONTEXTO DE PLANIFICACION; no lo inventes.",
      ),
    microcycleIds: z
      .array(z.string().uuid())
      .min(1)
      .describe("UUIDs de los microciclos a cambiar."),
    newType: z
      .enum(["AJUSTE", "CARGA", "REC", "IMPACTO", "RECU"])
      .describe(
        "Nuevo tipo de microciclo. AJUSTE=0.8x, CARGA=1.0x, REC=0.5x, IMPACTO=1.1x, RECU=0.4x.",
      ),
    rationale: z
      .string()
      .describe("Por que propones este cambio de tipo, para mostrarlo al coach."),
  }),
  execute: async ({
    periodizationId,
    microcycleIds,
    newType,
    rationale,
  }) => {
    await requireCoach();
    const supabase = await createClient();

    // --- 1) Cargar microciclos con su TSS actual -------------------------
    const { data: microData, error: microErr } = await supabase
      .from("microcycles")
      .select(
        `id, week_start, microcycle_type, target_tss,
         mesocycles!inner (
           id, weekly_hours_target,
           periodizations!inner ( id )
         )`,
      )
      .in("id", microcycleIds);

    if (microErr || !microData || microData.length === 0) {
      return { error: "No se encontraron los microciclos indicados." };
    }

    type MicroRow2 = {
      id: string;
      week_start: string;
      microcycle_type: string | null;
      target_tss: number | null;
      mesocycles: {
        id: string;
        weekly_hours_target: number | null;
        periodizations: { id: string };
      };
    };
    const rows = microData as unknown as MicroRow2[];

    for (const r of rows) {
      if (r.mesocycles.periodizations.id !== periodizationId) {
        return {
          error: `El microciclo ${r.id} no pertenece a la periodizacion ${periodizationId}.`,
        };
      }
    }

    // --- 2) Cargar volumen actual para estimar horas antes/despues -------
    const { data: volumeData } = await supabase
      .from("microcycle_plan_volume")
      .select("microcycle_id, planned_duration_s")
      .in("microcycle_id", microcycleIds);

    type VolRow = { microcycle_id: string; planned_duration_s: number | null };
    const hoursBeforeByMicro = new Map<string, number>();
    for (const v of (volumeData ?? []) as VolRow[]) {
      if (v.planned_duration_s != null) {
        hoursBeforeByMicro.set(
          v.microcycle_id,
          (hoursBeforeByMicro.get(v.microcycle_id) ?? 0) + v.planned_duration_s,
        );
      }
    }

    const newFactor = MICROCYCLE_TYPE_FACTORS[newType] ?? 1.0;

    type ProposedMicro2 = {
      microcycleId: string;
      week_start: string;
      before_type: string | null;
      after_type: string;
      before_factor: number;
      after_factor: number;
      before_tss: number | null;
      after_tss_estimated: number | null;
      before_hours_s: number | null;
      after_hours_s_estimated: number | null;
    };

    const proposed: ProposedMicro2[] = [];

    for (const row of rows) {
      const beforeType = row.microcycle_type;
      const beforeFactor =
        beforeType != null
          ? (MICROCYCLE_TYPE_FACTORS[beforeType] ?? 1.0)
          : 1.0;
      const beforeTss = row.target_tss;
      const beforeHoursS = hoursBeforeByMicro.get(row.id) ?? null;

      // Estimar TSS despues: reescalar el TSS actual por el ratio de factores
      let afterTssEstimated: number | null = null;
      if (beforeTss != null && beforeFactor > 0) {
        afterTssEstimated = Math.round((beforeTss / beforeFactor) * newFactor);
      }

      // Estimar horas despues: mismo principio — reescalar
      let afterHoursSEstimated: number | null = null;
      if (beforeHoursS != null && beforeFactor > 0) {
        afterHoursSEstimated = Math.round((beforeHoursS / beforeFactor) * newFactor);
      }

      proposed.push({
        microcycleId: row.id,
        week_start: row.week_start,
        before_type: beforeType,
        after_type: newType,
        before_factor: beforeFactor,
        after_factor: newFactor,
        before_tss: beforeTss,
        after_tss_estimated: afterTssEstimated,
        before_hours_s: beforeHoursS,
        after_hours_s_estimated: afterHoursSEstimated,
      });
    }

    // Resumen legible
    const exampleMicro = proposed[0];
    const summaryParts: string[] = [];
    if (exampleMicro.before_type) {
      summaryParts.push(
        `${MICROCYCLE_TYPE_LABELS[exampleMicro.before_type] ?? exampleMicro.before_type} -> ${MICROCYCLE_TYPE_LABELS[newType]}`,
      );
    } else {
      summaryParts.push(`Sin tipo -> ${MICROCYCLE_TYPE_LABELS[newType]}`);
    }
    if (
      exampleMicro.before_tss != null &&
      exampleMicro.after_tss_estimated != null
    ) {
      summaryParts.push(
        `TSS ejemplo: ${exampleMicro.before_tss} -> ${exampleMicro.after_tss_estimated}`,
      );
    }
    if (
      exampleMicro.before_hours_s != null &&
      exampleMicro.after_hours_s_estimated != null
    ) {
      summaryParts.push(
        `Horas ejemplo: ${fmtSeconds(exampleMicro.before_hours_s)} -> ${fmtSeconds(exampleMicro.after_hours_s_estimated)}`,
      );
    }

    return {
      periodization_id: periodizationId,
      kind: "adjust_microcycle_load" as const,
      new_type: newType,
      new_type_label: MICROCYCLE_TYPE_LABELS[newType],
      new_factor: newFactor,
      proposed,
      microcycles_affected: proposed.length,
      summary: summaryParts.join(" | "),
      rationale,
      caveats: [
        "El cambio de tipo modula el TSS y las horas OBJETIVO, no los workouts ya asignados.",
        "Las horas estimadas se recalculan proporcionalmente al factor; el motor real recalcula al regenerar el plan.",
      ],
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: set_period_objective                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Schema estricto de la interpretacion del modelo (Fase 5,
 * objetivos-v2-freetext.md §5). El modelo SOLO devuelve el delta + rationale +
 * confianza; la matematica de suma-0 y el clip por invariantes vive aqui
 * (determinista), no en el LLM.
 */
const periodObjectiveInterpretationSchema = z.object({
  zone_weight_delta: z.object({
    Z1: z.number(),
    Z2: z.number(),
    Z3: z.number(),
    Z4: z.number(),
    Z5: z.number(),
    Z6: z.number(),
    Z7: z.number(),
    Z8: z.number(),
  }),
  volume_delta_pct: z
    .number()
    .describe("Delta de volumen para esta disciplina/tramo, en % (-30..30). 0 si el texto no pide mas/menos volumen."),
  session_focus: z
    .string()
    .describe("Slug corto de foco de sesion para la UI (ej. 'durability', 'technique', 'threshold'), no un enum del motor."),
  rationale: z
    .string()
    .describe(
      "Explicacion citada de por que este delta. DEBE usar [evidencia] SOLO si la fuente es Bosquet/Nielsen/Impellizzeri/Buist/Silva Oliveira/Filipas(direccion)/Karsten/Joyner(direccion); en cualquier otro caso [heuristica].",
    ),
  confidence: z.enum(["alta", "moderada", "baja"]),
});

const periodObjectiveDisciplineEnum = z.enum(["swim", "bike", "run"]);

/**
 * Interpreta free_text con un LLM (generateObject, gpt-5-mini) y devuelve el
 * delta de zona + rationale + confianza. Determinista aparte: normaliza el
 * delta a suma 0 (invariante) y recorta el volumen a un rango razonable. NO
 * aplica ningun tope de HIT/semana aqui (eso se hace al ACEPTAR, cuando se
 * conoce el % base real de la semana — ver preview en set_period_objective).
 */
async function interpretPeriodObjective(opts: {
  discipline: "swim" | "bike" | "run";
  freeText: string;
  methodologyName: string | null;
  phase: string | null;
  limiter: string | null;
}): Promise<
  | { ok: true; object: z.infer<typeof periodObjectiveInterpretationSchema> }
  | { ok: false; error: string }
> {
  try {
    // generateObjectGuarded (no generateObject crudo): mismo bucle de
    // tool-calling del chat que structureFromModel arriba — sin guarda, esta
    // llamada podía colgarse para siempre igual que aquella (audit
    // motores-duplicados, 2026-08-11). gpt-5-mini con schema pequeño: usa el
    // presupuesto/tope de reintentos por defecto del envoltorio, sin forzar
    // reasoningEffort (no hay evidencia de que esta tarea lo necesite).
    const result = await generateObjectGuarded({
      model: modelFor("period_objective_interpretation"),
      schema: periodObjectiveInterpretationSchema,
      schemaName: "PeriodObjectiveInterpretation",
      schemaDescription:
        "Delta de peso por zona (Z1-Z8, en puntos porcentuales, suma DEBE ser 0) + delta de volumen + foco de sesion + rationale citado + confianza, a partir de una frase libre del coach sobre el objetivo de un tramo de semanas para UNA disciplina.",
      system: [
        "Eres un asistente de un entrenador de triatlon/resistencia. Recibes una",
        "frase libre del coach sobre que quiere priorizar en una disciplina",
        "durante un rango de semanas (ej. 'subir el umbral', 'resistencia a la",
        "fatiga con tiradas largas', 'solo mantener, nada de series duras').",
        "Devuelves un delta de PESO DE ZONA (Z1-Z8, en puntos porcentuales,",
        "positivos suben esa zona, negativos la bajan) que la suma sea",
        "EXACTAMENTE 0 (redistribuye, no infla el total). Usa el modelo de 8",
        "zonas del app (Z1-Z2 facil, Z3-Z4 tempo/umbral, Z5+ VO2max y arriba).",
        "Regla de oro de citas: SOLO puedes marcar `[evidencia]` en el",
        "rationale si citas a Bosquet, Nielsen, Impellizzeri, Buist, Silva",
        "Oliveira, Filipas (solo direccion, no magnitud), Karsten o Joyner",
        "(solo direccion). Cualquier otra fuente o cualquier magnitud/numero",
        "exacto de shift por zona va marcado `[heuristica]`. Nunca inventes",
        "una cita que no exista.",
        "No muevas mas de 25pp en una sola zona salvo que el texto sea muy",
        "explicito ('nada de Z1', 'solo umbral'). Se conservador.",
      ].join(" "),
      prompt: JSON.stringify(
        {
          discipline: opts.discipline,
          free_text: opts.freeText,
          methodology: opts.methodologyName,
          phase: opts.phase,
          declared_limiter: opts.limiter,
        },
        null,
        2,
      ),
    });

    await recordAiUsage({
      task: "period_objective_interpretation",
      tool: "set_period_objective",
      usage: result.usage,
    });

    return { ok: true, object: result.object };
  } catch (err) {
    console.error("[set_period_objective] generateObject error:", err);
    return { ok: false, error: "No hemos podido interpretar el objetivo con la IA." };
  }
}

const setPeriodObjective = tool({
  description:
    "PROPONE un objetivo de periodo en TEXTO LIBRE para UNA disciplina (swim|bike|run) en un rango de semanas. El modelo interpreta la frase y devuelve un delta de peso de zona + volumen + rationale citado + confianza (Modo B: preview, NO aplica nada). El coach acepta/descarta desde la UI; al aceptar, el delta SUSTITUYE (no multiplica) el phase_sequence_factor de esa disciplina en ese tramo. Usa esta tool cuando el coach dirija una disciplina concreta con una frase de intencion (ej. 'en carrera quiero trabajar resistencia a la fatiga con tiradas largas'), NO para cambios puntuales de horas/TSS (usa adjust_plan_volume/adjust_microcycle_load) ni para redistribuir zonas de TODO el plan (usa shape_foto_distribution).",
  inputSchema: z.object({
    plan_id: z
      .string()
      .uuid()
      .describe("UUID de la periodizacion activa. Toma este valor del CONTEXTO DE PLANIFICACION; no lo inventes."),
    discipline: periodObjectiveDisciplineEnum.describe("Disciplina a la que aplica el objetivo: swim, bike o run."),
    week_from: z.number().int().min(1).describe("Semana de inicio del rango (indice 1-based sobre el orden cronologico del plan)."),
    week_to: z.number().int().min(1).describe("Semana final del rango (inclusive). Debe ser >= week_from."),
    free_text: z
      .string()
      .min(1)
      .max(280)
      .describe("Frase del coach describiendo el objetivo para esta disciplina en este rango. 1-280 caracteres."),
  }),
  execute: async ({ plan_id, discipline, week_from, week_to, free_text }) => {
    if (week_to < week_from) {
      return { error: "week_to debe ser mayor o igual que week_from." };
    }

    await requireCoach();
    const supabase = await createClient();

    // --- 1) Contexto del plan (metodologia + fase representativa del tramo) ---
    const { data: perio } = await supabase
      .from("periodizations")
      .select(
        `id, methodology_id,
         training_methodologies ( name ),
         mesocycles ( id, order_index, training_phases ( code ), microcycles ( id, week_start ) )`,
      )
      .eq("id", plan_id)
      .maybeSingle();

    if (!perio) {
      return { error: "Periodizacion no encontrada." };
    }

    type MesoRow = {
      id: string;
      order_index: number | null;
      training_phases: { code: string | null } | null;
      microcycles: Array<{ id: string; week_start: string }>;
    };
    const mesos = ((perio as unknown as { mesocycles: MesoRow[] }).mesocycles ?? [])
      .slice()
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

    const sortedMicros = mesos
      .flatMap((m) => (m.microcycles ?? []).map((mc) => ({ ...mc, phaseCode: m.training_phases?.code ?? null })))
      .sort((a, b) => a.week_start.localeCompare(b.week_start));

    if (sortedMicros.length === 0) {
      return { error: "La periodizacion no tiene microciclos todavia." };
    }
    if (week_from > sortedMicros.length) {
      return { error: `El plan solo tiene ${sortedMicros.length} semanas; week_from=${week_from} esta fuera de rango.` };
    }
    const clampedWeekTo = Math.min(week_to, sortedMicros.length);
    const weeksInRange = sortedMicros.slice(week_from - 1, clampedWeekTo);
    const microIdsInRange = weeksInRange.map((w) => w.id);

    const methodologyName =
      (perio as unknown as { training_methodologies: { name: string } | null }).training_methodologies?.name ?? null;
    // Fase representativa del tramo: la de la primera semana (un tramo corto normalmente no cruza mas de 1-2 fases).
    const representativePhase = weeksInRange[0]?.phaseCode ?? null;

    // Limitador declarado del atleta para esta disciplina (contexto, no aplica solo).
    const { data: perioAthlete } = await supabase
      .from("periodizations")
      .select("athletes ( performance_limiter_swim, performance_limiter_bike, performance_limiter_run )")
      .eq("id", plan_id)
      .maybeSingle();
    const athleteLimiters = (perioAthlete as unknown as {
      athletes: {
        performance_limiter_swim: string | null;
        performance_limiter_bike: string | null;
        performance_limiter_run: string | null;
      } | null;
    } | null)?.athletes;
    const limiterForDiscipline =
      discipline === "swim"
        ? athleteLimiters?.performance_limiter_swim ?? null
        : discipline === "bike"
          ? athleteLimiters?.performance_limiter_bike ?? null
          : athleteLimiters?.performance_limiter_run ?? null;

    // --- 2) Interpretar el texto con el modelo -------------------------------
    const interpretation = await interpretPeriodObjective({
      discipline,
      freeText: free_text,
      methodologyName,
      phase: representativePhase,
      limiter: limiterForDiscipline,
    });
    if (!interpretation.ok) {
      return { error: interpretation.error };
    }

    // --- 3) Normalizar el delta a suma 0 (invariante, determinista) --------
    const rawDelta = interpretation.object.zone_weight_delta;
    const zones = Object.keys(rawDelta) as Array<keyof typeof rawDelta>;
    const sum = zones.reduce((s, z) => s + rawDelta[z], 0);
    const correction = sum / zones.length;
    const normalizedDelta: Record<string, number> = {};
    for (const z of zones) {
      normalizedDelta[z] = Math.round((rawDelta[z] - correction) * 10) / 10;
    }

    const clampedVolumeDelta = Math.max(-30, Math.min(30, interpretation.object.volume_delta_pct));

    // --- 4) Ver si hay un objetivo ACEPTADO previo que se solape -----------
    const { data: overlapping } = await supabase
      .from("period_objectives")
      .select("id, free_text, week_from, week_to, status")
      .eq("plan_id", plan_id)
      .eq("discipline", discipline)
      .eq("status", "accepted");
    const overlapRows = (overlapping ?? []) as Array<{
      id: string;
      free_text: string;
      week_from: number;
      week_to: number;
      status: string;
    }>;
    const overlapped = overlapRows.find((r) => r.week_from <= clampedWeekTo && r.week_to >= week_from);

    // --- 5) Persistir SIEMPRE la propuesta (proposed), aceptada o no despues ---
    const { data: inserted, error: insErr } = await supabase
      .from("period_objectives")
      .insert({
        plan_id,
        discipline,
        week_from,
        week_to: clampedWeekTo,
        free_text,
        zone_weight_delta: normalizedDelta,
        volume_delta_pct: clampedVolumeDelta,
        rationale: interpretation.object.rationale,
        confidence: interpretation.object.confidence,
        status: "proposed",
      })
      .select("id")
      .maybeSingle();

    if (insErr || !inserted) {
      console.error("[set_period_objective] insert period_objectives", insErr);
      return { error: "No hemos podido guardar la propuesta de objetivo." };
    }

    // --- 6) Preview: % de zona actual (representativo, primera semana del tramo) ---
    const zoneRowsForFirstWeek = await fetchMicrocycleZoneTargets([weeksInRange[0]!.id]);
    const currentZones = zoneRowsForFirstWeek.get(weeksInRange[0]!.id) ?? [];
    const zoneBefore: Record<string, number> = {};
    for (const z of currentZones) zoneBefore[z.zone_code] = z.target_pct;
    const zoneAfter: Record<string, number> = {};
    for (const z of Object.keys(zoneBefore)) {
      zoneAfter[z] = Math.max(0, (zoneBefore[z] ?? 0) + (normalizedDelta[z] ?? 0));
    }
    const afterSum = Object.values(zoneAfter).reduce((s, v) => s + v, 0);
    if (afterSum > 0) {
      for (const z of Object.keys(zoneAfter)) zoneAfter[z] = (zoneAfter[z] / afterSum) * 100;
    }

    return {
      objective_id: inserted.id as string,
      plan_id,
      discipline,
      week_from,
      week_to: clampedWeekTo,
      free_text,
      zone_weight_delta: normalizedDelta,
      volume_delta_pct: clampedVolumeDelta,
      session_focus: interpretation.object.session_focus,
      rationale: interpretation.object.rationale,
      confidence: interpretation.object.confidence,
      preview: {
        zone_before: zoneBefore,
        zone_after: zoneAfter,
        weeks_affected: microIdsInRange.length,
      },
      overlaps_previous_objective: overlapped
        ? { id: overlapped.id, free_text: overlapped.free_text, week_from: overlapped.week_from, week_to: overlapped.week_to }
        : null,
      caveats: [
        "El delta de zona SUSTITUYE (no multiplica) el enfasis por fase de esta disciplina en este tramo si aceptas.",
        "Al aceptar se recorta al tope de sesiones HIT/semana y al suelo de 2% por zona de la metodologia; el rationale lo avisara si se recorta.",
        overlapped
          ? `Sustituye el objetivo previo aceptado '${overlapped.free_text}' en las semanas solapadas.`
          : null,
      ].filter((c): c is string => c !== null),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: set_inverse (Fase 6)                                                  */
/* -------------------------------------------------------------------------- */

/**
 * PROPONE activar/desactivar la periodizacion inversa. Reusa exactamente la
 * misma inversion de arco (invertIntensityArc) que shape_foto_distribution
 * (operation="invert") ya implementa desde Fase 3/4; esta tool NO reimplementa
 * esa matematica, solo:
 *   1) calcula el mismo preview antes/despues por fase para que el coach vea
 *      el impacto ANTES de decidir (Modo B + confirmacion explicita, D-E);
 *   2) al aceptar desde la card, persiste el flag `periodizations.is_inverse_active`
 *      (migracion 20260702090000_periodization_inverse_flag.sql) y escribe los
 *      targets invertidos via la MISMA ruta que la card de shape_foto_distribution
 *      (upsertMicrocycleZoneTargets), respetando is_manual_override.
 *
 * Al DESACTIVAR (enabled=false) el preview vuelve a aplicar invertIntensityArc
 * sobre el perfil actual (invertir dos veces el mismo arco lo devuelve a su
 * forma original salvo redondeos), que es la unica forma determinista de
 * "deshacer" sin guardar el snapshot pre-inversion; el rationale lo declara.
 */
const setInverse = tool({
  description:
    "PROPONE activar o desactivar la PERIODIZACION INVERSA de todo el plan (invierte el gradiente Z1-Z2 vs Z5-Z8 del arco de intensidad entre fases; reponderar, NUNCA reordenar mesociclos/microciclos). Default OFF (D-E). NO persiste; requiere Modo B + confirmacion explicita del coach desde la UI (nunca se activa/desactiva sola). Usa esta tool SOLO para la pregunta de alto nivel 'activa/desactiva la periodizacion inversa'; para reponderar zonas sin cambiar el flag global usa shape_foto_distribution.",
  inputSchema: z.object({
    periodizationId: z
      .string()
      .uuid()
      .describe("UUID de la periodizacion activa. Toma este valor del CONTEXTO DE PLANIFICACION; no lo inventes."),
    enabled: z
      .boolean()
      .describe("true = activar periodizacion inversa. false = desactivar y volver al arco estandar."),
    rationale: z
      .string()
      .describe("Por que propones este cambio (o por que el coach lo pidio), para mostrarlo en la propuesta."),
  }),
  execute: async ({ periodizationId, enabled, rationale }) => {
    await requireCoach();
    const supabase = await createClient();

    // --- 1) Estado actual del flag (para detectar no-ops) ------------------
    const { data: perioFlag } = await supabase
      .from("periodizations")
      .select("is_inverse_active")
      .eq("id", periodizationId)
      .maybeSingle();
    if (!perioFlag) {
      return { error: "Periodizacion no encontrada." };
    }
    const currentlyActive = Boolean(
      (perioFlag as unknown as { is_inverse_active: boolean | null }).is_inverse_active,
    );
    if (currentlyActive === enabled) {
      return {
        error: enabled
          ? "La periodizacion inversa ya esta activa en este plan."
          : "La periodizacion inversa ya esta desactivada en este plan.",
      };
    }

    // --- 2) Leer microciclos + fase real (igual que shape_foto_distribution) ---
    const { data: periodData, error: pErr } = await supabase
      .from("periodizations")
      .select(
        `id,
         mesocycles (
           id, order_index,
           training_phases ( code ),
           microcycles ( id, week_start )
         )`,
      )
      .eq("id", periodizationId)
      .maybeSingle();
    if (pErr || !periodData) {
      return { error: "Periodizacion no encontrada." };
    }

    type MesoRow = {
      id: string;
      order_index: number | null;
      training_phases: { code: string | null } | null;
      microcycles: Array<{ id: string; week_start: string }>;
    };
    const mesos = ((periodData as unknown as { mesocycles: MesoRow[] }).mesocycles ?? [])
      .slice()
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

    const phaseByMicro = new Map<string, MetaPhase>();
    const microIds: string[] = [];
    for (const m of mesos) {
      const metaPhase = fotoPhaseFromTrainingPhaseCode(m.training_phases?.code ?? null);
      for (const mc of m.microcycles ?? []) {
        phaseByMicro.set(mc.id, metaPhase);
        microIds.push(mc.id);
      }
    }
    if (microIds.length === 0) {
      return { error: "La periodizacion no tiene microciclos todavia." };
    }

    // --- 3) Perfil representativo por fase + inversion (misma logica que invert) ---
    const targetsByMicro = await fetchMicrocycleZoneTargets(microIds);
    if (targetsByMicro.size === 0) {
      return {
        error:
          "Los microciclos no tienen targets de zona sembrados. Rellena la foto (Rellenar foto) antes de activar la periodizacion inversa.",
      };
    }
    function rowsToZoneTargets(rows: MicrocycleZoneTargetRow[]): ZoneTargets {
      const t: ZoneTargets = {};
      for (const r of rows) t[r.zone_code] = r.target_pct;
      return t;
    }

    const PHASE_ORDER: MetaPhase[] = ["base", "build", "peak", "race"];
    const byPhase: PhaseTargets = {};
    for (const id of microIds) {
      const ph = phaseByMicro.get(id);
      if (!ph) continue;
      const rows = targetsByMicro.get(id);
      if (!rows?.length) continue;
      if (!byPhase[ph]) byPhase[ph] = rowsToZoneTargets(rows);
    }
    const presentPhases = PHASE_ORDER.filter((p) => byPhase[p] != null);
    if (presentPhases.length <= 1) {
      return {
        error: "La periodizacion inversa necesita al menos 2 fases con targets distintos para invertir el arco.",
      };
    }

    const inverted = invertIntensityArc(byPhase);
    const proposed: Array<{ microcycleId: string; targets: ZoneTargets }> = [];
    for (const id of microIds) {
      const ph = phaseByMicro.get(id);
      if (!ph || !inverted[ph]) continue;
      proposed.push({ microcycleId: id, targets: renormalizeTo100(inverted[ph]!) });
    }

    const PHASE_LABEL_ES2: Record<MetaPhase, string> = {
      base: "base",
      build: "construccion",
      peak: "pico",
      race: "competicion",
    };
    const summaryLines: string[] = [];
    for (const ph of presentPhases) {
      summaryLines.push(`${PHASE_LABEL_ES2[ph]}: ${summarizeZoneDelta(byPhase[ph]!, inverted[ph]!)}`);
    }

    return {
      periodization_id: periodizationId,
      kind: "set_inverse" as const,
      enabled,
      currently_active: currentlyActive,
      proposed,
      microcycles_affected: proposed.length,
      summary: summaryLines.join(" | "),
      rationale,
      caveats: [
        enabled
          ? "Periodizacion inversa = igual de efectiva que la tradicional (revision sistematica Gonzalez-Rave 2022), no superior; es una opcion con su propio perfil de adaptacion."
          : "Al desactivar se vuelve a invertir el arco actual para recuperar el gradiente estandar; si hubo ediciones manuales (celda) desde que se activo, esas no se revierten (contrato SAVED_WEEKS).",
        "Reponderar el gradiente entre fases, NUNCA reordena mesociclos ni microciclos (D3/D-E).",
        "Requiere confirmacion explicita del coach (Modo B): no se activa/desactiva sin aceptar esta propuesta.",
      ],
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool: compose_mesocycle                                                     */
/* -------------------------------------------------------------------------- */

const MODE_LABEL_ES: Record<string, string> = {
  base: "base (mas volumen aerobico)",
  calidad: "calidad de la distancia",
  descarga: "descarga (deload profundo)",
  afinamiento: "afinamiento (taper)",
};

const MODE_SOURCE_LABEL_ES: Record<string, string> = {
  objective_text: "inferido del objetivo",
  explicit: "modo explicito",
  default: "default",
};

/** Convierte ZoneTargetRow[] -> { Z1: n, ... } (misma forma que la card de la foto). */
function zoneRowsToRecord(
  rows: Array<{ zone_code: string; target_pct: number }>,
): Record<string, number> {
  const t: Record<string, number> = {};
  for (const r of rows) t[r.zone_code] = Math.round(r.target_pct * 10) / 10;
  return t;
}

const composeMesocycleTool = tool({
  description:
    "COMPONE la rejilla ENTERA de un mesociclo a partir de un BRIEF de alto nivel del coach (objetivo en lenguaje natural + nº de semanas + caracter/modo), en vez de editar celda a celda. Devuelve una PROPUESTA Modo-B (NO persiste): la ondulacion de carga semana a semana (CARGA/IMPACTO/REC/AJUSTE con su factor de volumen) MAS la distribucion de zonas por semana, derivadas del motor determinista (mesocycleWeekPlan + applyBlockMode) segun el modo y la banda de distancia. El coach la revisa y acepta. Si el objetivo de texto ya sugiere un modo (base|calidad|descarga|afinamiento) se usa ese; si no, el modo explicito; si tampoco, 'base'. La matematica es determinista; tu solo interpretas el brief y rellenas los parametros.",
  inputSchema: z.object({
    weeks: z
      .number()
      .int()
      .min(2)
      .max(16)
      .describe("Nº de microciclos (semanas) del mesociclo. Un mesociclo tipico son 2-6 semanas; una base larga puede ser mas."),
    objective: z
      .string()
      .min(1)
      .describe(
        "Objetivo/caracter del bloque en lenguaje natural del coach (p.ej. 'bloque de base aerobica', 'meter calidad de umbral', 'semana de descarga', 'afinar para el A'). Se usa para inferir el modo.",
      ),
    mode: z
      .enum(["base", "calidad", "descarga", "afinamiento"])
      .optional()
      .describe(
        "Modo/caracter explicito. base=mas volumen+aerobico; calidad=calidad de la distancia (Z3-Z4 en larga, Z5+ en corta); descarga=deload profundo; afinamiento=taper (recorta volumen, mantiene calidad). Si el objetivo de texto ya sugiere un modo, ESE tiene prioridad.",
      ),
    discipline: disciplineEnum
      .optional()
      .describe(
        "Disciplina del bloque (natacion|ciclismo|carrera). Metadato del brief; la plantilla de zonas por disciplina se aplica al materializar.",
      ),
    distanceBand: z
      .enum(["long", "short", "all"])
      .optional()
      .describe(
        "Banda de distancia del objetivo: long (IM/70.3/maraton) -> la calidad es Z3-Z4 (ritmo/umbral); short (sprint/olimpico) o all (generico) -> la calidad es Z5+ (VO2). Default 'all'.",
      ),
    rationale: z
      .string()
      .optional()
      .describe("Por que compones asi el mesociclo, para mostrar al coach en la propuesta."),
    periodizationId: z
      .string()
      .uuid()
      .optional()
      .describe(
        "UUID de la periodizacion a la que se ANADIRIA este mesociclo. Toma este valor del CONTEXTO DE PLANIFICACION del prompt; no lo inventes. Necesario para que el coach pueda ACEPTAR y materializar la propuesta.",
      ),
    phaseCode: z
      .string()
      .optional()
      .describe(
        "Codigo real de la fase del mesociclo (training_phases.code, en espanol: base|especifico|pico|descarga|transicion). Toma la fase activa del CONTEXTO DE PLANIFICACION si encaja; si el coach pide un caracter concreto (p.ej. base), usa el codigo que corresponda. Necesario para materializar.",
      ),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional()
      .describe(
        "Fecha de inicio (LUNES en ISO YYYY-MM-DD) de la primera semana del bloque. Necesaria para materializar: de aqui se derivan los lunes de cada microciclo (startDate + i*7). Debe ser lunes.",
      ),
  }),
  execute: async ({ weeks, objective, mode, discipline, distanceBand, rationale, periodizationId, phaseCode, startDate }) => {
    // Modo-B: sin persistencia y sin tocar la BD del plan. requireCoach solo
    // garantiza que la llamada viene de una sesion autenticada (mismo patron que
    // el resto de tools de planificacion).
    await requireCoach();

    const resolved = resolveBlockMode(objective, mode ?? null);
    const band = distanceBand ?? "all";
    const composition = composeMesocycle({
      weeks,
      mode: resolved.mode,
      distanceBand: band,
      discipline: discipline ?? null,
    });

    const proposed = composition.microcycles.map((w) => ({
      week_index: w.weekIndex,
      type: w.type,
      is_deload: w.isDeload,
      load_factor: w.loadFactor,
      relative_volume: w.relativeVolume,
      targets: zoneRowsToRecord(w.zoneTargets),
    }));

    const undulation = composition.microcycles
      .map((w) => `S${w.weekIndex} ${w.type}x${w.loadFactor}`)
      .join(", ");
    const zoneChar = composition.blockZoneTargets
      .slice()
      .sort((a, b) => a.zone_code.localeCompare(b.zone_code))
      .map((z) => `${z.zone_code} ${Math.round(z.target_pct)}`)
      .join(", ");
    const hoursPctStr = `${composition.hoursMultiplier >= 1 ? "+" : ""}${Math.round(
      (composition.hoursMultiplier - 1) * 100,
    )}%`;

    // Propuesta PERSISTIBLE (contrato de materializacion, Fase 2): combina la
    // composicion con los datos vivos que la card enviara a
    // acceptComposedMesocycle. Solo se arma si el modelo trajo los tres datos
    // vivos del contexto; si faltan, la card no podra ofrecer "Aceptar" y el
    // coach vera solo la propuesta (mismo comportamiento que antes de F2).
    const proposal =
      periodizationId && phaseCode && startDate
        ? compositionToProposal(composition, {
            periodizationId,
            phaseCode,
            startDate,
            rationale: rationale ?? null,
          })
        : null;

    return {
      kind: "compose_mesocycle" as const,
      proposal,
      weeks: composition.weeks,
      objective,
      mode: composition.mode,
      mode_source: resolved.source,
      discipline: discipline ?? null,
      distance_band: band,
      zones_phase: composition.zonesPhase,
      undulation_phase: composition.undulationPhase,
      hours_multiplier: composition.hoursMultiplier,
      block_zone_targets: zoneRowsToRecord(composition.blockZoneTargets),
      proposed,
      microcycles_affected: composition.weeks,
      summary:
        `${composition.weeks} sem · modo ${MODE_LABEL_ES[composition.mode] ?? composition.mode} ` +
        `(${MODE_SOURCE_LABEL_ES[resolved.source]}) · banda ${band} · horas del bloque ${hoursPctStr} · ` +
        `ondulacion: ${undulation} · zonas ${zoneChar}`,
      rationale:
        rationale ??
        `Mesociclo compuesto desde el objetivo "${objective}": modo ${composition.mode} ` +
          `(${MODE_SOURCE_LABEL_ES[resolved.source]}), ${composition.weeks} semanas con ondulacion de carga ` +
          `(media de semanas de trabajo = 1.0) y zonas ${
            band === "long" ? "hacia Z3-Z4 (ritmo de competicion)" : "hacia Z5+ (VO2)"
          } propias de la distancia.`,
      caveats: [
        "[heuristica] Las magnitudes (multiplicador de horas del modo, fuerza del sesgo de calidad, rampa de carga) son de ingenieria; la DIRECCION (base->Z1/Z2; calidad/afinamiento->calidad de la distancia con larga->Z3-Z4; descarga/afinamiento->menos volumen) esta anclada a la doctrina de especificidad por distancia (Cejuela/Esteve-Lanao; Munoz 2014; Selles-Perez 2019) y la teoria del taper (Bosquet/Mujika).",
        "Los % de zona parten de una plantilla base generica y se renormalizan a 100 con suelo aerobico Z1/Z2; al materializar, la plantilla real de la metodologia/disciplina del atleta sustituye la base generica.",
        "Modo B: es una PROPUESTA — el coach la acepta antes de crear el mesociclo. El cableado aceptar->materializar (crear meso + microciclos + sembrar targets) es del siguiente incremento.",
      ],
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Tool set export                                                             */
/* -------------------------------------------------------------------------- */

export const chatTools = {
  get_active_methodology: getActiveMethodology,
  search_workouts: searchWorkouts,
  list_my_athletes: listMyAthletes,
  get_athlete_profile: getAthleteProfile,
  get_active_periodization: getActivePeriodization,
  summarize_microcycle: summarizeMicrocycle,
  propose_assignment: proposeAssignment,
  propose_session: proposeSession,
  propose_microcycle_plan: proposeMicrocyclePlan,
  list_recent_assignments: listRecentAssignments,
  get_mesocycle_targets: getMesocycleTargets,
  cancel_proposals_in_batch: cancelProposalsInBatch,
  shape_foto_distribution: shapeFotoDistribution,
  adjust_plan_volume: adjustPlanVolume,
  adjust_global_volume: adjustGlobalVolume,
  adjust_microcycle_load: adjustMicrocycleLoad,
  set_period_objective: setPeriodObjective,
  set_inverse: setInverse,
  compose_mesocycle: composeMesocycleTool,
  explain_workout: explainWorkout,
  progress_workout: progressWorkout,
  generate_variation: generateVariation,
  modify_workout: modifyWorkout,
  ...libraryWriteTools,
  ...knowledgeTools,
  ...swimTools,
  ...alternativeTools,
} as const;
