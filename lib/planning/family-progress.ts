/**
 * family-progress.ts
 *
 * Consulta y actualización del peldaño actual del atleta dentro de cada
 * familia de entrenos (tabla athlete_family_progress).
 *
 * La migración 20260624130000 (tabla athlete_family_progress + RPC
 * upsert_athlete_family_progress) está aplicada y reflejada en database.types.ts.
 * El tipado laxo (any) que queda abajo es solo para las filas de joins anidados
 * de Supabase (workout_blocks/athlete_levels), que se validan campo a campo con
 * fallbacks seguros.
 *
 * Jerarquía de inferencia (resolveCurrentPeldano):
 *   1. athlete_family_progress.current_level (DB explícito)
 *   2. Máximo variation_index en asignaciones de los últimos 28 días para esa familia
 *   3. athlete_discipline_levels.n de la disciplina de la familia
 *   4. Fallback final: 1 (nunca lanza)
 *
 * IMPORTANTE — separación lectura / escritura:
 *   resolveCurrentPeldano y fetchFamilyContext son SOLO LECTURA.
 *   Nunca escriben en athlete_family_progress.
 *   La única función que escribe es updateFamilyProgress (llamada explícita
 *   desde generate-week-v2 tras aceptar propuestas).
 */

/* eslint-disable @typescript-eslint/no-explicit-any --
 * El cliente recibido es genérico (SupabaseClient sin parámetro Database) y este
 * módulo lee filas de joins anidados de Supabase (workout_blocks, athlete_levels),
 * que se manejan con tipado laxo y fallbacks seguros campo a campo. */

import type { SupabaseClient } from "@supabase/supabase-js"

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export interface FamilyContext {
  /** Map de family_id (UUID) → current_level (1-10) para el atleta */
  progressByFamily: Map<string, number>
}

// ---------------------------------------------------------------------------
// resolveCurrentPeldano
// ---------------------------------------------------------------------------

/**
 * Retorna el peldaño actual del atleta en una familia específica (1-10).
 *
 * Solo INFIERE — nunca escribe en athlete_family_progress.
 *
 * Jerarquía:
 *   1. Registro explícito en athlete_family_progress
 *   2. Máximo variation_index de asignaciones de los últimos 28 días donde
 *      workout_block.family_id = familyId (filtrado en TypeScript, no anidado PostgREST)
 *   3. Nivel base del atleta (athlete_discipline_levels.n de la disciplina
 *      de la familia)
 *   4. Fallback final: 1
 *
 * Nunca lanza.
 */
export async function resolveCurrentPeldano(
  athleteId: string,
  familyId: string,
  supabase: SupabaseClient,
): Promise<number> {
  // 1. Consulta explícita en athlete_family_progress
  const { data: existing } = await (supabase as any)
    .from("athlete_family_progress")
    .select("current_level")
    .eq("athlete_id", athleteId)
    .eq("family_id", familyId)
    .maybeSingle()

  if (existing?.current_level != null) {
    return existing.current_level as number
  }

  // 2. Inferir del máximo variation_index en asignaciones de los últimos 28 días
  const since = new Date()
  since.setDate(since.getDate() - 28)
  const sinceIso = since.toISOString().slice(0, 10) // YYYY-MM-DD

  const inferredLevel = await inferFromAssignments(athleteId, familyId, sinceIso, supabase)

  if (inferredLevel !== null) {
    return inferredLevel
  }

  // 3. Nivel base del atleta en la disciplina de la familia
  const baseLevel = await inferFromDisciplineLevel(athleteId, familyId, supabase)

  if (baseLevel !== null) {
    return baseLevel
  }

  // 4. Fallback final — sin persistencia
  return 1
}

// ---------------------------------------------------------------------------
// Helpers internos
// ---------------------------------------------------------------------------

/**
 * Busca el máximo variation_index de workouts asignados a este atleta
 * en los últimos 28 días que pertenezcan a la familia indicada.
 *
 * Estrategia en 3 pasos separados para evitar joins anidados complejos:
 *   1. periodizations → mesocycles → microcycles del atleta
 *   2. workout_assignments recientes de esos microciclos
 *   3. workouts + workout_blocks: fetch en TypeScript, filtrar por familyId
 *      (NO se usa filtro anidado PostgREST — es poco fiable con !inner y
 *      puede devolver el máximo de CUALQUIER familia si el filtro no se aplica)
 *
 * Cadena de joins verificada en migrations:
 *   workout_assignments.microcycle_id → microcycles.mesocycle_id
 *   → mesocycles.periodization_id → periodizations.athlete_id
 *   workout_assignments.workout_id → workouts.id (variation_index en workouts)
 *   workouts.block_id → workout_blocks.id (family_id en workout_blocks)
 */
