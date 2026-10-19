/**
 * Tool `get_plan_state`: la foto del plan de un atleta en un solo objeto —
 * estructura de mesociclos, dónde estamos hoy, cuánto hay planificado esta
 * semana (horas y ECO), qué avisos tiene el plan y qué queda por validar.
 *
 * Es la tool que un modelo externo debería llamar ANTES de proponer nada: sin
 * saber en qué fase está el bloque, cuánto volumen lleva la semana y qué hay
 * ya pendiente de validación, cualquier propuesta es a ciegas.
 *
 * REUSO: el ECO planificado sale de `plannedEcoFromZonePct`
 * (lib/planning/eco-load.ts), la MISMA función y las mismas constantes que usa
 * la foto de la app — para que la cifra que ve el modelo y la que ve el coach
 * en pantalla no puedan divergir.
 *
 * Propiedad: la periodización se busca SIEMPRE con el join interno a
 * `athletes` filtrando por `coach_id`; un plan de otro coach responde
 * `no_encontrado`.
 */

import { plannedEcoFromZonePct } from "@/lib/planning/eco-load";
import { horasDelBloque, type OrigenHorasDelBloque } from "@/lib/periodization/horas-del-bloque";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { resolveEffectiveLimiterDiscipline, type Discipline } from "@/lib/periodization/discipline-volume";
import { limitadorDeLaFicha } from "@/lib/periodization/seed-plan-volume-core";
import {
  leerMiniSemanasDelPlan,
  MENSAJE_MINI_SEMANA_PENDIENTE,
} from "@/lib/periodization/mini-semana-queries";
import { sesionesDesdeLosPines, textoDeLaSesion } from "@/lib/periodization/mini-semana";
import type { McpSupabase } from "@/lib/mcp/client";
import {
  dbError,
  isInWeek,
  todayIso,
  toolError,
  type McpToolError,
} from "@/lib/mcp/contract";

/* -------------------------------------------------------------------------- */
/* Tipos de salida                                                            */
/* -------------------------------------------------------------------------- */

/**
 * La semana tipo que rige en un bloque, en texto (una línea por sesión, p. ej.
 * «Natación · larga · Z2 · base · 1h30»). `propia` = el bloque tiene SU mini
 * semana; `temporada` = hereda la semana tipo de la temporada (solo sus días
 * de larga y de calidad: es lo que la temporada define).
 */
export interface PlanMiniSemana {
  origen: "propia" | "temporada";
  sesiones: string[];
}

export interface PlanMesocycle {
  id: string;
  orden: number;
  fase: string;
  modo_coach: string | null;
  objetivo_coach: string | null;
  /**
   * Limitador EFECTIVO del bloque: el del bloque si el coach lo fijó y, si no,
   * el de la ficha (`resolveEffectiveLimiterDiscipline`, la regla del motor).
   * `null` = ninguno.
   */
  limitador: string | null;
  /** De dónde sale `limitador`: el bloque (override) o la ficha (heredado). */
  limitador_origen: "bloque" | "atleta" | null;
  inicio: string;
  fin: string;
  patron_carga: string | null;
  /**
   * Horas/semana EFECTIVAS del bloque: las suyas o, si no las fija, las de la
   * ficha (`horasDelBloque`, la regla con la que el motor siembra el volumen).
   */
  horas_semana_objetivo: number | null;
  /**
   * De dónde salen `horas_semana_objetivo`: el bloque (override), el grupo del
   * atleta, o su ficha («excepcion» = ficha porque el atleta tiene días/horas
   * propios dentro de su grupo).
   */
  horas_origen: OrigenHorasDelBloque | null;
  semanas: number;
  /** true si HOY cae dentro de este bloque. */
  actual: boolean;
  /**
   * La semana tipo que rige en el bloque. `null` solo si no se pudo leer
   * (la nota de `notas` lo dice); sin la migración es siempre «temporada».
   */
  mini_semana: PlanMiniSemana | null;
}

export interface PlanCurrentWeek {
  microcycle_id: string;
  mesocycle_id: string;
  semana_inicio: string;
  tipo: string | null;
  tss_objetivo: number | null;
  horas_planificadas: number | null;
  segundos_por_disciplina: Record<string, number>;
  sesiones_por_disciplina: Record<string, number>;
  eco_planificado: number | null;
  reparto_zonas_pct: Record<string, number>;
  asignaciones: number;
}

