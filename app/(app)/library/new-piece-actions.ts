"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  inferPieceTags,
  type PieceKind,
  type WorkoutStructure,
} from "@/lib/library/piece-detection";
import type { ProgressionRules } from "@/lib/library/block-resolver";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

/**
 * Discriminated union: main_block goes to workout_blocks (numeric id), the rest
 * stay in workout_sessions (uuid id). Callers must check `target` to navigate
 * correctly.
 */
export type CreatePieceSuccess =
  | { target: "block"; block_id: number; warning?: string }
  | { target: "session"; session_id: string };

/* -------------------------------------------------------------------------- */
/* Zod schemas (inline, not exported — action boundary validates internally)  */
/* -------------------------------------------------------------------------- */

const intervalBlockSchema = z.object({
  reps: z.number().int().positive(),
  zone: z.string().min(1).max(10),
  duration_s: z.number().int().positive().nullable().optional(),
  volume_m: z.number().int().positive().nullable().optional(),
});

const workoutStructureSchema = z.object({
  blocks: z.array(intervalBlockSchema).default([]),
  description: z.string().max(4000).optional(),
});

const levelRuleSchema = z.object({
  base: z.number().int().nonnegative(),
  increment: z.number().int().nonnegative(),
});

const progressionRulesSchema = z
  .object({
    weeks: z.number().int().min(2).max(8),
    deload_week: z.number().int().min(1).max(8),
    deload_pct: z.number().min(0).max(1),
    dimension: z.enum(["reps", "duration_s", "distance_m"]),
    by_level: z.record(z.string(), levelRuleSchema),
  })
  .nullable()
  .optional();

const createPieceInputSchema = z.object({
  kind: z.enum(["warmup", "main_block", "cooldown"] as const, {
    message: "Tipo de pieza no válido",
  }),
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(120, "El nombre es demasiado largo"),
  discipline_code: z
    .string()
    .min(1, "Selecciona una disciplina")
    .max(30),
  structure: workoutStructureSchema,
  notes: z
    .string()
    .max(4000)
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
  /** Optional duration override in seconds (total). */
  duration_seconds: z
    .number()
    .int()
    .positive()
    .optional()
    .nullable(),
  /** Progression rules for main_block kind (optional). */
  progressionRules: progressionRulesSchema,
});

export type CreatePieceInput = {
  kind: "warmup" | "main_block" | "cooldown";
  name: string;
  discipline_code: string;
  structure: WorkoutStructure;
  notes?: string;
  duration_seconds?: number | null;
  progressionRules?: ProgressionRules | null;
};

/* -------------------------------------------------------------------------- */
/* Defaults for main_block                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Default `athlete_levels.n` used when the form doesn't ask for a level.
 * Coach creates blocks at top level (10) so the variation cache produces all
 * 10 derived rows when downgrading.
 */
const DEFAULT_LEVEL_N = 10;

/**
 * Default objective code used when the form doesn't ask for an objective.
 * `desarrollo_generico` is a generic development bucket — coach can re-classify
 * later.
 */
const DEFAULT_OBJECTIVE_CODE = "desarrollo_generico";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function readableSupabaseError(message: string | undefined): string {
  if (!message) return "Error al guardar. Inténtalo de nuevo en unos minutos.";
  const lower = message.toLowerCase();
  if (lower.includes("duplicate") || lower.includes("unique"))
    return "Ya existe un registro con esos datos.";
  if (lower.includes("foreign key") || lower.includes("violates"))
    return "Alguno de los valores seleccionados no es válido.";
  if (lower.includes("permission") || lower.includes("rls"))
    return "No tienes permisos para realizar esta acción.";
  return "Error al guardar. Inténtalo de nuevo en unos minutos.";
}

/**
 * Picks the "primary" zone code from a structure for indexing the block.
 * Strategy: zone with the highest sum of (reps × duration_s). Falls back to the
 * highest-numbered zone (most intense) and finally to the first block's zone.
 */
