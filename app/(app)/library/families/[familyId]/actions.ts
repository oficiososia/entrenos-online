"use server";

/**
 * Server actions for the workout_families scaling rule (F6 — AI scaling rule).
 *
 * The propose→review→accept flow mirrors the per-block progression_rules flow
 * (`app/(app)/library/blocks/[blockId]/actions.ts`) but targets the FAMILY's
 * `scaling_rule` column and triggers `propagateFamily` on acceptance instead of
 * `generateAllVariations`.
 *
 * Terminal states for `workout_families.scaling_rule`:
 *   1. NULL  → deterministic default runs at propagation time (no rules stored).
 *   2. SET   → custom scaling rule; propagateFamily uses it as the effective rule.
 *
 * Pending-review state is tracked on the BLOCK that is the canonical N10 of the
 * family, using the existing `progression_proposal_source` / `progression_rules_accepted_at`
 * columns, so no new DB columns are required.  We persist the *candidate* rule in
 * `workout_families.scaling_rule` immediately (source='ai', accepted_at NULL on the
 * canonical block) and then either accept (propagate) or reject (clear).
 *
 * Actions exposed:
 *   - `requestAiFamilyScalingRule`  — calls /api/ai/propose-progression using the
 *       canonical N10 block as the representative block, stores the proposal in
 *       `workout_families.scaling_rule` and marks the canonical block's proposal
 *       columns as pending review.
 *   - `acceptFamilyScalingRule`     — accepts the stored scaling_rule (optionally
 *       replacing it with coach-edited rules), then calls propagateFamily so all
 *       10 levels regenerate from the new rule.
 *   - `rejectFamilyScalingRule`     — clears `workout_families.scaling_rule` (back to
 *       deterministic default) and clears the pending-review markers on the canonical
 *       block.
 *
 * Auth: `owner_user_id` on the family. Canonical seed families (NULL owner) are
 * read-only.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ProgressionRules } from "@/lib/library/block-resolver";
import { propagateFamily } from "@/lib/library/propagate-family";

/* -------------------------------------------------------------------------- */
/* Result types                                                                */
/* -------------------------------------------------------------------------- */

export type FamilyScalingResult =
  | { ok: true; levelsWritten: number }
  | { ok: false; error: string };

export type SimpleResult = { ok: true } | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Input schemas                                                               */
/* -------------------------------------------------------------------------- */

const familyIdSchema = z.string().uuid("family_id debe ser un UUID válido.");

const levelRuleSchema = z.object({
  base: z.number().nonnegative(),
  increment: z.number().nonnegative(),
});

// P0 fix: `mode` faltaba aquí, así que `acceptInputSchema.safeParse(input)` lo
// descartaba en silencio (un z.object sin .passthrough() elimina claves no
// declaradas) antes de persistir en `workout_families.scaling_rule` — ver
// `parsed.data` más abajo en `acceptFamilyScalingRule`. Consecuencia: incluso
// si la IA (o el coach editando) proponía `mode: "relative"`, esta acción lo
// tiraba y `resolveWithRule` (lib/library/block-resolver.ts) trataba la regla
// como "absolute". El default ausente sigue siendo "absolute" (retrocompat
// con las reglas ya calibradas); este campo solo deja pasar el valor cuando
// SÍ viene explícito.
const progressionRulesSchema = z.object({
  weeks: z.number().int().min(1).max(12),
  deload_week: z.number().int().min(1).max(12),
  deload_pct: z.number().min(0.3).max(1),
  dimension: z.enum(["reps", "duration_s", "distance_m"]),
  mode: z.enum(["relative", "absolute"]).optional(),
  by_level: z.record(z.string(), levelRuleSchema),
});

const requestInputSchema = z.object({
  familyId: familyIdSchema,
  mesoWeeks: z.number().int().min(1).max(12).optional(),
});

const acceptInputSchema = z.object({
  familyId: familyIdSchema,
  /** If provided, persists these coach-edited rules instead of the pending AI proposal. */
  rules: progressionRulesSchema.optional(),
});

