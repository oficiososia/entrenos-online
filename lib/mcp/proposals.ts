/**
 * Tool `propose_assignment` — LA ÚNICA ESCRITURA DE TODO EL SERVIDOR MCP.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * Y aun así NO escribe el calendario. Inserta UNA fila en
 * `ai_workout_proposals` con `status='pending'`: exactamente el mismo canal
 * que usa el copiloto interno del chat (`lib/ai/tools.ts` → tool
 * `propose_assignment`). El `workout_assignments` real lo crea la RPC atómica
 * `accept_proposal_atomic` (o `create_workout_and_assign` si el entreno es
 * nuevo) cuando el COACH pulsa Aceptar en la app. Este módulo NO toca
 * `workout_assignments` ni directa ni indirectamente — y
 * `lib/mcp/proposals.test.ts` lo verifica tabla por tabla.
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Dos formas de proponer:
 *   · `workout_id` — un peldaño que YA existe en el catálogo (lo normal:
 *     sale de `search_catalog` o de `find_or_generate_rung` con
 *     origen='catalogo').
 *   · `descripcion_libre` — notación del entrenador para un entreno que no
 *     está en el catálogo (p. ej. un peldaño recién generado). Se guarda en
 *     `proposed_workout_structure`/`_meta` con el formato PLANO que consume
 *     `create_workout_and_assign` (docs/bd/JSONB_SCHEMAS.md §4 — OJO: ese
 *     formato NO es el árbol de pasos), y al aceptar el coach se crea la
 *     celda + el peldaño + la asignación en una transacción.
 *
 * Diferencia importante frente al copiloto interno: aquí NO se envuelve el
 * entreno en una sesión (calentamiento + principal + vuelta a la calma). Esa
 * rama crea filas en `workout_sessions`/`session_segments` ANTES de que el
 * coach decida, y un servidor abierto a modelos externos no debe dejar
 * residuo en la biblioteca por una propuesta que quizá se rechace.
 */

import type { Json } from "@/lib/database.types";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { McpSupabase } from "@/lib/mcp/client";
import {
  dbError,
  isInWeek,
  toolError,
  type McpToolError,
} from "@/lib/mcp/contract";

export interface ProposeAssignmentParams {
  athlete_id: string;
  /** YYYY-MM-DD. Debe caer dentro de una semana del plan del atleta. */
  fecha: string;
  /** Por qué este entreno este día. Es lo que lee el coach en «Propuestas de IA». */
  nota: string;
  /** XOR con `descripcion_libre`. */
  workout_id?: number | null;
  /** XOR con `workout_id`. Notación del entrenador. */
  descripcion_libre?: string | null;
  /** Requerida con `descripcion_libre`. */
  disciplina?: DisciplineCode | null;
  /** Requerida con `descripcion_libre` (Z1..Z8). */
  zona?: string | null;
  /** Con `descripcion_libre`: nivel del atleta para la celda nueva. Default 5. */
  nivel?: number | null;
  /** Con `descripcion_libre`: objetivo de la celda nueva. Default 'mantenimiento'. */
  objetivo?: string | null;
  /** Con `descripcion_libre` en metros (natación), la duración estimada. */
  duracion_min?: number | null;
  /** HH:MM opcional. */
  hora?: string | null;
  /** Agrupa varias propuestas para que el coach acepte la semana de una vez. */
  batch_id?: string | null;
}