function pickPrimaryZoneCode(structure: WorkoutStructure): string | null {
  if (structure.blocks.length === 0) return null;

  const weightByZone = new Map<string, number>();
  for (const b of structure.blocks) {
    const w = (b.duration_s ?? 1) * b.reps;
    weightByZone.set(b.zone, (weightByZone.get(b.zone) ?? 0) + w);
  }

  let bestZone: string | null = null;
  let bestWeight = -1;
  for (const [zone, weight] of weightByZone) {
    if (weight > bestWeight) {
      bestWeight = weight;
      bestZone = zone;
    }
  }
  return bestZone;
}

/* -------------------------------------------------------------------------- */
/* createPiece                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Creates a modular piece.
 *
 * - `warmup` / `cooldown` → inserted into `workout_sessions` (piece_kind set),
 *   plus a single `session_segments` row so the piece appears in the existing
 *   template grids. Tags are auto-inferred via `inferPieceTags` and upserted
 *   into `workout_session_tags`.
 *
 * - `main_block` → inserted into `workout_blocks` with `owner_user_id =
 *   auth.uid()`. The block becomes part of the coach's catalog (visible
 *   alongside seeded canonical blocks via SELECT RLS). Tags go to
 *   `workout_tag_assignments` with `source='auto_form'`. Progression rules go
 *   into the dedicated `progression_rules` jsonb column (no more notes hack).
 *
 * Return shape is a discriminated union — callers must branch on `target`.
 */
