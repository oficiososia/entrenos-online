"use server";

/**
 * Server action para crear una pieza suelta nueva en la biblioteca: createPiece
 * (un calentamiento o una vuelta a la calma, con sus series y su estructura).
 *
 * El entreno principal YA NO se crea aquí: se escribe en el panel «Escribir un
 * entreno» (`escribir-entreno-actions.ts`), que escribe peldaños reales en el
 * catálogo. Esta acción solo compone piezas de `workout_sessions`.
 *
 * Contiene lógica propia de composición de la pieza (esquema de estructura y
 * series, texto de la estructura, inserción de sesión y segmentos) que no está
 * en lib/; delega solo en lib/library/piece-detection.
 * La llaman components/library/new-piece-form.tsx y app/(app)/library/copiloto-escritura-actions.ts (el botón de una propuesta del copiloto).
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  inferPieceTags,
  type PieceKind,
  type WorkoutStructure,
} from "@/lib/library/piece-detection";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

/**
 * `createPiece` solo crea piezas de calentamiento / vuelta a la calma, que viven
 * en `workout_sessions` (id uuid). La variante `block` se retiró el 2026-10-14
 * con la rama `main_block`: el entreno principal se escribe por el panel
 * «Escribir un entreno».
 */
export type CreatePieceSuccess = { target: "session"; session_id: string };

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

/**
 * UNA SERIE de una pieza de calentamiento/vuelta a la calma. Es lo que acaba
 * en una fila de `session_segments`.
 *
 * Existe porque el modelo SIEMPRE aguantó N series (`session_segments.position`,
 * y las piezas de sesión completa llegan a 9) pero esta acción cableaba
 * `position: 1` y solo escribía una. Sus 46 calentamientos recompuestos tienen
 * de 2 a 5 series: se podían servir y no se podían escribir desde la app.
 */
const pieceSeriesSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Una serie no puede estar vacía")
    .max(4000, "Esa serie es demasiado larga"),
  volume_meters: z.number().int().positive().nullable().optional(),
  duration_seconds: z.number().int().positive().nullable().optional(),
  /** Rol de la serie (`preset` = activación). CHECK `session_segments_swim_role_check`. */
  swim_role: z
    .enum(["warmup", "drill", "preset", "main", "pull", "kick", "cooldown"])
    .nullable()
    .optional(),
});

