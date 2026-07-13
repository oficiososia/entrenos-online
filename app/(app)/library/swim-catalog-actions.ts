"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  SCAFFOLD_ZONE_CODES,
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_LEVELS,
} from "@/lib/library/catalog-scaffold";
import {
  upsertCellWithStructureCore,
  applySwimVariationCore,
  type CellCoord,
  type ApplyVariationMode,
} from "@/lib/library/catalog-cell-core";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { isValidStructure } from "@/lib/workouts/structure";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { deriveDictatedDescription } from "@/lib/library/dictated-description";
import {
  splitDictatedWorkout,
  type DictatedWorkoutSplit,
} from "@/lib/ai/voice-workout-split";
import { modelFor } from "@/lib/ai/model-config";
import { hashWorkoutContent } from "./workout-content-hash";

/** Disciplinas válidas para el dictado (el split ya es agnóstico). */
const DICTATION_DISCIPLINES = ["natacion", "ciclismo", "carrera"] as const;

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Schema                                                                      */
/* -------------------------------------------------------------------------- */

const ZONE_CODES = SCAFFOLD_ZONE_CODES as readonly string[];
const OBJECTIVE_CODES = SCAFFOLD_OBJECTIVES.map((o) => o.code) as [string, ...string[]];

/**
 * Entrada de `saveSwimBlockToCatalog`: la coordenada de catálogo + la pieza
 * (description legible + structure ya ensamblada por el copiloto, con
 * stroke/mode/equipment). La disciplina es siempre natación.
 */
const saveSwimBlockSchema = z.object({
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
  level_n: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), {
      message: "Nivel fuera de rango",
    }),
  /** Notación legible de la pieza (lo que se guarda como workouts.description). */
  description: z.string().trim().min(1, "La pieza no tiene contenido").max(4000),
  /** Estructura ensamblada (JSON). Se guarda tal cual, sin re-parsear. */
  structure: z.unknown(),
  /** Nombre opcional del bloque (si no, se deriva de la coordenada). */
  name: z.string().trim().max(120).optional(),
});

export type SaveSwimBlockInput = z.input<typeof saveSwimBlockSchema>;

/* -------------------------------------------------------------------------- */
/* Action                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Guarda una PIEZA de natación generada por el copiloto (un bloque o su
 * variación) como pieza reutilizable del catálogo: upsert del block en su
 * coordenada (natacion · zona · objetivo · nivel) + una variación NUEVA con la
 * estructura DADA (preservando stroke/mode/equipment — NO re-parsea el texto).
 *
 * No usa el RPC `create_workout_and_assign` (eso es para asignar a un plan);
 * esto solo escribe catálogo.
 */
export async function saveSwimBlockToCatalog(
  input: SaveSwimBlockInput,
): Promise<ActionResult<{ block_id: number; variation_index: number }>> {
  const user = await requireUser();

  const parsed = saveSwimBlockSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  // La estructura debe venir ya ensamblada y válida (la produce el copiloto).
  if (!isValidStructure(parsed.data.structure)) {
    return { ok: false, error: "La pieza no tiene una estructura válida que guardar." };
  }

  const coord: CellCoord = {
    discipline_code: "natacion",
    zone_code: parsed.data.zone_code,
    objective_code: parsed.data.objective_code,
    level_n: parsed.data.level_n,
  };

  const supabase = await createClient();
  const out = await upsertCellWithStructureCore(
    supabase,
    user.id,
    coord,
    parsed.data.description,
    parsed.data.structure,
    // La pieza viene íntegramente estructurada por el copiloto → 'parsed'.
    "parsed",
    parsed.data.name,
  );
  // El core ya devuelve mensajes legibles (resolveCellIds o readableSupabaseError),
  // así que NO los re-envolvemos (perdería los específicos como "Zona ... no válida").
  if (!out.ok) return out;

  // Invalida la caché del catálogo del coach.
  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");

  return { ok: true, data: out.data };
}

/* -------------------------------------------------------------------------- */
/* Aplicar variación referenciada (REFERENCIA→MODIFICACIÓN)                    */
/* -------------------------------------------------------------------------- */

/**
 * Entrada de `applySwimVariation`: el entreno REFERENCIADO de origen
 * (`targetWorkoutId`), el modo elegido por el coach (variación nueva vs
 * reemplazar el original) y la estructura+notación de la propuesta del copiloto.
 */