const rejectInputSchema = z.object({
  familyId: familyIdSchema,
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Loads the family, checks auth, and returns the canonical block id.
 * Returns an error result if auth fails or family is not found.
 */
async function loadOwnedFamily(familyId: string) {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workout_families")
    .select(
      "id, owner_user_id, canonical_block_id, discipline_id, zone_id, scaling_rule",
    )
    .eq("id", familyId)
    .maybeSingle();

  if (error) {
    return { ok: false as const, error: "No se pudo cargar la familia." };
  }
  if (!data) {
    return { ok: false as const, error: "Familia no encontrada." };
  }
  if (data.owner_user_id === null) {
    return {
      ok: false as const,
      error: "Las familias canónicas (seed) no se pueden editar.",
    };
  }
  if (data.owner_user_id !== user.id) {
    return {
      ok: false as const,
      error: "No tienes permisos sobre esta familia.",
    };
  }
  if (!data.canonical_block_id) {
    return {
      ok: false as const,
      error:
        "La familia no tiene un bloque canónico (N10). Guarda el N10 primero.",
    };
  }

  return {
    ok: true as const,
    family: data,
    supabase,
    userId: user.id,
  };
}

function pathForFamily(familyId: string): string {
  return `/library/families/${familyId}`;
}

function pathForBlock(blockId: number): string {
  return `/library/blocks/${blockId}`;
}

/* -------------------------------------------------------------------------- */
/* requestAiFamilyScalingRule                                                   */
/* -------------------------------------------------------------------------- */

interface AiProposalResponse {
  proposed: ProgressionRules;
  rationale?: string;
  examples_used?: number;
}

/**
 * Calls /api/ai/propose-progression using the family's canonical N10 block as
 * the representative block, then stores the proposed rule in
 * `workout_families.scaling_rule`.
 *
 * Also marks the canonical block's `progression_proposal_source = 'ai'` and
 * `progression_rules_accepted_at = NULL` so the existing review-pane can signal
 * "pending review" if reused on the block detail page.
 *
 * Does NOT propagate — the coach must call `acceptFamilyScalingRule` to commit.
 */
export async function requestAiFamilyScalingRule(input: {
  familyId: string;
  mesoWeeks?: number;
}): Promise<SimpleResult> {
  const parsed = requestInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos inválidos: " + parsed.error.message };
  }
  const { familyId, mesoWeeks } = parsed.data;
  const meso = mesoWeeks ?? 4;

  const loaded = await loadOwnedFamily(familyId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const { family, supabase, userId } = loaded;
  const canonicalBlockId = family.canonical_block_id!;

  // Build absolute URL (mirrors requestAiProgressionProposal convention)
  const base =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    "http://localhost:3000";

  let aiResponse: AiProposalResponse;
  try {
    const res = await fetch(`${base}/api/ai/propose-progression`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        block_id: canonicalBlockId,
        meso_weeks: meso,
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[requestAiFamilyScalingRule] HTTP", res.status, text);
      return {
        ok: false,
        error: "La IA no pudo proponer una regla de escalado ahora mismo.",
      };
    }
    aiResponse = (await res.json()) as AiProposalResponse;
  } catch (err) {
    console.error("[requestAiFamilyScalingRule] fetch:", err);
    return { ok: false, error: "Error de red llamando a la IA." };
  }

  if (!aiResponse?.proposed) {
    return { ok: false, error: "La IA devolvió una respuesta inválida." };
  }

  // Persist the AI proposal into workout_families.scaling_rule (pending review).
  const { error: famErr } = await supabase
    .from("workout_families")
    .update({
      scaling_rule: aiResponse.proposed as unknown as Record<string, unknown>,
    })
    .eq("id", familyId);

  if (famErr) {
    console.error("[requestAiFamilyScalingRule] family update:", famErr);
    return { ok: false, error: "No se pudo guardar la propuesta en la familia." };
  }

  // Mark the canonical block as having a pending AI proposal so the existing
  // block-detail progression pane can surface the review UI. If this fails we
  // must NOT report success: the family already holds the new scaling_rule but
  // the canonical block would not reflect the pending review → desync (P1-12).
  const { error: blockErr } = await supabase
    .from("workout_blocks")
    .update({
      progression_rules: aiResponse.proposed as unknown as Record<
        string,
        unknown
      >,
      progression_proposal_source: "ai",
      progression_rules_accepted_at: null,
    })
    .eq("id", canonicalBlockId);

  if (blockErr) {
    console.error("[requestAiFamilyScalingRule] block update:", blockErr);
    return {
      ok: false,
      error: "No se pudo marcar el bloque canónico como pendiente de revisión.",
    };
  }

  updateTag(`library:blocks:${userId}`);
  revalidatePath(pathForFamily(familyId), "page");
  revalidatePath(pathForBlock(canonicalBlockId), "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* acceptFamilyScalingRule                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Accepts the current `workout_families.scaling_rule` (optionally replacing it
 * with coach-edited `rules`), then calls `propagateFamily` to re-derive all
 * N1–N9 levels from the new effective scaling rule.
 *
 * If `rules` is provided → persists those coach-edited rules as the new
 * `scaling_rule` (source tracked on the canonical block as 'coach').
 * If `rules` is NOT provided → accepts the existing scaling_rule as-is
 * (keeps whatever the AI proposed).
 *
 * Returns the number of levels written by propagation.
 */
export async function acceptFamilyScalingRule(input: {
  familyId: string;
  rules?: ProgressionRules;
}): Promise<FamilyScalingResult> {
  const parsed = acceptInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos inválidos: " + parsed.error.message };
  }
  const { familyId, rules } = parsed.data;

  const loaded = await loadOwnedFamily(familyId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const { family, supabase, userId } = loaded;
  const canonicalBlockId = family.canonical_block_id!;

  // If coach-edited rules provided, persist them as the new scaling_rule.
  if (rules) {
    const { error: famUpdErr } = await supabase
      .from("workout_families")
      .update({
        scaling_rule: rules as unknown as Record<string, unknown>,
      })
      .eq("id", familyId);

    if (famUpdErr) {
      console.error("[acceptFamilyScalingRule] family update:", famUpdErr);
      return {
        ok: false,
        error: "No se pudo guardar la regla de escalado editada.",
      };
    }
  } else {
    // Accept-as-is: there must be a scaling_rule already on the family.
    if (!family.scaling_rule) {
      return {
        ok: false,
        error:
          "No hay regla de escalado pendiente. Pide primero una propuesta a la IA.",
      };
    }
  }

  // Mark canonical block as accepted (mirrors acceptProgressionRules convention).
  // Do this BEFORE propagating and bail on error: the family's scaling_rule is
  // already the effective rule, so a stale acceptance marker on the canonical
  // block would desync it from the family (P1-12). The coach retries.
  const nowIso = new Date().toISOString();
  const blockUpdate: Record<string, unknown> = {
    progression_rules_accepted_at: nowIso,
  };
  if (rules) {
    blockUpdate.progression_rules = rules as unknown as Record<string, unknown>;
    blockUpdate.progression_proposal_source = "coach";
  }
  const { error: blockUpdErr } = await supabase
    .from("workout_blocks")
    .update(blockUpdate)
    .eq("id", canonicalBlockId);

  if (blockUpdErr) {
    console.error("[acceptFamilyScalingRule] block update:", blockUpdErr);
    return {
      ok: false,
      error: "No se pudo actualizar el bloque canónico de la familia.",
    };
  }

  // Propagate: re-derive all N1–N9 from the now-accepted scaling_rule.
  const propagateResult = await propagateFamily(familyId, supabase);
  if (!propagateResult.ok) {
    return { ok: false, error: propagateResult.error };
  }

  updateTag(`library:blocks:${userId}`);
  revalidatePath(pathForFamily(familyId), "page");
  revalidatePath(pathForBlock(canonicalBlockId), "page");
  return { ok: true, levelsWritten: propagateResult.levelsWritten };
}

/* -------------------------------------------------------------------------- */
/* rejectFamilyScalingRule                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Clears `workout_families.scaling_rule` (back to deterministic default) and
 * clears the pending-review markers on the canonical block.
 *
 * After this, `propagateFamily` will use `defaultScalingRule(...)` again on
 * the next save of N10 (or a manual re-sync).  The existing derived levels are
 * NOT re-derived automatically — the coach re-propagates explicitly if desired.
 */
export async function rejectFamilyScalingRule(input: {
  familyId: string;
}): Promise<SimpleResult> {
  const parsed = rejectInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos inválidos: " + parsed.error.message };
  }
  const { familyId } = parsed.data;

  const loaded = await loadOwnedFamily(familyId);
  if (!loaded.ok) return { ok: false, error: loaded.error };

  const { family, supabase, userId } = loaded;
  const canonicalBlockId = family.canonical_block_id!;

  // Clear the scaling_rule → back to deterministic default.
  const { error: famErr } = await supabase
    .from("workout_families")
    .update({ scaling_rule: null })
    .eq("id", familyId);

  if (famErr) {
    console.error("[rejectFamilyScalingRule] family update:", famErr);
    return { ok: false, error: "No se pudo limpiar la regla de escalado." };
  }

  // Clear pending-review markers on the canonical block. If this fails, report
  // it: the family scaling_rule is already cleared, so leaving stale markers on
  // the canonical block would desync the two (P1-12).
  const { error: blockErr } = await supabase
    .from("workout_blocks")
    .update({
      progression_rules: null,
      progression_proposal_source: null,
      progression_rules_accepted_at: null,
    })
    .eq("id", canonicalBlockId);

  if (blockErr) {
    console.error("[rejectFamilyScalingRule] block clear:", blockErr);
    return {
      ok: false,
      error: "No se pudieron limpiar los marcadores del bloque canónico.",
    };
  }

  updateTag(`library:blocks:${userId}`);
  revalidatePath(pathForFamily(familyId), "page");
  revalidatePath(pathForBlock(canonicalBlockId), "page");
  return { ok: true };
}
