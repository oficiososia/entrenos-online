"use server";

/**
 * Server action que guarda como bloque reutilizable del catálogo un tramo de una
 * sesión (createBlockFromSegment): parsea el texto del segmento y crea el workout
 * con su bloque.
 *
 * La llama components/library/save-block-dialog.tsx.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { asWorkoutSource, type WorkoutSource } from "@/lib/library/version-lineage";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Zod schema                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Schema de entrada para "Guardar como bloque".
 *
 * Requiere metadatos EXPLÍCITOS (no defaults) porque el bloque debe ser
 * consumible tanto por el catálogo UI como por el planificador IA.
 *
 * El contenido del segmento es un discriminated union:
 *   - { kind: "workout"; workout_id: number }  — clona un workout existente.
 *   - { kind: "free_text"; description: string } — texto libre del builder.
 */
const saveBlockFromSegmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(120, "El nombre es demasiado largo"),
  discipline_id: z.number().int().positive("Selecciona una disciplina"),
  zone_id: z.number().int().positive("Selecciona una zona"),
  objective_id: z.number().int().positive("Selecciona un objetivo"),
  level_id: z.number().int().positive("Selecciona un nivel"),
  content: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("workout"),
      workout_id: z.number().int().positive(),
    }),
    z.object({
      kind: z.literal("free_text"),
      description: z
        .string()
        .trim()
        .min(1, "Escribe una descripción"),
      discipline_code: z.string().min(1),
    }),
  ]),
});

export type SaveBlockFromSegmentInput = z.input<typeof saveBlockFromSegmentSchema>;

/* -------------------------------------------------------------------------- */
/* Helper: error legible desde Supabase                                        */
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
/* Target derivation helper                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Deriva target_volume_meters y target_duration_seconds de un resumen de carga.
 *
 * Regla: la duración SOLO se extrae cuando el entreno es puramente por tiempo
 * (total_distance_m === 0). En entrenos por distancia (natación, series de
 * carrera por metros) el total_duration_s solo captura los descansos → sería
 * engañoso e infraestimaría el TSS. Esto replica la lógica del backfill
 * (scripts/backfill-block-targets.ts (archivo 2026-10-11-scripts-versionados)).
 */
function deriveTargets(summary: {
  total_distance_m: number;
  total_duration_s: number;
}) {
  return {
    targetVolumeMeters:
      summary.total_distance_m > 0
        ? Math.round(summary.total_distance_m)
        : null,
    targetDurationSeconds:
      summary.total_distance_m === 0 && summary.total_duration_s > 0
        ? Math.round(summary.total_duration_s)
        : null,
  };
}

/* -------------------------------------------------------------------------- */
/* createBlockFromSegment                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Convierte un segmento del builder en un bloque reutilizable del catálogo.
 *
 * Dos fuentes de contenido:
 *
 * 1. `content.kind === "workout"` — el segmento ya referencia un workout del
 *    catálogo. Clonamos la descripción (y estructura si existe) del workout
 *    original y creamos un bloque nuevo con los metadatos que el coach eligió.
 *
 * 2. `content.kind === "free_text"` — el segmento es texto libre. Intentamos
 *    parsear con el parser determinista. Si tiene éxito → structure_status='parsed'.
 *    Si no → guardamos la descripción cruda con structure_status='unparsed'.
 *
 * En ambos casos:
 *   - Se inserta un `workout_blocks` (owner_user_id = user.id) con los
 *     metadatos explícitos (discipline_id, zone_id, objective_id, level_id)
 *     y target_duration_seconds / target_volume_meters derivados de la
 *     estructura si es derivable.
 *   - Se inserta un `workouts` (variation_index=1) vinculado al bloque.
 *   - Se llama a revalidatePath("/library") para actualizar el catálogo.
 */
