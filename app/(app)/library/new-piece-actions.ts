"use server";

/**
 * Server actions para crear una pieza nueva en la biblioteca: createPiece (una pieza
 * con su serie y estructura), createLadderPiece (una pieza dentro de una escalera) y
 * getAuthorAnchorLevel (nivel ancla del autor).
 *
 * Contiene lógica propia de composición de la pieza (esquemas de estructura y
 * progresión, zona primaria, texto de la estructura, inserción de workout y bloques)
 * que no está en lib/; delega solo en lib/library (block-resolver, catalog-cell-core,
 * catalog-scaffold, piece-detection).
 * Las llaman components/library/ (new-piece-form, main-block-editor,
 * main-block-post-create) y lib/ai/library-write-tools.ts.
 */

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
import { upsertCellCore, setLadderCore } from "@/lib/library/catalog-cell-core";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
} from "@/lib/library/catalog-scaffold";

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
  /**
   * Series de la pieza (`warmup`/`cooldown`), en orden. OPCIONAL a propósito:
   * si no viene, se conserva el camino de siempre — una única serie sacada de
   * `structure.description`. La mayoría de vueltas a la calma son de una sola
   * serie y no deben costar más de escribir que antes.
   * Ignorado en `main_block` (ese vive en `workout_blocks`, no en segmentos).
   */
  series: z
    .array(pieceSeriesSchema)
    .max(20, "Veinte series es el techo: eso ya es una sesión, no una pieza")
    .optional(),
});

export type PieceSeriesInput = z.input<typeof pieceSeriesSchema>;

export type CreatePieceInput = {
  kind: "warmup" | "main_block" | "cooldown";
  name: string;
  discipline_code: string;
  structure: WorkoutStructure;
  notes?: string;
  duration_seconds?: number | null;
  progressionRules?: ProgressionRules | null;
  series?: PieceSeriesInput[];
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

  const {
    kind,
    name,
    discipline_code,
    structure,
    notes,
    duration_seconds,
    progressionRules,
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

/* -------------------------------------------------------------------------- */
/* createLadderPiece — creación "notación primero" para main_block             */
/* -------------------------------------------------------------------------- */

/**
 * ADITIVO a `createPiece`: NO se toca `createPiece` ni su rama `main_block`
 * (la usan sin cambios `lib/ai/library-write-tools.ts` — el tool del copiloto
 * — y su batería de tests). `createPiece` escribe `structure` directamente en
 * `workout_blocks` y NUNCA crea filas en `workouts`: un bloque creado por esa
 * vía tiene CERO peldaños reales, así que la propagación de familia
 * (`propagateFamily`, que lee `workouts.variation_index`) no tendría nada que
 * propagar. Esta función nueva es el camino que SÍ escribe peldaños de verdad,
 * reutilizando el MISMO núcleo que ya usa la Hoja del catálogo
 * (`lib/library/catalog-cell-core.ts` vía `app/(app)/library/catalog-cell-actions.ts`)
 * — cero lógica de escritura nueva, solo una fachada para el formulario
 * "notación primero" (`components/library/main-block-editor.tsx`).
 *
 * Deliberadamente NO dispara `propagateFamily` aquí (a diferencia de
 * `upsertCatalogCell`/`setCatalogLadder`, que sí auto-propagan en silencio al
 * guardar en el nivel-ancla): el punto de entrada a la propagación es el
 * diálogo YA CONSTRUIDO "Adaptar a todos los niveles"
 * (`components/library/adapt-to-levels-dialog.tsx`), que trae el aviso de
 * borrado (`previewPropagationDeletions`) integrado. Disparar la propagación
 * aquí la esquivaría.
 */

const NOTATION_DISCIPLINE_CODES = ["natacion", "ciclismo", "carrera"] as const;
const OBJECTIVE_CODE_VALUES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [
  string,
  ...string[],
];

const ladderLineSchema = z.object({
  text: z.string().trim().min(1, "La línea no puede estar vacía").max(4000),
  /** Obligatorio solo cuando `mode==="levels"` (cada línea cae en SU nivel). */
  level_n: z.number().int().min(1).max(10).optional(),
});

const createLadderPieceInputSchema = z
  .object({
    discipline_code: z.enum(NOTATION_DISCIPLINE_CODES, {
      message: "Disciplina no válida para la escalera.",
    }),
    zone_code: z.enum(SCAFFOLD_ZONE_CODES as unknown as [string, ...string[]], {
      message: "Zona no válida.",
    }),
    objective_code: z.enum(OBJECTIVE_CODE_VALUES).optional(),
    name: z.string().trim().max(120).optional(),
    /**
     * "variants": TODAS las líneas caen en el MISMO nivel, como peldaños
     * 1..N de la escalera dentro de ese nivel (workouts.variation_index).
     * "levels": cada línea va a SU PROPIO nivel N1..N10 (`level_n` por línea) —
     * son bloques (niveles) distintos, no peldaños del mismo bloque.
     * El coach elige explícitamente; el formulario nunca lo adivina.
     */
    mode: z.enum(["variants", "levels"]),
    /** Solo para mode="variants": nivel único del lote. Si se omite, nivel-ancla del autor. */
    level_n: z.number().int().min(1).max(10).optional(),
    lines: z.array(ladderLineSchema).min(1).max(10),
    progressionRules: progressionRulesSchema,
    notes: z.string().max(4000).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode !== "levels") return;
    const seen = new Set<number>();
    val.lines.forEach((line, i) => {
      if (line.level_n == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["lines", i, "level_n"],
          message: "Falta el nivel de esta línea.",
        });
        return;
      }
      if (seen.has(line.level_n)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["lines", i, "level_n"],
          message: "Dos líneas no pueden compartir el mismo nivel.",
        });
      }
      seen.add(line.level_n);
    });
  });

