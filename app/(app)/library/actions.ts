"use server";

import { revalidatePath, updateTag } from "next/cache";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  blockTargetsSchema,
  warmupCooldownInsertSchema,
  workoutInsertSchema,
  workoutUpdateSchema,
  type BlockTargetsInput,
} from "@/lib/schemas";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { syncBlockLadderMechanic } from "@/lib/library/block-hardness-sync";

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  if (value === null) return null;
  const raw = String(value).trim();
  if (raw.length === 0) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseRequiredInt(value: FormDataEntryValue | null): number {
  if (value === null) return Number.NaN;
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : Number.NaN;
}

function readableSupabaseError(message: string | undefined): string {
  if (!message) return "Error al guardar. Inténtalo de nuevo en unos minutos.";
  const lower = message.toLowerCase();
  if (lower.includes("duplicate")) {
    return "Ya existe un registro con esos datos.";
  }
  if (lower.includes("foreign key") || lower.includes("violates")) {
    return "Alguno de los valores seleccionados no es válido.";
  }
  if (lower.includes("permission") || lower.includes("rls")) {
    return "No tienes permisos para realizar esta acción.";
  }
  return "Error al guardar. Inténtalo de nuevo en unos minutos.";
}

/* -------------------------------------------------------------------------- */
/* createWorkout                                                              */
/* -------------------------------------------------------------------------- */

export type CreateWorkoutResult =
  | { ok: true; id: number }
  | { ok: false; error: string };

