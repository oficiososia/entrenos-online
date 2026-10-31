"use server";

/**
 * F5 — Acciones de servidor para la migración retroactiva de familias.
 *
 * `confirmFamilyMigration`: persiste una familia candidata confirmada por el coach.
 *   Escribe workout_families, vincula family_id en cada bloque miembro y
 *   establece level_locked = true (preserva trabajo previo del coach).
 *
 * `proposeFamilyMigration`: carga los bloques sin familia de una disciplina y
 *   devuelve las familias candidatas para que la UI las muestre al coach.
 *
 * Convenciones del repo:
 *   - auth vía requireCoach (lanza si no autenticado)
 *   - revalidatePath + updateTag para bust de caché
 *   - No escribe a la DB remota en el sentido de migraciones SQL — solo DML vía
 *     el cliente RLS del coach
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  clusterBlocksIntoFamilies,
  type BlockForClustering,
  type ClusteringResult,
} from "@/lib/library/cluster-blocks-into-families";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Cache bust                                                                  */
/* -------------------------------------------------------------------------- */

function bustCache(userId: string) {
  updateTag(`library:blocks:${userId}`);
  revalidatePath("/library", "page");
}

/* -------------------------------------------------------------------------- */
/* confirmFamilyMigration                                                      */
/* -------------------------------------------------------------------------- */

const confirmFamilySchema = z.object({
  /** Coordenada de la familia. */
  discipline_id: z.number().int().positive(),
  zone_id: z.number().int().positive(),
  objective_id: z.number().int().positive(),
  /** ID del bloque que se usará como canónico (N10 o el más alto). */
  canonical_block_id: z.number().int().positive(),
  /**
   * IDs de los bloques miembro (incluido el canónico).
   * Todos recibirán family_id + level_locked = true.
   */
  member_block_ids: z.array(z.number().int().positive()).min(1).max(10),
});

export type ConfirmFamilyMigrationInput = z.input<typeof confirmFamilySchema>;

export interface ConfirmFamilyMigrationData {
  /** UUID de la workout_family creada o encontrada. */
  family_id: string;
  /** Número de bloques vinculados. */
  blocks_linked: number;
}

/**
 * Persiste una familia candidata confirmada por el coach.
 *
 * Lo que escribe:
 *   1. INSERT en `workout_families` (o UPSERT si la coordenada ya tiene familia):
 *      discipline_id, zone_id, objective_id, owner_user_id, canonical_block_id.
 *   2. UPDATE en `workout_blocks` para cada miembro: family_id = <uuid>,
 *      level_locked = true, derived_from_canonical_at = now().
 *
 * Los bloques ambiguos/singleton que el coach NO incluyó en `member_block_ids`
 * quedan sin family_id (family_id = NULL) — listos para revisión manual posterior.
 */
export async function confirmFamilyMigration(
  input: ConfirmFamilyMigrationInput,
): Promise<ActionResult<ConfirmFamilyMigrationData>> {
  const user = await requireCoach();
  const parsed = confirmFamilySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos de migración no válidos.",
    };
  }
  const {
    discipline_id,
    zone_id,
    objective_id,
    canonical_block_id,
    member_block_ids,
  } = parsed.data;

  const supabase = await createClient();

  // 1. Crear o resolver la familia para esta coordenada.
  //    UPSERT por (discipline_id, zone_id, objective_id, owner_user_id).
  const { data: familyRow, error: familyErr } = await supabase
    .from("workout_families")
    .upsert(
      {
        discipline_id,
        zone_id,
        objective_id,
        owner_user_id: user.id,
        canonical_block_id,
      },
      { onConflict: "discipline_id,zone_id,objective_id,owner_user_id" },
    )
    .select("id")
    .single();

  if (familyErr || !familyRow) {
    return {
      ok: false,
      error: familyErr?.message ?? "No se pudo crear la familia.",
    };
  }

  const family_id = familyRow.id as string;

  // 2. Vincular cada bloque miembro: family_id + level_locked + derived_from_canonical_at.
  const now = new Date().toISOString();
  let linked = 0;
  for (const blockId of member_block_ids) {
    const { error: linkErr } = await supabase
      .from("workout_blocks")
      .update({
        family_id,
        level_locked: true,
        derived_from_canonical_at: now,
      })
      .eq("id", blockId)
      .eq("owner_user_id", user.id); // RLS: solo bloques propios

    if (!linkErr) linked++;
  }

  if (linked === 0) {
    return { ok: false, error: "No se pudo vincular ningún bloque a la familia." };
  }

  bustCache(user.id);

  return {
    ok: true,
    data: { family_id, blocks_linked: linked },
  };
}