export type CreateLadderPieceInput = z.input<typeof createLadderPieceInputSchema>;

export interface CreateLadderPieceSuccess {
  /** Todos los bloques (niveles) escritos por esta llamada. */
  block_ids: number[];
  /** El bloque "principal": el del nivel-ancla del autor (o el primero si ninguno coincide). */
  primary_block_id: number;
  /** Nivel-ancla del autor en esta disciplina (mismo cálculo que "Adaptar a todos los niveles"). */
  anchor_level: number;
  /** Aviso NO fatal (p.ej. la IA no pudo proponer progresión). */
  warning?: string;
}

/**
 * Nivel ANCLA del autor en una disciplina — MISMO cálculo que
 * `resolveAuthorAnchorLevel` (`catalog-cell-actions.ts`) y `resolveAnchorLevel`
 * (`adapt-levels-actions.ts`). Tercera copia deliberada del mismo espejo (ver
 * el comentario de ese último fichero: "mismo FALLBACK a 10 que
 * resolveAuthorAnchorLevel...") — evita un import cruzado entre ficheros
 * "use server" por una función privada, y sigue el patrón ya establecido dos
 * veces en este código. Si esta clasificación cambia, revisar las 3 copias.
 */
async function resolveAuthorAnchorLevel(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ownerUserId: string,
  disciplineCode: string,
): Promise<number> {
  try {
    const { data: disc } = await supabase
      .from("disciplines")
      .select("id")
      .eq("code", disciplineCode)
      .maybeSingle();
    if (!disc?.id) return 10;

    const { data: selfAthletes } = await supabase
      .from("athletes")
      .select("id")
      .eq("user_id", ownerUserId)
      .limit(1);
    const athleteId = selfAthletes?.[0]?.id;
    if (!athleteId) return 10;

    const { data: adl } = await supabase
      .from("athlete_discipline_levels")
      .select("level_id")
      .eq("athlete_id", athleteId)
      .eq("discipline_id", disc.id)
      .maybeSingle();
    if (!adl?.level_id) return 10;

    const { data: lvl } = await supabase
      .from("athlete_levels")
      .select("n")
      .eq("id", adl.level_id)
      .maybeSingle();
    const n = lvl?.n;
    if (typeof n !== "number" || n < 1 || n > 10) return 10;
    return n;
  } catch (err) {
    console.error("[createLadderPiece] resolveAuthorAnchorLevel:", err);
    return 10;
  }
}

/**
 * Lectura previa (sin escribir nada): el nivel-ancla del autor en una
 * disciplina, para que el formulario pueda mostrar "vas a escribir en tu
 * nivel N8 de Natación" ANTES de guardar.
 */
const anchorLevelInputSchema = z.object({
  discipline_code: z.enum(NOTATION_DISCIPLINE_CODES),
});

export async function getAuthorAnchorLevel(
  input: z.input<typeof anchorLevelInputSchema>,
): Promise<ActionResult<{ level_n: number }>> {
  const user = await requireUser();
  const parsed = anchorLevelInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Disciplina no válida." };
  }
  const supabase = await createClient();
  const level_n = await resolveAuthorAnchorLevel(
    supabase,
    user.id,
    parsed.data.discipline_code,
  );
  return { ok: true, level_n };
}

/**
 * Crea (o actualiza, vía upsert por coordenada) uno o varios bloques a partir
 * de notación escrita directamente por el coach — ver docstring de sección
 * más arriba. Reutiliza `upsertCellCore`/`setLadderCore` tal cual las usa la
 * Hoja del catálogo: mismo parseo, misma escritura en `workouts`, mismas
 * métricas de dureza.
 */