export async function createWorkout(
  formData: FormData,
): Promise<CreateWorkoutResult> {
  const user = await requireUser();

  const raw = {
    disciplineId: parseRequiredInt(formData.get("disciplineId")),
    zoneId: parseRequiredInt(formData.get("zoneId")),
    objectiveId: parseRequiredInt(formData.get("objectiveId")),
    levelId: parseRequiredInt(formData.get("levelId")),
    description: String(formData.get("description") ?? ""),
    target_duration_seconds: parseOptionalInt(
      formData.get("target_duration_seconds"),
    ),
    target_volume_meters: parseOptionalInt(formData.get("target_volume_meters")),
    notes: formData.get("notes") == null ? null : String(formData.get("notes")),
  };

  const parsed = workoutInsertSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const supabase = await createClient();

  // 1. Resolve (or create) the parent workout_block.
  const { data: existingBlock, error: lookupErr } = await supabase
    .from("workout_blocks")
    .select("id")
    .eq("discipline_id", parsed.data.disciplineId)
    .eq("zone_id", parsed.data.zoneId)
    .eq("objective_id", parsed.data.objectiveId)
    .eq("level_id", parsed.data.levelId)
    .maybeSingle();

  if (lookupErr) {
    console.error("[createWorkout] block lookup error:", lookupErr);
    return { ok: false, error: readableSupabaseError(lookupErr.message) };
  }

  let blockId: number;

  if (existingBlock) {
    blockId = existingBlock.id;
  } else {
    const { data: createdBlock, error: insertBlockErr } = await supabase
      .from("workout_blocks")
      .insert({
        discipline_id: parsed.data.disciplineId,
        zone_id: parsed.data.zoneId,
        objective_id: parsed.data.objectiveId,
        level_id: parsed.data.levelId,
        target_duration_seconds: parsed.data.target_duration_seconds,
        target_volume_meters: parsed.data.target_volume_meters,
        notes: parsed.data.notes,
      })
      .select("id")
      .single();

    if (insertBlockErr || !createdBlock) {
      console.error("[createWorkout] block insert error:", insertBlockErr);
      return {
        ok: false,
        error: readableSupabaseError(insertBlockErr?.message),
      };
    }
    blockId = createdBlock.id;
  }

  // 2. Compute next variation_index for the block.
  const { data: maxRow, error: maxErr } = await supabase
    .from("workouts")
    .select("variation_index")
    .eq("block_id", blockId)
    .order("variation_index", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (maxErr) {
    console.error("[createWorkout] max variation lookup error:", maxErr);
    return { ok: false, error: readableSupabaseError(maxErr.message) };
  }

  const nextVariation = (maxRow?.variation_index ?? 0) + 1;

  // 3. Insert the workout. This path never sets `structure` (no parsing here),
  // so computeWorkoutHardnessPatch(null) always yields "not measurable" — but
  // we still stamp it (D4.3: metrics_computed_at distinguishes "computed, not
  // measurable" from "never computed").
  const { data: created, error: insertErr } = await supabase
    .from("workouts")
    .insert({
      block_id: blockId,
      description: parsed.data.description,
      variation_index: nextVariation,
      // `coach_authored`: formulario de "nuevo entreno" de la biblioteca — el
      // texto sale de su teclado.
      source: "coach_authored",
      ...computeWorkoutHardnessPatch(null),
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[createWorkout] workout insert error:", insertErr);
    return { ok: false, error: readableSupabaseError(insertErr?.message) };
  }

  // D4.3: este workout puede haberse sumado a un block YA existente (con
  // peldaños previos) — refresca la mecánica dominante de esa escalera.
  await syncBlockLadderMechanic(supabase, blockId);

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");
  return { ok: true, id: created.id };
}

/* -------------------------------------------------------------------------- */
/* createWarmupCooldownSession                                                */
/* -------------------------------------------------------------------------- */

export type CreateWarmupCooldownResult =
  | { ok: true; sessionId: string }
  | { ok: false; error: string };

/**
 * Crea una "sesión de 1 segmento" que representa un calentamiento o vuelta a
 * la calma personalizado del coach. Aparece en el toggle correspondiente al
 * lado de las plantillas del sistema (heurística: 1 segmento warmup|cooldown).
 */
export async function createWarmupCooldownSession(
  formData: FormData,
): Promise<CreateWarmupCooldownResult> {
  const user = await requireUser();

  const rawTemplateId = formData.get("template_id");
  const templateIdValue =
    rawTemplateId == null || String(rawTemplateId).trim().length === 0
      ? null
      : String(rawTemplateId);

  const raw = {
    disciplineId: parseRequiredInt(formData.get("disciplineId")),
    segmentKind: String(formData.get("segmentKind") ?? ""),
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    duration_seconds: parseOptionalInt(formData.get("duration_seconds")),
    volume_meters: parseOptionalInt(formData.get("volume_meters")),
    notes:
      formData.get("notes") == null ? null : String(formData.get("notes")),
    template_id: templateIdValue,
  };

  const parsed = warmupCooldownInsertSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const supabase = await createClient();

  // 1. Insertar workout_sessions (kind='session', owner = current user).
  const { data: sessionRow, error: sessErr } = await supabase
    .from("workout_sessions")
    .insert({
      kind: "session",
      owner_user_id: user.id,
      discipline_id: parsed.data.disciplineId,
      name: parsed.data.name,
      total_duration_estimate_s: parsed.data.duration_seconds ?? null,
      notes: parsed.data.notes,
    })
    .select("id")
    .single();

  if (sessErr || !sessionRow) {
    console.error("[createWarmupCooldownSession] session insert error:", sessErr);
    return { ok: false, error: readableSupabaseError(sessErr?.message) };
  }

  // 2. Insertar el único session_segments.
  const { error: segErr } = await supabase.from("session_segments").insert({
    session_id: sessionRow.id,
    position: 1,
    segment_kind: parsed.data.segmentKind,
    workout_id: null,
    custom_description: parsed.data.description,
    duration_seconds: parsed.data.duration_seconds,
    volume_meters: parsed.data.volume_meters,
    notes: null,
  });

  if (segErr) {
    console.error("[createWarmupCooldownSession] segment insert error:", segErr);
    // Limpia la sesión huérfana.
    await supabase.from("workout_sessions").delete().eq("id", sessionRow.id);
    return { ok: false, error: readableSupabaseError(segErr.message) };
  }

  updateTag(`library:templates:${user.id}`);
  revalidatePath("/library", "page");
  return { ok: true, sessionId: sessionRow.id };
}

/* -------------------------------------------------------------------------- */
/* updateWorkout                                                              */
/* -------------------------------------------------------------------------- */

export async function updateWorkout(
  workoutId: number,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser();

  if (!Number.isFinite(workoutId) || workoutId <= 0) {
    return { ok: false, error: "Workout no válido." };
  }

  const raw = {
    description: String(formData.get("description") ?? ""),
    target_duration_seconds: parseOptionalInt(
      formData.get("target_duration_seconds"),
    ),
    target_volume_meters: parseOptionalInt(formData.get("target_volume_meters")),
    notes: formData.get("notes") == null ? null : String(formData.get("notes")),
  };

  const parsed = workoutUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const supabase = await createClient();

  // 1. Update the workout's description.
  const { data: workoutRow, error: wkErr } = await supabase
    .from("workouts")
    .update({ description: parsed.data.description })
    .eq("id", workoutId)
    .select("id, block_id")
    .maybeSingle();

  if (wkErr) {
    console.error("[updateWorkout] description update error:", wkErr);
    return { ok: false, error: readableSupabaseError(wkErr.message) };
  }

  if (!workoutRow) {
    return { ok: false, error: "El entrenamiento no existe o ha sido borrado." };
  }

  // 2. Update the block targets (affects all variations in that block).
  const { error: blockErr } = await supabase
    .from("workout_blocks")
    .update({
      target_duration_seconds: parsed.data.target_duration_seconds,
      target_volume_meters: parsed.data.target_volume_meters,
      notes: parsed.data.notes,
    })
    .eq("id", workoutRow.block_id);

  if (blockErr) {
    console.error("[updateWorkout] block update error:", blockErr);
    return { ok: false, error: readableSupabaseError(blockErr.message) };
  }

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* deleteWorkout                                                              */
/* -------------------------------------------------------------------------- */

export async function deleteWorkout(workoutId: number): Promise<ActionResult> {
  const user = await requireUser();

  if (!Number.isFinite(workoutId) || workoutId <= 0) {
    return { ok: false, error: "Workout no válido." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("workouts").delete().eq("id", workoutId);

  if (error) {
    console.error("[deleteWorkout] error:", error);
    return { ok: false, error: readableSupabaseError(error.message) };
  }

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* updateBlockTargets                                                         */
/* -------------------------------------------------------------------------- */

export async function updateBlockTargets(
  blockId: number,
  input: BlockTargetsInput,
): Promise<ActionResult> {
  const user = await requireUser();

  if (!Number.isFinite(blockId) || blockId <= 0) {
    return { ok: false, error: "Bloque no válido." };
  }

  const parsed = blockTargetsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos no válidos.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("workout_blocks")
    .update({
      target_duration_seconds: parsed.data.target_duration_seconds,
      target_volume_meters: parsed.data.target_volume_meters,
      notes: parsed.data.notes,
    })
    .eq("id", blockId);

  if (error) {
    console.error("[updateBlockTargets] error:", error);
    return { ok: false, error: readableSupabaseError(error.message) };
  }

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* lookupBlock                                                                */
/* -------------------------------------------------------------------------- */

export type BlockLookupResult =
  | {
      ok: true;
      exists: true;
      blockId: number;
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
      notes: string | null;
      variationCount: number;
    }
  | { ok: true; exists: false }
  | { ok: false; error: string };

/**
 * Used by the "Nuevo workout" dialog to tell the coach in advance whether the
 * (discipline, zone, objective, level) tuple already maps to a block.
 */
export async function lookupBlock(args: {
  disciplineId: number;
  zoneId: number;
  objectiveId: number;
  levelId: number;
}): Promise<BlockLookupResult> {
  await requireUser();

  const ids = [args.disciplineId, args.zoneId, args.objectiveId, args.levelId];
  if (ids.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, error: "Selección no válida." };
  }

  const supabase = await createClient();
  const { data: block, error } = await supabase
    .from("workout_blocks")
    .select("id, target_duration_seconds, target_volume_meters, notes")
    .eq("discipline_id", args.disciplineId)
    .eq("zone_id", args.zoneId)
    .eq("objective_id", args.objectiveId)
    .eq("level_id", args.levelId)
    .maybeSingle();

  if (error) {
    console.error("[lookupBlock] error:", error);
    return { ok: false, error: readableSupabaseError(error.message) };
  }

  if (!block) {
    return { ok: true, exists: false };
  }

  const { count } = await supabase
    .from("workouts")
    .select("*", { head: true, count: "exact" })
    .eq("block_id", block.id);

  return {
    ok: true,
    exists: true,
    blockId: block.id,
    target_duration_seconds: block.target_duration_seconds,
    target_volume_meters: block.target_volume_meters,
    notes: block.notes,
    variationCount: count ?? 0,
  };
}
