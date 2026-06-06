/**
 * Cache de variaciones de workout_blocks.
 *
 * Genera las (8 niveles × N semanas) variaciones de un block y las persiste
 * en `workout_variations` para acceso rápido sin recomputar en cada petición.
 *
 * Este módulo tiene "server-only": usa el cliente Supabase de servidor.
 * NO importar desde componentes de cliente.
 */

import "server-only"

import { createClient } from "@/lib/supabase/server"
import { resolveBlockFor, type BlockToResolve, type ProgressionRules } from "@/lib/library/block-resolver"
import { summarizeWorkload, type WorkloadSummary } from "@/lib/workouts/progression"
import { isValidStructure } from "@/lib/workouts/structure"
import type { Json } from "@/lib/database.types"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export interface GenerateVariationsResult {
  /** Número de filas insertadas / actualizadas (upserted). */
  generated: number
  /** blockId procesado. */
  blockId: number
  /** Total de niveles × semanas combinados. */
  combinations: number
}

/* -------------------------------------------------------------------------- */
/* Función principal                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Genera las variaciones de un block para todos los niveles (1..10) y todas
 * las semanas del mesociclo definido en `progression_rules.weeks`.
 *
 * Si el block no tiene `progression_rules`, sigue generando las variaciones
 * pero todas con la misma estructura (sin cambios por nivel/semana), de modo
 * que la tabla siempre tiene entradas para referencias rápidas.
 *
 * Usa upsert (ON CONFLICT DO UPDATE) para que llamadas repetidas sean
 * idempotentes y reflejen los últimos rules guardados.
 *
 * @param blockId - ID del block a procesar.
 * @returns Resultado con el conteo de filas generadas.
 */
export async function generateAllVariations(
  blockId: number,
): Promise<GenerateVariationsResult> {
  const supabase = await createClient()

  // 1. Leer el block con su estructura y reglas
  const { data: block, error: blockError } = await supabase
    .from("workout_blocks")
    .select("id, structure, progression_rules")
    .eq("id", blockId)
    .single()

  if (blockError || !block) {
    throw new Error(
      `variation-cache: no se encontró el block ${blockId}: ${blockError?.message ?? "sin datos"}`,
    )
  }

  const rules = block.progression_rules as ProgressionRules | null
  const weeks = rules?.weeks ?? 4

  const blockToResolve: BlockToResolve = {
    id: block.id,
    structure: block.structure as Json | null,
    progression_rules: rules,
  }

  // 2. Generar todas las combinaciones
  const rows: Array<{
    block_id: number
    level_n: number
    week_in_meso: number
    structure: Json
    computed_volume_meters: number | null
    computed_duration_seconds: number | null
    computed_at: string
  }> = []

  const now = new Date().toISOString()

  for (let levelN = 1; levelN <= 10; levelN++) {
    for (let week = 1; week <= weeks; week++) {
      const resolved = resolveBlockFor(blockToResolve, levelN, week)

      // Calcular métricas de volumen si la estructura es válida
      let volumeMeters: number | null = null
      let durationSeconds: number | null = null

      if (resolved.structure !== null) {
        const ws = resolved.structure
        if (
          typeof ws === "object" &&
          ws !== null &&
          !Array.isArray(ws) &&
          isValidStructure(ws as unknown)
        ) {
          const summary: WorkloadSummary = summarizeWorkload(ws as unknown as Parameters<typeof summarizeWorkload>[0])
          if (summary.total_distance_m > 0) volumeMeters = summary.total_distance_m
          if (summary.total_duration_s > 0) durationSeconds = summary.total_duration_s
        }
      }

      rows.push({
        block_id: blockId,
        level_n: levelN,
        week_in_meso: week,
        structure: (resolved.structure ?? { version: 1, steps: [] }) as Json,
        computed_volume_meters: volumeMeters,
        computed_duration_seconds: durationSeconds,
        computed_at: now,
      })
    }
  }

  // 3. Upsert en lote
  const { error: upsertError, count } = await supabase
    .from("workout_variations")
    .upsert(rows, {
      onConflict: "block_id,level_n,week_in_meso",
      count: "exact",
    })

  if (upsertError) {
    throw new Error(
      `variation-cache: error al guardar variaciones para block ${blockId}: ${upsertError.message}`,
    )
  }

  return {
    generated: count ?? rows.length,
    blockId,
    combinations: rows.length,
  }
}

/* -------------------------------------------------------------------------- */
/* Helper: leer variación concreta (para uso en asignación de workouts)        */
/* -------------------------------------------------------------------------- */

/**
 * Lee la variación resuelta de un block para un nivel y semana dados.
 * Usa la caché si existe; si no, computa en tiempo real (sin guardar).
 *
 * Úsalo cuando asignes un workout a un atleta en una semana concreta:
 * ```ts
 * const variation = await getVariationFor(blockId, athlete.level_n, weekInMesocycle)
 * // variation.structure → árbol de pasos para esa (nivel, semana)
 * ```
 *
 * @param blockId      - ID del block.
 * @param levelN       - Nivel del atleta (1..10).
 * @param weekInMeso   - Semana dentro del mesociclo (1..N).
 */
export async function getVariationFor(
  blockId: number,
  levelN: number,
  weekInMeso: number,
) {
  const supabase = await createClient()

  // Intentar leer desde caché
  const { data: cached } = await supabase
    .from("workout_variations")
    .select("structure, computed_volume_meters, computed_duration_seconds")
    .eq("block_id", blockId)
    .eq("level_n", levelN)
    .eq("week_in_meso", weekInMeso)
    .single()

  if (cached) {
    return {
      structure: cached.structure as Json,
      volume_meters: cached.computed_volume_meters ?? undefined,
      duration_seconds: cached.computed_duration_seconds ?? undefined,
      from_cache: true,
    }
  }

  // Fallback: computar en tiempo real
  const { data: block, error } = await supabase
    .from("workout_blocks")
    .select("id, structure, progression_rules")
    .eq("id", blockId)
    .single()

  if (error || !block) {
    throw new Error(`getVariationFor: block ${blockId} no encontrado`)
  }

  const resolved = resolveBlockFor(
    {
      id: block.id,
      structure: block.structure as Json | null,
      progression_rules: block.progression_rules as ProgressionRules | null,
    },
    levelN,
    weekInMeso,
  )

  return {
    structure: resolved.structure,
    volume_meters: resolved.volume_meters,
    duration_seconds: resolved.duration_seconds,
    from_cache: false,
  }
}