export interface PlanState {
  periodizacion: {
    id: string;
    nombre: string;
    inicio: string;
    fin: string;
    notas: string | null;
    methodology_id: string | null;
  };
  atleta: { id: string; nombre: string };
  hoy: string;
  mesociclos: PlanMesocycle[];
  semana_actual: PlanCurrentWeek | null;
  /** null = la tabla `plan_warnings` no está disponible en esta BD. */
  avisos_plan: Array<{ codigo: string; mensaje: string }> | null;
  pendientes: {
    propuestas_entreno: number;
    /**
     * Retirada del wizard D4.3 (2026-08-20): `propuestas_plan` contaba filas de
     * `ai_plan_proposals`, que se ha quedado sin escritores. El campo se retira
     * en vez de servir un 0 fijo que parecería información.
     */
    asignaciones_generadas: number;
  };
  notas: string[];
}

/* -------------------------------------------------------------------------- */
/* Resolución del plan                                                        */
/* -------------------------------------------------------------------------- */

interface PeriodizationRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  methodology_id: string | null;
  athlete_id: string;
  athletes: { id: string; first_name: string; last_name: string } | null;
}

/** Normaliza el embed to-one de PostgREST (objeto u array de 1 según versión). */
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** Semanas entre dos fechas ISO, ambas incluidas. */
function weeksBetweenInclusive(inicio: string, fin: string): number {
  const dias =
    (new Date(`${fin}T00:00:00Z`).getTime() -
      new Date(`${inicio}T00:00:00Z`).getTime()) /
      86_400_000 +
    1;
  return Math.max(1, Math.round(dias / 7));
}

const PERIODIZATION_SELECT =
  "id, name, start_date, end_date, notes, methodology_id, athlete_id, athletes!inner ( id, first_name, last_name )";

async function resolvePeriodization(
  supabase: McpSupabase,
  coachId: string,
  args: { periodization_id?: string | null; athlete_id?: string | null },
): Promise<PeriodizationRow | McpToolError> {
  if (args.periodization_id) {
    const { data, error } = await supabase
      .from("periodizations")
      .select(PERIODIZATION_SELECT)
      // Propiedad explícita: el filtro va sobre la tabla EMBEBIDA con !inner,
      // así que un plan de otro coach no vuelve ni con la RLS desactivada.
      .eq("athletes.coach_id", coachId)
      .eq("id", args.periodization_id)
      .maybeSingle();
    if (error) return dbError(error, "get_plan_state");
    if (!data) {
      return toolError(
        "no_encontrado",
        `No hay ninguna periodización ${args.periodization_id} de este coach.`,
        "Usa list_athletes y luego get_plan_state con athlete_id para encontrar su plan vigente.",
      );
    }
    return data as unknown as PeriodizationRow;
  }

  if (!args.athlete_id) {
    return toolError(
      "entrada_invalida",
      "Pasa periodization_id o athlete_id.",
      "Con athlete_id se devuelve el plan más reciente de ese atleta.",
    );
  }

  const { data, error } = await supabase
    .from("periodizations")
    .select(PERIODIZATION_SELECT)
    .eq("athletes.coach_id", coachId)
    .eq("athlete_id", args.athlete_id)
    .order("start_date", { ascending: false })
    .limit(1);
  if (error) return dbError(error, "get_plan_state");
  const row = (data ?? [])[0];
  if (!row) {
    return toolError(
      "no_encontrado",
      `El atleta ${args.athlete_id} no tiene ninguna periodización (o no es de este coach).`,
    );
  }
  return row as unknown as PeriodizationRow;
}

/* -------------------------------------------------------------------------- */
/* get_plan_state                                                             */
/* -------------------------------------------------------------------------- */