export async function createLadderPiece(
  input: CreateLadderPieceInput,
): Promise<ActionResult<CreateLadderPieceSuccess>> {
  const user = await requireUser();
  const parsed = createLadderPieceInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos del formulario no válidos.",
    };
  }
  const {
    discipline_code,
    zone_code,
    objective_code,
    name,
    mode,
    level_n,
    lines,
    progressionRules,
    notes,
  } = parsed.data;
  const objectiveCode = objective_code ?? DEFAULT_OBJECTIVE_CODE;

  const supabase = await createClient();
  const anchorLevel = await resolveAuthorAnchorLevel(supabase, user.id, discipline_code);

  try {
    const blockIds: number[] = [];
    let primaryBlockId: number | null = null;
    let primaryLevel = level_n ?? anchorLevel;

    if (mode === "variants") {
      const targetLevel = level_n ?? anchorLevel;
      const peldanos = lines.map((l, i) => ({ peldano: i + 1, text: l.text }));
      const out = await setLadderCore(
        supabase,
        user.id,
        { discipline_code, zone_code, objective_code: objectiveCode, level_n: targetLevel },
        peldanos,
        // `coach_authored`: pieza nueva escrita por él en el formulario.
        "coach_authored",
      );
      if (!out.ok) return { ok: false, error: out.error };
      blockIds.push(out.data.block_id);
      primaryBlockId = out.data.block_id;
      primaryLevel = targetLevel;
    } else {
      for (const line of lines) {
        const lvl = line.level_n!;
        const out = await upsertCellCore(
          supabase,
          user.id,
          { discipline_code, zone_code, objective_code: objectiveCode, level_n: lvl },
          line.text,
          // `coach_authored`: misma pantalla, modo "una línea por nivel".
          "coach_authored",
        );
        if (!out.ok) return { ok: false, error: out.error };
        blockIds.push(out.data.block_id);
        // El bloque "principal" (al que se engancha calent./vuelta y el botón
        // de propagar) es el del nivel-ancla si está entre las líneas; si no,
        // el primero escrito.
        if (lvl === anchorLevel || primaryBlockId == null) {
          primaryBlockId = out.data.block_id;
          primaryLevel = lvl;
        }
      }
    }

    if (primaryBlockId == null) {
      return { ok: false, error: "No se pudo guardar ningún nivel." };
    }

    // Nombre visible: `extractDisplayName` (lib/library/display-name.ts) lee
    // `notes` (primera línea no vacía) — el cutover a la columna `name`
    // dedicada (F2-T1) todavía no llegó a estos call sites, así que replicamos
    // el mismo patrón que `createPiece`: título + notas libres en `notes`.
    const displayTitle = name?.trim() || lines[0]?.text.slice(0, 80) || `Bloque N${primaryLevel}`;
    const combinedNotes = [displayTitle, notes?.trim() || null]
      .filter((v): v is string => Boolean(v))
      .join("\n\n");
    await supabase
      .from("workout_blocks")
      .update({ notes: combinedNotes || null })
      .eq("id", primaryBlockId);

    // Progresión semanal DENTRO del nivel (opcional, sobre el bloque
    // principal) — mismo comportamiento que `createPiece`: reglas del coach →
    // aceptadas directas; si no las trae, se pide la propuesta IA (best-effort,
    // no fatal — el bloque ya existe si esto falla).
    let warning: string | undefined;
    if (progressionRules) {
      await supabase
        .from("workout_blocks")
        .update({
          progression_rules: progressionRules as unknown as Record<string, unknown>,
          progression_proposal_source: "coach",
          progression_rules_accepted_at: new Date().toISOString(),
        })
        .eq("id", primaryBlockId);
    } else {
      try {
        const mod = await import("@/app/(app)/library/blocks/[blockId]/actions");
        const proposal = await mod.requestAiProgressionProposal({ blockId: primaryBlockId });
        if (!proposal.ok) {
          warning =
            "El bloque se creó, pero la IA no pudo proponer la progresión. Pídesela a mano desde la ficha del bloque.";
        }
      } catch (err) {
        console.warn("[createLadderPiece] AI progression proposal (non-fatal):", err);
        warning =
          "El bloque se creó, pero la IA no pudo proponer la progresión. Pídesela a mano desde la ficha del bloque.";
      }
    }

    updateTag(`library:blocks:${user.id}`);
    revalidatePath("/library", "page");

    return {
      ok: true,
      block_ids: blockIds,
      primary_block_id: primaryBlockId,
      anchor_level: anchorLevel,
      ...(warning ? { warning } : {}),
    };
  } catch (err) {
    console.error("[createLadderPiece]", err);
    return { ok: false, error: "No se pudo guardar el bloque. Inténtalo de nuevo." };
  }
}