/* -------------------------------------------------------------------------- */
/* proposeFamilyMigration                                                      */
/* -------------------------------------------------------------------------- */

const proposeSchema = z.object({
  /** Código de disciplina a analizar ("natacion" | "ciclismo" | "carrera"). */
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
});

export type ProposeFamilyMigrationInput = z.input<typeof proposeSchema>;

/**
 * Carga los bloques sin familia de una disciplina y devuelve las familias
 * candidatas propuestas por el algoritmo de clustering.
 *
 * Solo lee datos (no escribe). El coach ve el resultado en la UI y confirma
 * las familias que acepta vía `confirmFamilyMigration`.
 */
export async function proposeFamilyMigration(
  input: ProposeFamilyMigrationInput,
): Promise<ActionResult<ClusteringResult>> {
  await requireCoach();
  const parsed = proposeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Disciplina no válida." };
  }

  const supabase = await createClient();

  // Cargar todos los bloques de la disciplina (con y sin familia, para contar
  // los ya asignados) junto con sus tags.
  const { data: discRow, error: discErr } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", parsed.data.discipline_code)
    .single();

  if (discErr || !discRow) {
    return { ok: false, error: "Disciplina no encontrada." };
  }

  const disciplineId = (discRow as { id: number }).id;

  // 1. Bloques de la disciplina.
  const { data: rawBlocks, error: blocksErr } = await supabase
    .from("workout_blocks")
    .select(
      "id, discipline_id, zone_id, objective_id, family_id, name, structure, level_locked, athlete_levels!inner(n)",
    )
    .eq("discipline_id", disciplineId)
    .not("owner_user_id", "is", null); // solo bloques del coach (excluye seed)

  if (blocksErr) {
    return { ok: false, error: blocksErr.message };
  }

  const blocks = rawBlocks ?? [];
  if (blocks.length === 0) {
    return {
      ok: true,
      data: {
        families: [],
        already_assigned_count: 0,
        singleton_count: 0,
        conflict_count: 0,
        ambiguous_count: 0,
        ready_count: 0,
      },
    };
  }

  const blockIds = blocks.map((b: { id: number }) => b.id);

  // 2. Tags de esos bloques (query plana para evitar inner-join silencioso).
  const { data: tagRows } = await supabase
    .from("workout_tag_assignments")
    .select("block_id, workout_tags(code)")
    .in("block_id", blockIds);

  const tagsByBlock = new Map<number, string[]>();
  for (const row of (tagRows ?? []) as Array<{
    block_id: number;
    workout_tags: { code: string } | { code: string }[] | null;
  }>) {
    if (!row.workout_tags) continue;
    const tagsArr = Array.isArray(row.workout_tags)
      ? row.workout_tags
      : [row.workout_tags];
    const existing = tagsByBlock.get(row.block_id) ?? [];
    for (const t of tagsArr) {
      if (t?.code) existing.push(t.code);
    }
    tagsByBlock.set(row.block_id, existing);
  }

  // 3. Mapear a BlockForClustering.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clusterInput: BlockForClustering[] = blocks.map((b: any) => {
    const level = Array.isArray(b.athlete_levels) ? b.athlete_levels[0] : b.athlete_levels;
    return {
      id: b.id as number,
      discipline_id: b.discipline_id as number,
      zone_id: b.zone_id as number,
      objective_id: b.objective_id as number,
      level_n: (level?.n as number) ?? 0,
      name: (b.name as string | null) ?? null,
      structure: b.structure ?? null,
      tag_codes: tagsByBlock.get(b.id) ?? [],
      family_id: (b.family_id as string | null) ?? null,
    };
  });

  // 4. Ejecutar clustering (puro, sin DB).
  const result = clusterBlocksIntoFamilies(clusterInput);

  return { ok: true, data: result };
}