export async function createPiece(
  input: CreatePieceInput,
): Promise<ActionResult<CreatePieceSuccess>> {
  const user = await requireUser();

  const parsed = createPieceInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const { kind, name, discipline_code, structure, notes, duration_seconds, progressionRules } =
    parsed.data;

  const supabase = await createClient();

  // 1. Resolve discipline id from code.
  const { data: discRow, error: discErr } = await supabase
    .from("disciplines")
    .select("id")
    .eq("code", discipline_code)
    .single();

  if (discErr || !discRow) {
    console.error("[createPiece] discipline lookup:", discErr);
    return { ok: false, error: "Disciplina no válida." };
  }

  // 2. Normalise structure blocks (zod optional → null so WorkoutStructure is satisfied).
  const normalisedStructure: WorkoutStructure = {
    blocks: structure.blocks.map((b) => ({
      reps: b.reps,
      zone: b.zone,
      duration_s: b.duration_s ?? null,
      volume_m: b.volume_m ?? null,
    })),
    description: structure.description,
  };

  const structureDurS = normalisedStructure.blocks.reduce(
    (sum, b) => sum + (b.duration_s ?? 0) * b.reps,
    0,
  );
  const structureVolM = normalisedStructure.blocks.reduce(
    (sum, b) => sum + (b.volume_m ?? 0) * b.reps,
    0,
  );
  const totalDurEstimate =
    duration_seconds ?? (structureDurS > 0 ? structureDurS : null);
  const totalVolMeters = structureVolM > 0 ? structureVolM : null;

  /* ====================================================================== */
  /* main_block branch → workout_blocks                                      */
  /* ====================================================================== */
  if (kind === "main_block") {
    // 1. Resolve zone_id from primary zone code + discipline.
    const primaryZoneCode = pickPrimaryZoneCode(normalisedStructure);
    if (!primaryZoneCode) {
      return {
        ok: false,
        error: "Añade al menos un bloque con zona para crear el bloque principal.",
      };
    }

    const { data: zoneRow, error: zoneErr } = await supabase
      .from("zones")
      .select("id")
      .eq("code", primaryZoneCode)
      .eq("discipline_id", discRow.id)
      .maybeSingle();

    if (zoneErr || !zoneRow) {
      console.error("[createPiece] zone lookup:", zoneErr, {
        primaryZoneCode,
        disciplineId: discRow.id,
      });
      return {
        ok: false,
        error: `Zona '${primaryZoneCode}' no válida para esta disciplina.`,
      };
    }

    // 2. Resolve default objective_id.
    const { data: objRow, error: objErr } = await supabase
      .from("objectives")
      .select("id")
      .eq("code", DEFAULT_OBJECTIVE_CODE)
      .maybeSingle();

    if (objErr || !objRow) {
      console.error("[createPiece] objective lookup:", objErr);
      return { ok: false, error: "No se pudo resolver el objetivo por defecto." };
    }

    // 3. Resolve default level_id (n=10).
    const { data: levelRow, error: levelErr } = await supabase
      .from("athlete_levels")
      .select("id")
      .eq("n", DEFAULT_LEVEL_N)
      .maybeSingle();

    if (levelErr || !levelRow) {
      console.error("[createPiece] level lookup:", levelErr);
      return { ok: false, error: "No se pudo resolver el nivel por defecto." };
    }

    // 4. Build notes — name as title + optional structure text + free notes.
    //    NOTE: no more [progression_rules:{json}] marker; progression lives in
    //    its dedicated jsonb column now.
    const structureText = buildStructureText(normalisedStructure, "main_block");
    const notesParts = [name.trim(), notes, structureText].filter(Boolean);
    const combinedNotes = notesParts.length > 0 ? notesParts.join("\n\n") : null;

    // 5. INSERT into workout_blocks.
    //    If the coach set progression_rules explicitly → source='coach' +
    //      accepted_at=now() (no review needed).
    //    Else → leave rules NULL and fire-and-forget the AI proposal after
    //      the row exists. The block will surface with the "pending" banner
    //      on the detail page.
    const hasCoachRules = progressionRules != null;
    const nowIso = new Date().toISOString();

    const { data: blockRow, error: blockErr } = await supabase
      .from("workout_blocks")
      .insert({
        discipline_id: discRow.id,
        zone_id: zoneRow.id,
        objective_id: objRow.id,
        level_id: levelRow.id,
        target_duration_seconds: totalDurEstimate,
        target_volume_meters: totalVolMeters,
        name: name.trim(),
        // notes lleva texto compuesto: nombre + notas libres del coach + texto de estructura.
        // No es un simple espejo de name — contiene información adicional legítima.
        notes: combinedNotes,
        structure: normalisedStructure as unknown as Record<string, unknown>,
        progression_rules: (progressionRules ?? null) as unknown as
          | Record<string, unknown>
          | null,
        progression_proposal_source: hasCoachRules ? "coach" : null,
        progression_rules_accepted_at: hasCoachRules ? nowIso : null,
        owner_user_id: user.id,
      })
      .select("id")
      .single();

    if (blockErr || !blockRow) {
      console.error("[createPiece] block insert:", blockErr);
      return { ok: false, error: readableSupabaseError(blockErr?.message) };
    }

    // 6. Auto-tag → workout_tag_assignments (block_id, tag_id, source='auto_form').
    const tags = inferPieceTags(normalisedStructure, "main_block" as PieceKind);
    if (tags.length > 0) {
      const { data: tagRows } = await supabase
        .from("workout_tags")
        .select("id, code")
        .in("code", tags);

      if (tagRows && tagRows.length > 0) {
        const { error: tagErr } = await supabase
          .from("workout_tag_assignments")
          .upsert(
            tagRows.map((t) => ({
              block_id: blockRow.id,
              tag_id: t.id,
              source: "auto_form",
            })),
            { onConflict: "block_id,tag_id", ignoreDuplicates: true },
          );
        if (tagErr) {
          // Tags are optional — log but don't fail the block creation.
          console.warn("[createPiece] tag assignments (non-fatal):", tagErr);
        }
      }
    }

    // AI progression proposal when the coach didn't supply rules.
    // Antes era fire-and-forget (`void Promise.resolve().then(...)`): en un
    // entorno serverless la función se congela tras responder, así que ese
    // trabajo detached podía NO ejecutarse nunca (la propuesta no aparecía) y un
    // fallo solo dejaba un console.warn invisible para el coach. Ahora se espera
    // dentro del request (fiable) y es NO fatal: el bloque ya existe; si la IA
    // falla, se devuelve un `warning` para que la UI avise (P2).
    let warning: string | undefined;
    if (!hasCoachRules) {
      try {
        const mod = await import("@/app/(app)/library/blocks/[blockId]/actions");
        const proposal = await mod.requestAiProgressionProposal({
          blockId: blockRow.id,
        });
        if (!proposal.ok) {
          console.warn(
            "[createPiece] AI progression proposal (non-fatal):",
            proposal.error,
          );
          warning =
            "El bloque se creó, pero la IA no pudo proponer la progresión. Pídesela a mano desde la ficha del bloque.";
        }
      } catch (err) {
        console.warn("[createPiece] AI progression proposal (non-fatal):", err);
        warning =
          "El bloque se creó, pero la IA no pudo proponer la progresión. Pídesela a mano desde la ficha del bloque.";
      }
    }

    updateTag(`library:blocks:${user.id}`);
    revalidatePath("/library", "page");

    return {
      ok: true,
      target: "block",
      block_id: blockRow.id,
      ...(warning ? { warning } : {}),
    };
  }

  /* ====================================================================== */
  /* warmup / cooldown branch → workout_sessions (unchanged)                 */
  /* ====================================================================== */

  // Build a human-readable description from the structure (stored in notes).
  const structureText = buildStructureText(normalisedStructure, kind);
  const combinedNotes = [notes, structureText].filter(Boolean).join("\n\n");

  // Insert into workout_sessions with piece_kind.
  const { data: sessionRow, error: sessErr } = await supabase
    .from("workout_sessions")
    .insert({
      kind: "session" as const,
      piece_kind: kind,
      owner_user_id: user.id,
      discipline_id: discRow.id,
      name: name.trim(),
      total_duration_estimate_s: totalDurEstimate,
      notes: combinedNotes || null,
    })
    .select("id")
    .single();

  if (sessErr || !sessionRow) {
    console.error("[createPiece] session insert:", sessErr);
    return { ok: false, error: readableSupabaseError(sessErr?.message) };
  }

  // Single session_segment for warmup/cooldown templates.
  const segDesc =
    normalisedStructure.description?.trim() ||
    buildStructureText(normalisedStructure, kind) ||
    null;

  const { error: segErr } = await supabase.from("session_segments").insert({
    session_id: sessionRow.id,
    position: 1,
    segment_kind: kind, // "warmup" | "cooldown"
    workout_id: null,
    custom_description: segDesc,
    duration_seconds: totalDurEstimate,
    volume_meters: totalVolMeters,
    notes: null,
  });

  if (segErr) {
    console.error("[createPiece] segment insert:", segErr);
    // Rollback orphan session.
    await supabase
      .from("workout_sessions")
      .delete()
      .eq("id", sessionRow.id);
    return { ok: false, error: readableSupabaseError(segErr.message) };
  }

  // Auto-tag.
  const tags = inferPieceTags(normalisedStructure, kind as PieceKind);
  if (tags.length > 0) {
    const { data: tagRows } = await supabase
      .from("workout_tags")
      .select("id, code")
      .in("code", tags);

    if (tagRows && tagRows.length > 0) {
      await supabase
        .from("workout_session_tags" as "workout_session_tags")
        .upsert(
          tagRows.map((t) => ({
            session_id: sessionRow.id,
            tag_id: t.id,
          })),
          { onConflict: "session_id,tag_id", ignoreDuplicates: true },
        );
    }
  }

  updateTag(`library:templates:${user.id}`);
  revalidatePath("/library", "page");

  return { ok: true, target: "session", session_id: sessionRow.id };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function buildStructureText(
  structure: WorkoutStructure,
  kind: "warmup" | "main_block" | "cooldown",
): string {
  void kind;
  const parts: string[] = [];

  if (structure.description?.trim()) {
    parts.push(structure.description.trim());
  }

  for (const b of structure.blocks) {
    const durStr =
      b.duration_s != null
        ? b.duration_s >= 60
          ? `${Math.round(b.duration_s / 60)}'`
          : `${b.duration_s}"`
        : null;
    const volStr = b.volume_m != null ? `${b.volume_m}m` : null;
    const effort = [durStr, volStr].filter(Boolean).join("/");
    const repsStr = b.reps > 1 ? `${b.reps}×` : "";
    parts.push(`${repsStr}${effort} ${b.zone}`.trim());
  }

  return parts.join(" | ");
}
