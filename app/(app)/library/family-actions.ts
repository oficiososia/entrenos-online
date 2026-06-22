"use server"

/**
 * Server actions para guardar una familia de entrenos propuesta por la IA.
 *
 * Una "familia" agrupa 10 niveles de un mismo entreno canónico (N10).
 *
 * Flujo de uso (Opción A — la IA diseña los 10 niveles):
 * 1. La IA propone los 10 niveles (N1..N10) via la tool `propose_family`.
 * 2. El frontend muestra esos niveles en un modal, editables.
 * 3. Si el coach acepta (con o sin ediciones), llama `saveFamilyFromProposal`
 *    para persistir la familia completa en el catálogo.
 */

import { requireUser } from "@/lib/auth"
import { setCatalogLadder } from "@/app/(app)/library/catalog-cell-actions"

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

type DisciplineCode = "natacion" | "ciclismo" | "carrera"

export interface SaveFamilyFromProposalInput {
  name: string
  discipline_code: DisciplineCode
  zone_code: string
  objective_code: string
  levels: Array<{
    level_n: number
    /** Textos de los peldaños para este nivel. */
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
/* saveFamilyFromProposal                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Persiste una familia completa reutilizando `setCatalogLadder`.
 *
 * Estrategia:
 * - Primero guarda el nivel N10 via `setCatalogLadder({ level_n: 10, ... })`.
 *   Esto crea el bloque N10, la familia y dispara la propagación automática a
 *   N1–N9 (vía `handleCanonicalSave` + `propagateFamily` internamente).
 * - Luego, para cada nivel N=1..9 presente en `input.levels`, aplica un
 *   override via `setCatalogLadder({ level_n: N, ... })`. Como en Opción A la IA
 *   diseña los 10 niveles, se persisten TODOS los niveles 1..9 recibidos como
 *   override (el coach los revisó y confirmó en el modal); así la familia queda
 *   con los niveles diseñados por la IA, no con los de la propagación genérica.
 *
 * Nota: `setCatalogLadder` requiere que `zone_code` y `objective_code` existan
 * en los catálogos SCAFFOLD; si no, devuelve error de validación. El frontend
 * es responsable de pasar coordenadas válidas.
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

    // 2. Aplicar overrides para N1–N9 (diseñados por la IA / editados por el coach).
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