export async function getPlanState(
  supabase: McpSupabase,
  coachId: string,
  args: { periodization_id?: string | null; athlete_id?: string | null },
  hoy: string = todayIso(),
): Promise<PlanState | McpToolError> {
  const plan = await resolvePeriodization(supabase, coachId, args);
  if ("error" in plan) return plan;

  const notas: string[] = [];

  const [mesosRes, phasesRes, fichaRes] = await Promise.all([
    supabase
      .from("mesocycles")
      .select(
        "id, phase_id, start_date, end_date, order_index, loading_pattern, weekly_hours_target, coach_block_mode, coach_block_objective, coach_limiter_discipline",
      )
      .eq("periodization_id", plan.id)
      .order("order_index", { ascending: true }),
    supabase.from("training_phases").select("id, code"),
    // La ficha: valor POR DEFECTO de las horas y del limitador de cada bloque.
    supabase
      .from("athletes")
      .select("weekly_hours_target, performance_limiter_swim, performance_limiter_bike, performance_limiter_run")
      .eq("id", plan.athlete_id)
      .maybeSingle(),
  ]);

  if (mesosRes.error) return dbError(mesosRes.error, "get_plan_state (mesociclos)");
  // Fail-soft: sin ficha, cada bloque muestra solo lo suyo (se dice en `notas`).
  const ficha = fichaRes.error ? null : fichaRes.data;
  if (fichaRes.error) {
    notas.push("No se pudo leer la ficha del atleta: horas y limitador muestran solo lo fijado en cada bloque.");
  }
  const limitadorFicha = limitadorDeLaFicha(ficha);
  // Con grupo, sus horas de referencia mandan sobre la ficha (salvo excepción).
  const pertenencia = await fetchPertenencia(supabase, plan.athlete_id);
  // La mini semana de cada bloque (fail-soft: sin la migración, todos heredan
  // la de la temporada y no se tumba el estado del plan).
  const miniPorBloque = new Map<string, PlanMiniSemana>();
  const miniLeida = await leerMiniSemanasDelPlan(supabase, plan.id);
  if (miniLeida.estado === "ok") {
    if (miniLeida.pendiente) {
      notas.push(`Mini semana por bloque no disponible en esta base de datos: todos los bloques usan la de la temporada. ${MENSAJE_MINI_SEMANA_PENDIENTE}`);
    }
    const textoTemporada = sesionesDesdeLosPines(miniLeida.pinesDeLaTemporada, () => "").map(textoDeLaSesion);
    for (const b of miniLeida.bloques) {
      miniPorBloque.set(
        b.mesocicloId,
        b.propia
          ? { origen: "propia", sesiones: b.sesiones.map(textoDeLaSesion) }
          : { origen: "temporada", sesiones: textoTemporada },
      );
    }
  } else {
    notas.push(`No se pudo leer la mini semana de los bloques: ${miniLeida.mensaje}`);
  }
  const phaseById = new Map(
    (phasesRes.data ?? []).map((p) => [p.id, p.code] as const),
  );

  const mesoRows = mesosRes.data ?? [];
  const mesociclos: PlanMesocycle[] = mesoRows.map((m) => {
    const horas = horasDelBloque(m.weekly_hours_target, ficha?.weekly_hours_target, pertenencia);
    const limitador = resolveEffectiveLimiterDiscipline(
      (m.coach_limiter_discipline ?? null) as Discipline | null,
      limitadorFicha,
    );
    return {
      id: m.id,
      orden: m.order_index,
      fase: phaseById.get(m.phase_id) ?? `phase_id:${m.phase_id}`,
      modo_coach: m.coach_block_mode,
      objetivo_coach: m.coach_block_objective,
      limitador: limitador === "none" ? null : limitador,
      limitador_origen:
        limitador === "none" ? null : m.coach_limiter_discipline ? "bloque" : "atleta",
      inicio: m.start_date,
      fin: m.end_date,
      patron_carga: m.loading_pattern,
      horas_semana_objetivo: horas.horas,
      horas_origen: horas.origen,
      // Duración inclusiva en días → semanas. Un bloque de 4 semanas va de un
      // lunes al domingo 27 días después: (27+1)/7 = 4.
      semanas: weeksBetweenInclusive(m.start_date, m.end_date),
      actual: hoy >= m.start_date && hoy <= m.end_date,
      mini_semana: miniPorBloque.get(m.id) ?? null,
    };
  });

  const mesoIds = mesoRows.map((m) => m.id);

  const microsRes =
    mesoIds.length === 0
      ? { data: [], error: null }
      : await supabase
          .from("microcycles")
          .select("id, mesocycle_id, week_start, microcycle_type, target_tss")
          .in("mesocycle_id", mesoIds)
          .order("week_start", { ascending: true });

  if (microsRes.error) return dbError(microsRes.error, "get_plan_state (microciclos)");
  const microRows = microsRes.data ?? [];
  const microIds = microRows.map((m) => m.id);

  const actual = microRows.find((m) => isInWeek(hoy, m.week_start)) ?? null;
  if (!actual && microRows.length > 0) {
    notas.push("Hoy no cae dentro de ninguna semana del plan.");
  }

  /* --- Semana actual: horas, sesiones, zonas y ECO ----------------------- */
  let semana_actual: PlanCurrentWeek | null = null;
  if (actual) {
    const [volRes, zonesRes, asignRes, discRes] = await Promise.all([
      supabase
        .from("microcycle_plan_volume")
        .select("discipline_id, planned_duration_s, planned_sessions_count")
        .eq("microcycle_id", actual.id),
      supabase
        .from("microcycle_zone_targets")
        .select("zone_code, target_pct")
        .eq("microcycle_id", actual.id),
      supabase
        .from("workout_assignments")
        .select("id")
        .eq("microcycle_id", actual.id),
      supabase.from("disciplines").select("id, code"),
    ]);

    const codeById = new Map((discRes.data ?? []).map((d) => [d.id, d.code] as const));
    const segundos: Record<string, number> = {};
    const sesiones: Record<string, number> = {};
    let totalSegundos = 0;
    for (const v of volRes.data ?? []) {
      const code = codeById.get(v.discipline_id) ?? String(v.discipline_id);
      if (v.planned_duration_s != null) {
        segundos[code] = v.planned_duration_s;
        totalSegundos += v.planned_duration_s;
      }
      if (v.planned_sessions_count != null) sesiones[code] = v.planned_sessions_count;
    }

    const zonas: Record<string, number> = {};
    for (const z of zonesRes.data ?? []) zonas[z.zone_code] = z.target_pct;

    // ECO planificado: solo tiene sentido con las DOS piezas (horas por
    // disciplina y reparto de zonas). Con una sola, null — mejor un hueco
    // honesto que una cifra inventada a medias.
    const eco =
      totalSegundos > 0 && Object.keys(zonas).length > 0
        ? plannedEcoFromZonePct(segundos, zonas).totalEco
        : null;

    semana_actual = {
      microcycle_id: actual.id,
      mesocycle_id: actual.mesocycle_id,
      semana_inicio: actual.week_start,
      tipo: actual.microcycle_type,
      tss_objetivo: actual.target_tss,
      horas_planificadas:
        totalSegundos > 0 ? Math.round((totalSegundos / 3600) * 100) / 100 : null,
      segundos_por_disciplina: segundos,
      sesiones_por_disciplina: sesiones,
      eco_planificado: eco,
      reparto_zonas_pct: zonas,
      asignaciones: (asignRes.data ?? []).length,
    };
  }

  /* --- Avisos del plan (fail-soft: un fallo no tumba el resumen) -------- */
  let avisos_plan: Array<{ codigo: string; mensaje: string }> | null = null;
  const warnRes = await supabase
    .from("plan_warnings")
    .select("code, message")
    .eq("periodization_id", plan.id)
    .limit(50);
  if (warnRes.error) {
    notas.push(
      "Avisos del plan no disponibles en esta base de datos (tabla plan_warnings ausente).",
    );
  } else {
    avisos_plan = (warnRes.data ?? []).map((w) => ({
      codigo: w.code,
      mensaje: w.message,
    }));
  }

  /* --- Pendientes por validar ------------------------------------------- */
  const [propEntreno, generadas] = await Promise.all([
    microIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("ai_workout_proposals")
          .select("id")
          .eq("user_id", coachId)
          .eq("status", "pending")
          .in("microcycle_id", microIds),
    microIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("workout_assignments")
          .select("id")
          .in("microcycle_id", microIds)
          .eq("generated_status", "pending"),
  ]);

  const athlete = one(plan.athletes);

  return {
    periodizacion: {
      id: plan.id,
      nombre: plan.name,
      inicio: plan.start_date,
      fin: plan.end_date,
      notas: plan.notes,
      methodology_id: plan.methodology_id,
    },
    atleta: {
      id: plan.athlete_id,
      nombre: athlete ? `${athlete.first_name} ${athlete.last_name}`.trim() : "",
    },
    hoy,
    mesociclos,
    semana_actual,
    avisos_plan,
    pendientes: {
      propuestas_entreno: (propEntreno.data ?? []).length,
      asignaciones_generadas: (generadas.data ?? []).length,
    },
    notas,
  };
}
