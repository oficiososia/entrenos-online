/**
 * Helper server-only: resuelve (o crea) la workout_families para una
 * coordenada (discipline × zone × objective × owner) y vincula el bloque
 * N10 como canonical_block_id.
 *
 * La scaling_rule NO se sobreescribe aquí — si ya existe en la familia se
 * conserva; si no existe la dejamos NULL. OJO: sin regla calibrada, la
 * propagación (`propagateFamily`) NO deriva niveles automáticamente — aborta
 * con `code: "no_scaling_rule"` en lugar de caer a `defaultScalingRule` en
 * runtime (contención cca4ad9, ver propagate-family.ts), salvo que se acepte
 * una propuesta explícita revisable (F6, family-scaling-rule-pane.tsx).
 *
 * NO aplicar a DB remota — solo build/typecheck (F3).
 */

import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/database.types"

type Db = SupabaseClient<Database>

export interface ResolveFamilyParams {
  disciplineId: number
  zoneId: number
  objectiveId: number
  ownerUserId: string
  canonicalBlockId: number
}

export type ResolveFamilyResult =
  | { ok: true; familyId: string }
  | { ok: false; error: string }

/**
 * Upsert de la fila `workout_families` para la coordenada dada.
 *
 * La UNIQUE constraint es (discipline_id, zone_id, objective_id, owner_user_id).
 * En conflicto solo actualiza canonical_block_id y updated_at.
 * La scaling_rule se deja intacta (no se sobreescribe en el upsert).
 */
export async function resolveOrCreateFamily(
  supabase: Db,
  params: ResolveFamilyParams,
): Promise<ResolveFamilyResult> {
  const { disciplineId, zoneId, objectiveId, ownerUserId, canonicalBlockId } = params

  // Intentar leer la familia existente primero para poder hacer un UPDATE parcial
  // (evitar pisar scaling_rule con el upsert completo).
  const { data: existing } = await supabase
    .from("workout_families")
    .select("id")
    .eq("discipline_id", disciplineId)
    .eq("zone_id", zoneId)
    .eq("objective_id", objectiveId)
    .eq("owner_user_id", ownerUserId)
    .maybeSingle()

  let familyId: string

  if (existing) {
    // Familia ya existe: solo actualizar canonical_block_id y updated_at.
    // Esto NO toca scaling_rule ni name ni notes.
    const { error: updateErr } = await supabase
      .from("workout_families")
      .update({
        canonical_block_id: canonicalBlockId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)

    if (updateErr) {
      return {
        ok: false,
        error: `No se pudo actualizar la familia: ${updateErr.message}`,
      }
    }
    familyId = existing.id
  } else {
    // Familia nueva: insertar con los datos mínimos.
    const { data: created, error: insertErr } = await supabase
      .from("workout_families")
      .insert({
        discipline_id: disciplineId,
        zone_id: zoneId,
        objective_id: objectiveId,
        owner_user_id: ownerUserId,
        canonical_block_id: canonicalBlockId,
      })
      .select("id")
      .single()

    if (insertErr || !created) {
      return {
        ok: false,
        error: `No se pudo crear la familia: ${insertErr?.message ?? "sin datos"}`,
      }
    }
    familyId = created.id
  }

  // Vincular family_id al bloque canónico (por si ya existe y no lo tenía aún).
  const { error: blockErr } = await supabase
    .from("workout_blocks")
    .update({ family_id: familyId })
    .eq("id", canonicalBlockId)

  if (blockErr) {
    return {
      ok: false,
      error: `No se pudo vincular family_id al bloque canónico: ${blockErr.message}`,
    }
  }

  return { ok: true, familyId }
}