async function inferFromAssignments(
  athleteId: string,
  familyId: string,
  since: string,
  supabase: SupabaseClient,
): Promise<number | null> {
  // Paso 1: obtener los microciclos del atleta (vía cadena periodization → mesocycle → microcycle)
  const { data: periodizations } = await supabase
    .from("periodizations")
    .select("id")
    .eq("athlete_id", athleteId)

  if (!periodizations?.length) return null
  const periodizationIds = periodizations.map((p: any) => p.id)

  const { data: mesocycles } = await supabase
    .from("mesocycles")
    .select("id")
    .in("periodization_id", periodizationIds)

  if (!mesocycles?.length) return null
  const mesocycleIds = mesocycles.map((m: any) => m.id)

  const { data: microcycles } = await supabase
    .from("microcycles")
    .select("id")
    .in("mesocycle_id", mesocycleIds)

  if (!microcycles?.length) return null
  const microcycleIds = microcycles.map((m: any) => m.id)

  // Paso 2: workout_assignments de esos microciclos en el periodo reciente
  const { data: assignments } = await supabase
    .from("workout_assignments")
    .select("workout_id")
    .in("microcycle_id", microcycleIds)
    .gte("scheduled_date", since)
    .not("workout_id", "is", null)

  if (!assignments?.length) return null
  const workoutIds = [...new Set(assignments.map((a: any) => a.workout_id).filter(Boolean))]

  // Paso 3: de esos workouts, obtener variation_index + family_id del block.
  // Se trae todo sin filtro de familia y se filtra en TypeScript (bug 4 fix).
  // workout_blocks se relaciona con workouts via workouts.block_id = workout_blocks.id.
  const { data: workouts } = await supabase
    .from("workouts")
    .select(`
      id,
      variation_index,
      workout_blocks ( family_id )
    `)
    .in("id", workoutIds)

  if (!workouts?.length) return null

  let maxVariation: number | null = null
  for (const w of workouts as any[]) {
    // workout_blocks puede ser array (join 1:many) o un objeto — manejar ambos
    const blocks: any[] = Array.isArray(w.workout_blocks)
      ? w.workout_blocks
      : w.workout_blocks != null
        ? [w.workout_blocks]
        : []

    // Filtrar en TypeScript: solo contar este workout si pertenece a la familia pedida
    const belongsToFamily = blocks.some((b: any) => b.family_id === familyId)
    if (!belongsToFamily) continue

    const vi = (w as any).variation_index
    if (typeof vi === "number" && (maxVariation === null || vi > maxVariation)) {
      maxVariation = vi
    }
  }

  return maxVariation
}

/**
 * Obtiene el nivel base del atleta (athlete_discipline_levels.n)
 * a partir de la disciplina de la familia.
 */
async function inferFromDisciplineLevel(
  athleteId: string,
  familyId: string,
  supabase: SupabaseClient,
): Promise<number | null> {
  // Primero obtenemos la disciplina de la familia
  const { data: family } = await supabase
    .from("workout_families")
    .select("discipline_id")
    .eq("id", familyId)
    .maybeSingle()

  if (!family?.discipline_id) return null

  // Luego el nivel del atleta en esa disciplina
  const { data: levelRow } = await supabase
    .from("athlete_discipline_levels")
    .select(`
      level_id,
      athlete_levels!inner ( n )
    `)
    .eq("athlete_id", athleteId)
    .eq("discipline_id", family.discipline_id)
    .maybeSingle()

  const n = (levelRow as any)?.athlete_levels?.n
  return typeof n === "number" ? n : null
}

// ---------------------------------------------------------------------------
// fetchFamilyContext
// ---------------------------------------------------------------------------

/**
 * Carga batch el contexto de familias para un atleta.
 * Una sola query para todas las familias (no N+1).
 *
 * SOLO LECTURA — nunca escribe en athlete_family_progress.
 * Para familias sin registro explícito infiere en memoria sin persistir.
 */
export async function fetchFamilyContext(
  athleteId: string,
  familyIds: string[],
  supabase: SupabaseClient,
): Promise<FamilyContext> {
  if (familyIds.length === 0) {
    return { progressByFamily: new Map() }
  }

  const { data } = await (supabase as any)
    .from("athlete_family_progress")
    .select("family_id, current_level")
    .eq("athlete_id", athleteId)
    .in("family_id", familyIds)

  const progressByFamily = new Map<string, number>()

  for (const row of data ?? []) {
    if (row.family_id && row.current_level != null) {
      progressByFamily.set(row.family_id as string, row.current_level as number)
    }
  }

  // Para familias sin registro, inferir en memoria (sin escribir en DB)
  const missingFamilies = familyIds.filter((id) => !progressByFamily.has(id))
  if (missingFamilies.length > 0) {
    const inferencePromises = missingFamilies.map(async (fid) => {
      const level = await resolveCurrentPeldano(athleteId, fid, supabase)
      progressByFamily.set(fid, level)
    })
    await Promise.all(inferencePromises)
  }

  return { progressByFamily }
}

// ---------------------------------------------------------------------------
// updateFamilyProgress
// ---------------------------------------------------------------------------

/**
 * Actualiza el progreso del atleta en las familias donde hubo avance.
 * Solo llamado desde generate-week-v2 cuando persist=true.
 * NO llamado desde propose_microcycle_plan (modo propuesta).
 *
 * Este es el ÚNICO punto de escritura en athlete_family_progress.
 */
export async function updateFamilyProgress(
  athleteId: string,
  advances: Array<{ familyId: string; newLevel: number; microcycleId: string }>,
  supabase: SupabaseClient,
): Promise<void> {
  if (advances.length === 0) return

  await Promise.all(
    advances.map(({ familyId, newLevel, microcycleId }) => {
      const clampedLevel = Math.max(1, Math.min(10, newLevel))
      return (supabase as any).rpc("upsert_athlete_family_progress", {
        p_athlete_id: athleteId,
        p_family_id: familyId,
        p_new_level: clampedLevel,
        p_inferred: false,
        p_microcycle_id: microcycleId,
      })
    }),
  )
}