const applySwimVariationSchema = z.object({
  /** ID del entreno de origen (el que el coach está mejorando vía ?improve=). */
  targetWorkoutId: z.number().int().positive(),
  /** "variation" = nueva pieza ligada al original; "replace" = pisa el original. */
  mode: z.enum(["variation", "replace"]),
  /** Estructura ensamblada por el copiloto (se guarda tal cual, sin re-parsear). */
  structure: z.unknown(),
  /** Notación legible de la variación (se guarda como workouts.description). */
  description: z.string().trim().min(1, "La variación no tiene contenido").max(4000),
  /**
   * Token de concurrencia optimista (hash del contenido del entreno de origen
   * capturado al abrir el diálogo de "Pulir con experto"). Opcional: si se pasa
   * y el modo es "replace", se re-verifica antes de pisar para no sobrescribir
   * una edición concurrente (P1-8, propone-no-pisa). Los llamantes que no lo
   * pasan (p. ej. el chat del copiloto) no cambian de comportamiento.
   */
  expectedBaseHash: z.string().optional(),
});

export type ApplySwimVariationInput = z.input<typeof applySwimVariationSchema>;

/**
 * Aplica una variación de un entreno REFERENCIADO que propuso el copiloto. El
 * coach elige el modo al aplicar (decisión de producto, no destructivo por
 * defecto en la UI):
 * - mode="variation": inserta una pieza NUEVA en el mismo block, ligada al
 *   original (parent_workout_id + source='llm_variation'). No toca el original.
 * - mode="replace": pisa el propio entreno de origen (structure + description +
 *   structure_status='manual'). No toca variation_index ni block.
 */
export async function applySwimVariation(
  input: ApplySwimVariationInput,
): Promise<ActionResult<{ workout_id: number; block_id: number; mode: ApplyVariationMode }>> {
  const user = await requireUser();

  const parsed = applySwimVariationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  // La estructura debe venir ya ensamblada y válida (la produce el copiloto).
  if (!isValidStructure(parsed.data.structure)) {
    return { ok: false, error: "La variación no tiene una estructura válida que guardar." };
  }

  const supabase = await createClient();

  // P1-8 · Control de concurrencia optimista (solo modo "replace", el que pisa).
  // Si el coach revisó el entreno y, entre revisar y aceptar, alguien lo editó
  // (típicamente en otra pestaña), NO pisamos esa edición: comparamos el hash
  // del contenido ACTUAL contra el capturado al abrir el diálogo. El modo
  // "variation" inserta una fila nueva (no pisa nada) → no necesita el guard.
  if (parsed.data.mode === "replace" && parsed.data.expectedBaseHash) {
    const { data: current, error: currentErr } = await supabase
      .from("workouts")
      .select("structure, description, structure_status")
      .eq("id", parsed.data.targetWorkoutId)
      .maybeSingle();
    if (currentErr) {
      return {
        ok: false,
        error: "No se pudo verificar el estado del entreno. Inténtalo de nuevo.",
      };
    }
    if (!current) {
      return { ok: false, error: "El entreno de origen ya no existe." };
    }
    if (hashWorkoutContent(current) !== parsed.data.expectedBaseHash) {
      return {
        ok: false,
        error:
          "El entreno cambió desde que lo revisaste (puede que se editara en otra pestaña). Vuelve a revisarlo para no pisar esos cambios.",
      };
    }
  }

  const out = await applySwimVariationCore(
    supabase,
    parsed.data.targetWorkoutId,
    parsed.data.mode,
    parsed.data.description,
    parsed.data.structure as WorkoutStructure,
  );
  if (!out.ok) return out;

  // Invalida la caché del catálogo del coach (y la página del bloque editado).
  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");

  return { ok: true, data: out.data };
}

/* -------------------------------------------------------------------------- */
/* Dictado por voz → pieza de catálogo                                         */
/* -------------------------------------------------------------------------- */

/**
 * Entrada de `saveDictatedWorkoutToCatalog`: igual coordenada que
 * `saveSwimBlockToCatalog`, pero la estructura viene del SPLIT del dictado de
 * voz (`splitDictatedWorkout.laps`) y su parseo puede ser "parsed" o "partial"
 * (el coach revisó la tarjeta). El `description` es la capa de notas/prosa.
 */
const saveDictatedSchema = z.object({
  zone_code: z.enum(ZONE_CODES as [string, ...string[]]),
  objective_code: z.enum(OBJECTIVE_CODES),
  level_n: z
    .number()
    .int()
    .refine((n) => (SCAFFOLD_LEVELS as readonly number[]).includes(n), {
      message: "Nivel fuera de rango",
    }),
  /** Disciplina elegida por el coach (default natación). El split es agnóstico. */
  discipline_code: z.enum(DICTATION_DISCIPLINES).default("natacion"),
  /** Notas del coach (capa de prosa del split). Se guarda como description. */
  description: z.string().trim().max(4000),
  /** Esqueleto `laps` del split (JSON). Se guarda tal cual, sin re-parsear. */
  structure: z.unknown(),
  /** Estado honesto del esqueleto parseado del dictado. */
  structure_status: z.enum(["parsed", "partial"]),
});