export interface ProposeAssignmentResult {
  proposal_id: string;
  estado: "pending";
  microcycle_id: string;
  semana_inicio: string;
  fecha: string;
  tipo: "catalogo" | "descripcion_libre";
  workout_id: number | null;
  donde_lo_ve_el_coach: string;
  siguiente_paso: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/u;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/u;

/**
 * Resuelve el microciclo que contiene `fecha` en el plan del atleta,
 * comprobando ANTES que el atleta es de este coach.
 *
 * Dos pasos a propósito en vez de un filtro anidado profundo de PostgREST
 * (`mesocycles.periodizations.athletes.coach_id`): la comprobación de
 * propiedad queda en una query propia, evidente y fácil de testear, en vez de
 * escondida en una cadena de embeds que un refactor puede romper en silencio.
 */
async function resolveMicrocycle(
  supabase: McpSupabase,
  coachId: string,
  athleteId: string,
  fecha: string,
): Promise<{ id: string; week_start: string } | McpToolError> {
  const { data: athlete, error: aErr } = await supabase
    .from("athletes")
    .select("id")
    .eq("id", athleteId)
    .eq("coach_id", coachId)
    .maybeSingle();
  if (aErr) return dbError(aErr, "propose_assignment (atleta)");
  if (!athlete) {
    return toolError(
      "no_encontrado",
      `No hay ningún atleta ${athleteId} en el roster de este coach.`,
      "Llama a list_athletes para obtener ids válidos.",
    );
  }

  const { data, error } = await supabase
    .from("periodizations")
    .select("id, mesocycles ( id, microcycles ( id, week_start ) )")
    .eq("athlete_id", athleteId)
    .lte("start_date", fecha)
    .gte("end_date", fecha)
    .limit(1)
    .maybeSingle();

  if (error) return dbError(error, "propose_assignment (plan)");
  if (!data) {
    return toolError(
      "no_encontrado",
      `El atleta no tiene ninguna periodización que cubra el ${fecha}.`,
      "Consulta get_plan_state para ver el rango de fechas del plan.",
    );
  }

  const mesocycles = (data.mesocycles ?? []) as unknown as Array<{
    microcycles: Array<{ id: string; week_start: string }>;
  }>;
  for (const meso of mesocycles) {
    for (const micro of meso.microcycles ?? []) {
      if (isInWeek(fecha, micro.week_start)) return micro;
    }
  }

  return toolError(
    "no_encontrado",
    `No hay ningún microciclo (semana) que contenga el ${fecha} dentro del plan.`,
    "El plan cubre esa fecha pero le falta la semana. Avisa al coach en vez de inventar la propuesta.",
  );
}

/**
 * Construye el par `proposed_workout_structure` / `proposed_workout_meta` del
 * formato PLANO que espera `create_workout_and_assign`.
 *
 * La duración: se intenta medir de la propia notación con el parser real; si
 * el entreno va en METROS (natación) el parser no da segundos y hace falta
 * `duracion_min`, porque `blocks[].duration_s` es obligatorio en la RPC.
 */
function buildProposedWorkout(
  params: ProposeAssignmentParams,
): { structure: Json; meta: Json } | McpToolError {
  const disciplina = params.disciplina;
  const zona = params.zona;
  if (!disciplina || !zona) {
    return toolError(
      "entrada_invalida",
      "Con descripcion_libre hacen falta `disciplina` y `zona`.",
      "La RPC que materializa la propuesta resuelve la celda del catálogo por esos dos códigos.",
    );
  }

  const parsed = parseWorkoutDescription(params.descripcion_libre!, disciplina);
  const carga = parsed.structure
    ? summarizeWorkload(parsed.structure)
    : { total_distance_m: 0, total_duration_s: 0, total_reps: 0 };

  const duracionS =
    params.duracion_min != null && params.duracion_min > 0
      ? Math.round(params.duracion_min * 60)
      : carga.total_duration_s;

  if (!duracionS || duracionS <= 0) {
    return toolError(
      "entrada_invalida",
      "No se puede deducir la duración de esa descripción; pasa `duracion_min`.",
      "Los entrenos por distancia (natación) no llevan tiempo en la notación: la duración estimada la pones tú.",
    );
  }

  const structure = {
    name: null,
    description: params.descripcion_libre,
    total_duration_s: duracionS,
    blocks: [
      {
        duration_s: duracionS,
        zone_code: zona,
        discipline_code: disciplina,
        repeats: null,
        notes: params.descripcion_libre,
      },
    ],
  };

  const meta = {
    discipline_code: disciplina,
    primary_zone: zona,
    level_n: params.nivel ?? 5,
    objective_code: params.objetivo ?? "mantenimiento",
    total_duration_s: duracionS,
    name: null,
  };

  return { structure: structure as unknown as Json, meta: meta as unknown as Json };
}

export async function proposeAssignment(
  supabase: McpSupabase,
  coachId: string,
  params: ProposeAssignmentParams,
): Promise<ProposeAssignmentResult | McpToolError> {
  /* --- Validación de entrada -------------------------------------------- */
  if (!ISO_DATE_RE.test(params.fecha)) {
    return toolError("entrada_invalida", "`fecha` debe tener formato YYYY-MM-DD.");
  }
  if (params.hora && !HHMM_RE.test(params.hora)) {
    return toolError("entrada_invalida", "`hora` debe tener formato HH:MM (24h).");
  }
  const tieneWorkout = params.workout_id != null;
  const tieneTexto =
    typeof params.descripcion_libre === "string" &&
    params.descripcion_libre.trim() !== "";
  if (tieneWorkout === tieneTexto) {
    return toolError(
      "entrada_invalida",
      "Pasa EXACTAMENTE uno: workout_id (peldaño del catálogo) o descripcion_libre.",
    );
  }
  if (!params.nota?.trim()) {
    return toolError(
      "entrada_invalida",
      "`nota` es obligatoria: es lo que lee el coach para decidir si acepta.",
    );
  }

  /* --- Propiedad + microciclo ------------------------------------------- */
  const micro = await resolveMicrocycle(
    supabase,
    coachId,
    params.athlete_id,
    params.fecha,
  );
  if ("error" in micro) return micro;

  /* --- El workout del catálogo existe ----------------------------------- */
  if (tieneWorkout) {
    const { data: w, error } = await supabase
      .from("workouts")
      .select("id")
      .eq("id", params.workout_id!)
      .maybeSingle();
    if (error) return dbError(error, "propose_assignment (workout)");
    if (!w) {
      return toolError(
        "no_encontrado",
        `El workout ${params.workout_id} no existe en el catálogo.`,
        "Búscalo con search_catalog; el catálogo es global, no por atleta.",
      );
    }
  }

  /* --- Payload ----------------------------------------------------------- */
  let proposed: { structure: Json; meta: Json } | null = null;
  if (tieneTexto) {
    const built = buildProposedWorkout(params);
    if ("error" in built) return built;
    proposed = built;
  }

  const insertPayload = {
    // La identidad SIEMPRE es la del coach configurado en el entorno; nunca
    // viaja en la petición, así que un cliente MCP no puede suplantar a nadie.
    user_id: coachId,
    microcycle_id: micro.id,
    scheduled_date: params.fecha,
    scheduled_time: params.hora ?? null,
    workout_id: tieneWorkout ? params.workout_id! : null,
    proposed_workout_structure: proposed?.structure ?? null,
    proposed_workout_meta: proposed?.meta ?? null,
    rationale: params.nota.trim(),
    batch_id: params.batch_id ?? null,
    // Explícito aunque la columna tenga default: que se lea en el diff que
    // esta tool solo puede crear propuestas PENDIENTES.
    status: "pending" as const,
  };

  const { data: inserted, error: insErr } = await supabase
    .from("ai_workout_proposals")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insErr || !inserted) {
    return dbError(insErr, "propose_assignment (insert)");
  }

  return {
    proposal_id: inserted.id,
    estado: "pending",
    microcycle_id: micro.id,
    semana_inicio: micro.week_start,
    fecha: params.fecha,
    tipo: tieneWorkout ? "catalogo" : "descripcion_libre",
    workout_id: tieneWorkout ? params.workout_id! : null,
    donde_lo_ve_el_coach:
      "En la temporada del atleta (/athletes/[id]/temporada), en «Propuestas de IA pendientes» encima del mapa, y en el hilo del copiloto.",
    siguiente_paso:
      "La propuesta NO está en el calendario. Solo se materializa si el coach la acepta; puede editarla o rechazarla.",
  };
}
