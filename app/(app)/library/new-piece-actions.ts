"use server";

import { revalidatePath } from "next/cache";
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

const pieceKindValues = [
  "warmup",
  "main_block",
  "cooldown",
  "transition",
  "full_session",
] as const;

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

/* -------------------------------------------------------------------------- */
/* createPiece                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Creates a modular piece (warmup / main_block / cooldown) and stores it in
 * `workout_sessions` with `piece_kind` set accordingly.
 *
 * For `warmup` and `cooldown`, a single `session_segments` row is also
 * inserted so the piece appears in the existing template grids.
 * For `main_block`, no segments are inserted — the description lives in the
 * session `notes` field and the structure is serialised in the session notes.
 *
 * Tags are auto-inferred via `inferPieceTags` and upserted into the session
 * via the `workout_session_tags` junction table (created by this action if the
 * table doesn't exist — see migration).
 */
export async function createPiece(
  input: CreatePieceInput,
): Promise<ActionResult<{ session_id: string }>> {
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
  const totalDurEstimate =
    duration_seconds ?? (structureDurS > 0 ? structureDurS : null);

  // 3. Build a human-readable description from the structure (stored in notes).
  const structureText = buildStructureText(normalisedStructure, kind);
  // For main_block: embed progression_rules as a machine-readable JSON header
  // so it can be retrieved later without a separate column.
  const progressionMarker =
    kind === "main_block" && progressionRules
      ? `[progression_rules:${JSON.stringify(progressionRules)}]`
      : null;
  const combinedNotes = [progressionMarker, notes, structureText].filter(Boolean).join("\n\n");

  // 4. Insert into workout_sessions with piece_kind.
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

  // 5. For warmup/cooldown: insert single session_segment so it appears in
  //    the existing template grids.
  if (kind === "warmup" || kind === "cooldown") {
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
      volume_meters: normalisedStructure.blocks.reduce(
        (sum, b) => sum + (b.volume_m ?? 0) * b.reps,
        0,
      ) || null,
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
  }

  // 6. Auto-tag.
  const tags = inferPieceTags(normalisedStructure, kind as PieceKind);
  if (tags.length > 0) {
    // Resolve tag ids.
    const { data: tagRows } = await supabase
      .from("workout_tags")
      .select("id, code")
      .in("code", tags);

    if (tagRows && tagRows.length > 0) {
      // Try to insert into workout_session_tags (gracefully skip if table absent).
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

  revalidatePath("/library", "page");

  return { ok: true, session_id: sessionRow.id };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function buildStructureText(
  structure: WorkoutStructure,
  kind: "warmup" | "main_block" | "cooldown",
): string {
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