export type SaveDictatedWorkoutInput = z.input<typeof saveDictatedSchema>;

/**
 * Guarda un entreno DICTADO por voz (ya partido en laps+notas y revisado por el
 * coach en la tarjeta) como pieza reutilizable del catálogo. Disciplina fija =
 * natación. Reusa el mismo núcleo que `saveSwimBlockToCatalog`
 * (`upsertCellWithStructureCore`): upsert del block en su coordenada + variación
 * nueva con la estructura DADA, preservando el `structure_status` honesto del
 * split (NO re-parsea el texto). La `description` legible es la capa de notas.
 */
export async function saveDictatedWorkoutToCatalog(
  input: SaveDictatedWorkoutInput,
): Promise<ActionResult<{ block_id: number; variation_index: number }>> {
  const user = await requireUser();

  const parsed = saveDictatedSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  // El dictado debe traer un esqueleto válido (la tarjeta deshabilita guardar si
  // `laps` es null, pero blindamos también en servidor).
  if (!isValidStructure(parsed.data.structure)) {
    return {
      ok: false,
      error: "El dictado no tiene una estructura válida que guardar. Revisa la estructura.",
    };
  }

  const coord: CellCoord = {
    discipline_code: parsed.data.discipline_code,
    zone_code: parsed.data.zone_code,
    objective_code: parsed.data.objective_code,
    level_n: parsed.data.level_n,
  };

  // La description (lo que se ve como notación del bloque en la celda del
  // catálogo) se deriva en cascada para que la celda SIEMPRE muestre el entreno
  // real, no un marcador de fallback:
  //   1. notas del coach (prosa del split), si las hay;
  //   2. si no, la NOTACIÓN legible derivada del esqueleto `laps`
  //      (stringifyStructure), para que un dictado de pura notación no pierda
  //      el entreno tras la celda;
  //   3. último recurso: marcador, solo si no hay ni prosa ni laps serializables.
  const description = deriveDictatedDescription(
    parsed.data.description,
    parsed.data.structure as WorkoutStructure,
    parsed.data.discipline_code,
  );

  const supabase = await createClient();
  const out = await upsertCellWithStructureCore(
    supabase,
    user.id,
    coord,
    description,
    parsed.data.structure,
    parsed.data.structure_status,
  );
  if (!out.ok) return out;

  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "page");

  return { ok: true, data: out.data };
}

/* -------------------------------------------------------------------------- */
/* Split del dictado (server-side, con LLM de fallback)                         */
/* -------------------------------------------------------------------------- */

/** Versión serializable del split para mandar al cliente (sin tipos no-JSON). */
export interface DictationSplitResult {
  laps: DictatedWorkoutSplit["laps"];
  lapsStatus: DictatedWorkoutSplit["lapsStatus"];
  notes: string;
  warnings: string[];
}

const splitInputSchema = z.object({
  transcript: z.string().trim().min(1, "No hay nada que estructurar.").max(4000),
  /** Disciplina elegida por el coach (default natación). El split es agnóstico. */
  discipline_code: z.enum(DICTATION_DISCIPLINES).default("natacion"),
});

/**
 * Estructura una transcripción dictada en (laps, notas) en el servidor. El
 * camino determinista no necesita modelo; cuando no produce un esqueleto
 * utilizable, cae al LLM (`modelFor("workout_parse")`). La disciplina la elige
 * el coach (default natación) y se propaga al split, que ya es agnóstico. Se
 * ejecuta como action para que el LLM viva en servidor.
 */
export async function structureDictatedWorkout(input: {
  transcript: string;
  discipline_code?: DisciplineCode;
}): Promise<ActionResult<DictationSplitResult>> {
  await requireUser();

  const parsed = splitInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  try {
    const split = await splitDictatedWorkout(parsed.data.transcript, {
      disciplineCode: parsed.data.discipline_code,
      llm: { model: modelFor("workout_parse") },
    });
    return {
      ok: true,
      data: {
        laps: split.laps,
        lapsStatus: split.lapsStatus,
        notes: split.notes,
        warnings: split.warnings,
      },
    };
  } catch (err) {
    console.error("[structureDictatedWorkout] split failed", err);
    return {
      ok: false,
      error: "No hemos podido estructurar el dictado. Inténtalo de nuevo.",
    };
  }
}