const createPieceInputSchema = z.object({
  kind: z.enum(["warmup", "cooldown"] as const, {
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
  /**
   * Series de la pieza (`warmup`/`cooldown`), en orden. OPCIONAL a propósito:
   * si no viene, se conserva el camino de siempre — una única serie sacada de
   * `structure.description`. La mayoría de vueltas a la calma son de una sola
   * serie y no deben costar más de escribir que antes.
   */
  series: z
    .array(pieceSeriesSchema)
    .max(20, "Veinte series es el techo: eso ya es una sesión, no una pieza")
    .optional(),
});

export type PieceSeriesInput = z.input<typeof pieceSeriesSchema>;

export type CreatePieceInput = {
  kind: "warmup" | "cooldown";
  name: string;
  discipline_code: string;
  structure: WorkoutStructure;
  notes?: string;
  duration_seconds?: number | null;
  series?: PieceSeriesInput[];
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function readableSupabaseError(message: string | undefined): string {
  if (!message) return "Error al guardar. Inténtalo de nuevo en unos minutos.";
  const lower = message.toLowerCase();
  if (lower.includes("duplicate") || lower.includes("unique"))
    return "Ya existe un registro con esos datos.";
  // Permisos antes que «violates»: el error de RLS contiene «violates».
  if (lower.includes("permission") || lower.includes("rls") || lower.includes("row-level security"))
    return "No tienes permisos para realizar esta acción.";
  if (lower.includes("foreign key") || lower.includes("violates"))
    return "Alguno de los valores seleccionados no es válido.";
  return "Error al guardar. Inténtalo de nuevo en unos minutos.";
}

/* -------------------------------------------------------------------------- */
/* createPiece                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Crea una pieza suelta reutilizable: `warmup` / `cooldown` → fila en
 * `workout_sessions` (con `piece_kind`) más sus filas de `session_segments`,
 * para que la pieza aparezca en las rejillas de plantillas. Las etiquetas se
 * infieren con `inferPieceTags` y se guardan en `workout_session_tags`.
 *
 * El entreno principal (`main_block`) ya no pasa por aquí: ver cabecera.
 */
export async function createPiece(
  input: CreatePieceInput,
): Promise<ActionResult<CreatePieceSuccess>> {
  const user = await requireCoach();

  const parsed = createPieceInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }

  const {
    kind,
    name,
    discipline_code,
    structure,
    notes,
    duration_seconds,
    series,
  } = parsed.data;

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
  /* warmup / cooldown → workout_sessions                                    */
  /* ====================================================================== */

  // Build a human-readable description from the structure (stored in notes).
  const structureText = buildStructureText(normalisedStructure, kind);
  const combinedNotes = [notes, structureText].filter(Boolean).join("\n\n");

  /* ── LAS SERIES ────────────────────────────────────────────────────────
     Antes aquí había UN insert con `position: 1` cableado: una pieza no podía
     nacer con más de una serie desde la aplicación, aunque el esquema
     (`session_segments.position`, UNIQUE por sesión) lo aguantara desde
     siempre y sus 46 calentamientos recompuestos tuvieran de 2 a 5.

     `series` manda cuando viene. Si no viene, se conserva EXACTAMENTE el
     camino de antes — una serie con el texto de la estructura y las métricas
     totales — para que escribir una vuelta a la calma de una línea siga siendo
     igual de barato. */
  const segmentRows =
    series && series.length > 0
      ? series.map((s, i) => ({
          session_id: "", // se rellena tras conocer el id de la sesión
          position: i + 1,
          segment_kind: kind as "warmup" | "cooldown",
          workout_id: null as number | null,
          custom_description: s.text,
          duration_seconds: s.duration_seconds ?? null,
          volume_meters: s.volume_meters ?? null,
          notes: null as string | null,
          swim_role: s.swim_role ?? null,
        }))
      : [
          {
            session_id: "",
            position: 1,
            segment_kind: kind as "warmup" | "cooldown",
            workout_id: null as number | null,
            custom_description:
              normalisedStructure.description?.trim() ||
              buildStructureText(normalisedStructure, kind) ||
              null,
            duration_seconds: totalDurEstimate,
            volume_meters: totalVolMeters,
            notes: null as string | null,
            swim_role: null as string | null,
          },
        ];

  // Con series explícitas, las métricas de la CABECERA son la suma de las
  // series — si no, una pieza de 4 series diría la duración de una.
  const seriesDuration = segmentRows
    .map((r) => r.duration_seconds)
    .filter((v): v is number => v != null);
  const headerDuration =
    series && series.length > 0
      ? (duration_seconds ??
        (seriesDuration.length > 0
          ? seriesDuration.reduce((a, b) => a + b, 0)
          : null))
      : totalDurEstimate;

  // Insert into workout_sessions with piece_kind.
  const { data: sessionRow, error: sessErr } = await supabase
    .from("workout_sessions")
    .insert({
      kind: "session" as const,
      piece_kind: kind,
      owner_user_id: user.id,
      discipline_id: discRow.id,
      name: name.trim(),
      total_duration_estimate_s: headerDuration,
      notes: combinedNotes || null,
    })
    .select("id")
    .single();

  if (sessErr || !sessionRow) {
    console.error("[createPiece] session insert:", sessErr);
    return { ok: false, error: readableSupabaseError(sessErr?.message) };
  }

  const { error: segErr } = await supabase.from("session_segments").insert(
    segmentRows.map((r) => ({ ...r, session_id: sessionRow.id })),
  );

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
        .from("workout_session_tags")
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
  kind: "warmup" | "cooldown",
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