export async function createBlockFromSegment(
  input: SaveBlockFromSegmentInput,
): Promise<ActionResult<{ block_id: number }>> {
  const user = await requireUser();

  const parsed = saveBlockFromSegmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const { name, discipline_id, zone_id, objective_id, level_id, content } =
    parsed.data;

  const supabase = await createClient();

  /* ---------------------------------------------------------------------- */
  /* Resolver contenido según el tipo de segmento                            */
  /* ---------------------------------------------------------------------- */

  let description: string;
  let structure: WorkoutStructure | null = null;
  let structureStatus: "parsed" | "partial" | "unparsed" = "unparsed";
  // Sin valor por defecto: cada rama de abajo DEBE decidirlo. TypeScript no
  // deja usarla sin asignar.
  let source: WorkoutSource;
  let targetDurationSeconds: number | null = null;
  let targetVolumeMeters: number | null = null;

  if (content.kind === "workout") {
    // Caso 1: Segmento referencia un workout existente.
    // Leemos la descripción y estructura del workout original.
    const { data: workoutRow, error: workoutErr } = await supabase
      .from("workouts")
      .select(
        "description, structure, structure_status, block_id, source, workout_blocks!inner(target_duration_seconds, target_volume_meters)",
      )
      .eq("id", content.workout_id)
      .single();

    if (workoutErr || !workoutRow) {
      console.error("[createBlockFromSegment] workout lookup:", workoutErr);
      return { ok: false, error: "No se encontró el workout de origen." };
    }

    const wr = workoutRow as unknown as {
      description: string;
      structure: unknown;
      structure_status: string | null;
      block_id: number;
      source: string | null;
      workout_blocks: {
        target_duration_seconds: number | null;
        target_volume_meters: number | null;
      };
    };

    description = wr.description;
    // PROCEDENCIA HEREDADA: copiar un entreno no cambia quién lo escribió.
    // Si el original lo generó la máquina, la copia sigue siendo de la
    // máquina — si no, guardar como bloque sería un lavadero de procedencia:
    // entra `machine_generated`, sale «del entrenador».
    source = asWorkoutSource(wr.source);

    // Intentar usar la estructura del workout original si existe y es válida.
    if (
      wr.structure &&
      (wr.structure_status === "parsed" || wr.structure_status === "partial")
    ) {
      structure = wr.structure as WorkoutStructure;
      structureStatus =
        wr.structure_status === "parsed" ? "parsed" : "partial";
    }

    // Derivar targets de la estructura o copiar del bloque original.
    if (structure) {
      const summary = summarizeWorkload(structure);
      ({ targetVolumeMeters, targetDurationSeconds } = deriveTargets(summary));
    }

    // Fallback a los targets del bloque original si no pudimos derivarlos.
    if (targetDurationSeconds === null && targetVolumeMeters === null) {
      targetDurationSeconds = wr.workout_blocks.target_duration_seconds;
      targetVolumeMeters = wr.workout_blocks.target_volume_meters;
    }
  } else {
    // Caso 2: Texto libre del builder — lo ha tecleado él.
    description = content.description.trim();
    source = "coach_authored";

    // Intentar parsear con el parser determinista.
    const disciplineCode = content.discipline_code as
      | "natacion"
      | "ciclismo"
      | "carrera";

    try {
      const parseResult = parseWorkoutDescription(description, disciplineCode);

      if (parseResult.status === "parsed" && parseResult.structure) {
        structure = parseResult.structure;
        structureStatus = "parsed";
        const summary = summarizeWorkload(parseResult.structure);
        ({ targetVolumeMeters, targetDurationSeconds } = deriveTargets(summary));
      } else if (parseResult.status === "partial" && parseResult.structure) {
        structure = parseResult.structure;
        structureStatus = "partial";
        const summary = summarizeWorkload(parseResult.structure);
        ({ targetVolumeMeters, targetDurationSeconds } = deriveTargets(summary));
      } else {
        structureStatus = "unparsed";
      }
    } catch {
      // Parser nunca lanza, pero por si acaso.
      structureStatus = "unparsed";
    }
  }

  /* ---------------------------------------------------------------------- */
  /* INSERT workout_blocks                                                    */
  /* ---------------------------------------------------------------------- */

  const { data: blockRow, error: blockErr } = await supabase
    .from("workout_blocks")
    .insert({
      discipline_id,
      zone_id,
      objective_id,
      level_id,
      target_duration_seconds: targetDurationSeconds,
      target_volume_meters: targetVolumeMeters,
      name: name.trim(),
      structure: structure as unknown as Record<string, unknown> | null,
      owner_user_id: user.id,
      // progression_rules permanece null — el coach puede configurarlas más adelante.
      progression_rules: null,
      progression_proposal_source: null,
      progression_rules_accepted_at: null,
    })
    .select("id")
    .single();

  if (blockErr || !blockRow) {
    console.error("[createBlockFromSegment] block insert:", blockErr);
    return { ok: false, error: readableSupabaseError(blockErr?.message) };
  }

  /* ---------------------------------------------------------------------- */
  /* INSERT workouts (variación base, variation_index=1)                     */
  /* ---------------------------------------------------------------------- */

  // Los tres consumidores activos (metrics-sql, coach-queries, tools.ts) ahora leen
  // coalesce(workouts.structure, workout_blocks.structure) — no es necesario duplicar
  // structure en workouts. La fuente de verdad canónica es workout_blocks.structure.
  //
  // D4.3: las MÉTRICAS de dureza sí van en este workout (son escalares
  // derivados, no el JSON de structure) — se calculan de la misma `structure`
  // local que se acaba de escribir en workout_blocks, para que el peldaño
  // recién creado no se quede sin medir. No hay sync de mecánica de escalera
  // aquí: este block nace con un único peldaño (variation_index=1) y
  // computeLadderMechanic exige >=2 medibles — ver block-hardness-sync.ts.
  //
  // La zona de la CELDA viaja con la medida (herencia del trabajo mudo,
  // P0-5 — ver lib/workouts/hardness.ts). Best-effort: si la lectura falla,
  // se mide sin celda y el backfill/guard lo pondrá al día.
  const { data: zoneRow } = await supabase
    .from("zones")
    .select("code")
    .eq("id", zone_id)
    .maybeSingle();

  const { error: workoutInsertErr } = await supabase.from("workouts").insert({
    block_id: blockRow.id,
    variation_index: 1,
    description,
    structure_status: structureStatus,
    source,
    ...computeWorkoutHardnessPatch(structure, { cellZone: zoneRow?.code ?? undefined }),
  });

  if (workoutInsertErr) {
    console.error(
      "[createBlockFromSegment] workouts insert:",
      workoutInsertErr,
    );
    // Rollback orphan block.
    await supabase
      .from("workout_blocks")
      .delete()
      .eq("id", blockRow.id);
    return {
      ok: false,
      error: readableSupabaseError(workoutInsertErr.message),
    };
  }

  /* ---------------------------------------------------------------------- */
  /* Revalidar caché de la biblioteca                                        */
  /* ---------------------------------------------------------------------- */

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");

  return { ok: true, data: { block_id: blockRow.id } };
}
