"use server"

/**
 * Server actions para la propuesta y guardado de familias de entrenos.
 *
 * Una "familia" agrupa 10 niveles de un mismo entreno canónico (N10).
 * El motor de propagación determinista deriva N1–N9 desde N10 usando
 * `resolveWithRule` + `defaultScalingRule`, igual que `propagateFamily`.
 *
 * Flujo de uso:
 * 1. La IA propone peldaños N10 (texto) via la tool `propose_family`.
 * 2. El frontend llama a `previewFamilyLevels` para mostrar los 10 niveles
 *    en el modal antes de persistir.
 * 3. Si el coach acepta (con o sin ediciones), llama `saveFamilyFromProposal`
 *    para persistir la familia completa en el catálogo.
 */

import { requireUser } from "@/lib/auth"
import { defaultScalingRule } from "@/lib/library/default-scaling-rule"
import { resolveWithRule } from "@/lib/library/block-resolver"
import { parseWorkoutDescription } from "@/lib/workouts/parser"
import { stringifyStructure } from "@/lib/workouts/stringify"
import { setCatalogLadder } from "@/app/(app)/library/catalog-cell-actions"
import type { WorkoutStructure } from "@/lib/workouts/structure"
import type { Json } from "@/lib/database.types"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

type DisciplineCode = "natacion" | "ciclismo" | "carrera"

export interface PreviewFamilyLevelsInput {
  discipline_code: DisciplineCode
  zone_code: string
  /** Textos de los peldaños del nivel canónico N10. */
  peldanos: string[]
}

export interface PreviewFamilyLevelsOutput {
  ok: true
  levels: Array<{
    level_n: number
    /** Textos de los peldaños para este nivel (mismo orden que el input). */
    peldanos: string[]
  }>
}

export interface SaveFamilyFromProposalInput {
  name: string
  discipline_code: DisciplineCode
  zone_code: string
  objective_code: string
  levels: Array<{
    level_n: number
    /** Textos de los peldaños para este nivel (mismo orden que el N10). */
    peldanos: string[]
  }>
}

export interface SaveFamilyFromProposalOutput {
  ok: true
  /** UUID de la familia creada (del resultado de setCatalogLadder en N10). */
  family_id: string | null
  /** Número total de niveles escritos (1 N10 + overrides de N1-N9). */
  levels_written: number
}

/* -------------------------------------------------------------------------- */
/* previewFamilyLevels                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Genera la previsualización de los 10 niveles de una familia SIN persistir.
 *
 * Replica el cómputo de `propagateFamily` (sin DB):
 * - Parsea cada peldaño N10 → estructura.
 * - Resuelve `defaultScalingRule(zone_code)` (sin metodología ni fase: defaults).
 * - Para cada nivel N=1..10 y cada peldaño: `resolveWithRule(structure, N, 1, rule)`
 *   → `stringifyStructure` → texto del nivel N.
 * - N10 devuelve los textos originales (resolveWithRule sobre sí mismo con la regla).
 *
 * Comportamiento defensivo:
 * - Si un peldaño no parsea correctamente, usa el texto original para TODOS
 *   los niveles de ese peldaño (sin propagar escala).
 * - Nunca lanza: cualquier error devuelve `{ ok: false, error }`.
 */
export async function previewFamilyLevels(
  input: PreviewFamilyLevelsInput,
): Promise<PreviewFamilyLevelsOutput | { ok: false; error: string }> {
  try {
    const { discipline_code, zone_code, peldanos } = input

    if (!peldanos || peldanos.length === 0) {
      return { ok: false, error: "Se requiere al menos un peldaño." }
    }

    // Resolver la regla de escalado determinista (sin metodología ni fase)
    const rule = defaultScalingRule(zone_code, null, null)

    // Parsear cada peldaño N10 → estructura (defensivo: fallo → texto original)
    const parsedPeldanos = peldanos.map((text) => {
      try {
        const result = parseWorkoutDescription(text, discipline_code)
        return {
          text,
          structure: result.ok && result.structure ? result.structure : null,
        }
      } catch {
        return { text, structure: null }
      }
    })

    // Para cada nivel N=1..10, resolver cada peldaño
    const levels = Array.from({ length: 10 }, (_, i) => {
      const level_n = i + 1

      const levelPeldanos = parsedPeldanos.map(({ text, structure }) => {
        // Si no parseó: devolver texto original para este nivel
        if (!structure) return text

        try {
          const resolved = resolveWithRule(
            structure as unknown as Json,
            level_n,
            1, // weekInMeso=1 (preview neutro, sin semana de descarga)
            rule,
          )

          // Si resolveWithRule devuelve estructura válida, stringificar
          if (resolved.structure && typeof resolved.structure === "object") {
            const ws = resolved.structure as unknown as WorkoutStructure
            if (ws.version === 1 && Array.isArray(ws.steps)) {
              return stringifyStructure(ws, discipline_code)
            }
          }

          // Sin estructura válida: texto original
          return text
        } catch {
          return text
        }
      })

      return { level_n, peldanos: levelPeldanos }
    })

    return { ok: true, levels }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `Error generando previsualización: ${msg}` }
  }
}

/* -------------------------------------------------------------------------- */
/* saveFamilyFromProposal                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Persiste una familia completa reutilizando `setCatalogLadder`.
 *
 * Estrategia de overrides (decisión v1):
 * - Primero guarda el nivel N10 via `setCatalogLadder({ level_n: 10, ... })`.
 *   Esto crea el bloque N10, la familia y dispara la propagación automática a
 *   N1–N9 (vía `handleCanonicalSave` + `propagateFamily` internamente).
 * - Luego, para cada nivel N=1..9 presente en `input.levels`, aplica un
 *   override via `setCatalogLadder({ level_n: N, ... })`. En v1 se aplica
 *   override a TODOS los niveles 1..9 presentes en `levels`, sin comparar
 *   contra el resultado de la propagación. Esto es conservador pero correcto:
 *   el coach ha revisado esos textos en el modal y los ha confirmado.
 *
 * Nota de implementación: `setCatalogLadder` requiere que `zone_code` y
 * `objective_code` existan en los catálogos SCAFFOLD_ZONE_CODES /
 * SCAFFOLD_OBJECTIVES; si no existen, devolverá error de validación Zod.
 * El llamador (frontend) es responsable de pasar coordenadas válidas.
 */
export async function saveFamilyFromProposal(
  input: SaveFamilyFromProposalInput,
): Promise<SaveFamilyFromProposalOutput | { ok: false; error: string }> {
  try {
    await requireUser()

    const { discipline_code, zone_code, objective_code, levels } = input

    // Encontrar el nivel N10 en el input
    const level10 = levels.find((l) => l.level_n === 10)
    if (!level10 || level10.peldanos.length === 0) {
      return { ok: false, error: "Se requiere el nivel N10 con al menos un peldaño." }
    }

    // 1. Guardar N10 → crea bloque canónico + familia + propaga N1–N9
    const n10Result = await setCatalogLadder({
      discipline_code,
      zone_code,
      objective_code,
      level_n: 10,
      peldanos: level10.peldanos.map((text, idx) => ({
        peldano: idx + 1,
        text,
      })),
    })

    if (!n10Result.ok) {
      return { ok: false, error: `Error guardando N10: ${n10Result.error}` }
    }

    const family_id = n10Result.data?.family?.family_id ?? null
    let levels_written = 1 // N10 cuenta como 1

    // 2. Aplicar overrides para N1–N9 presentes en `levels`
    // Decisión v1: se aplica override a TODOS los niveles 1–9 que el coach
    // incluya en `levels`, sin comparar contra la propagación automática.
    // Justificación: el coach revisó y confirmó estos textos en el modal;
    // es más seguro respetar su revisión que intentar detectar divergencias.
    const derivedLevels = levels
      .filter((l) => l.level_n >= 1 && l.level_n <= 9 && l.peldanos.length > 0)
      .sort((a, b) => a.level_n - b.level_n)

    for (const level of derivedLevels) {
      const result = await setCatalogLadder({
        discipline_code,
        zone_code,
        objective_code,
        level_n: level.level_n,
        peldanos: level.peldanos.map((text, idx) => ({
          peldano: idx + 1,
          text,
        })),
      })

      if (result.ok) {
        levels_written += 1
      }
      // Fallos parciales en overrides de niveles derivados no abortan el proceso:
      // el N10 ya fue guardado y la propagación ya ocurrió. Se continúa.
    }

    return { ok: true, family_id, levels_written }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `Error guardando familia: ${msg}` }
  }
}
