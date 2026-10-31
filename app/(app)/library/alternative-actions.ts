"use server";

/**
 * Server actions para las alternativas de un peldaño del catálogo: promoverla a
 * principal, descartarla y moverla de nivel (promoteAlternative, discardAlternative,
 * moveAlternativeToLevel). Invalidan la caché de la biblioteca con `updateTag`.
 *
 * Las llama components/library/catalog-sheet.tsx.
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  planPromotion,
  splitSpineAndHanging,
} from "@/lib/library/hanging-alternatives";

/**
 * Acciones del popover de ALTERNATIVAS COLGADAS (migración 20260804193000):
 *
 *  - `promoteAlternative`  — [Promocionar]: la colgada toma un índice de la
 *    espina. A hueco libre, o con INTERCAMBIO: el peldaño desplazado pasa a
 *    colgada DEL promovido (nada se pierde).
 *  - `discardAlternative`  — [Descartar]: borra la colgada. SOLO colgadas —
 *    esta acción jamás borra un peldaño de la espina.
 *  - `moveAlternativeToLevel` — [Llevar a Nx]: una colgada cuyo volumen
 *    cuadra con la celda hermana de OTRO nivel de la familia viaja a ese
 *    bloque, re-colgada del peldaño de destino más cercano en dureza.
 *
 * Thin actions (patrón catalog-cell-actions.ts): validar → auth → verificar
 * en servidor (nunca fiarse del cliente) → mutar → bust cache.
 */

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function bustCache(userId: string) {
  updateTag(`library:blocks:${userId}`);
  revalidatePath("/library", "page");
}

/* -------------------------------------------------------------------------- */
/* Carga y verificación de una colgada (compartida por las tres acciones)      */
/* -------------------------------------------------------------------------- */

interface HangingRow {
  id: number;
  block_id: number;
  variation_index: number | null;
  parent_workout_id: number | null;
  hardness: number | null;
}

/**
 * Carga el workout y verifica que (a) existe y es visible para el coach
 * (canónico o suyo — mismo criterio que getWorkoutAbout) y (b) ES una colgada
 * (variation_index NULL). Todo en servidor: el cliente solo manda ids.
 */
async function fetchHanging(
  supabase: Awaited<ReturnType<typeof createClient>>,
  workoutId: number,
  userId: string,
): Promise<
  | { ok: true; row: HangingRow; familyId: string | null }
  | { ok: false; error: string }
> {
  const { data, error } = await supabase
    .from("workouts")
    .select(
      "id, block_id, variation_index, parent_workout_id, hardness, workout_blocks!inner(id, owner_user_id, family_id)",
    )
    .eq("id", workoutId)
    .maybeSingle();

  if (error) return { ok: false, error: `No se pudo leer el entreno: ${error.message}` };
  if (!data) return { ok: false, error: "Esa alternativa ya no existe." };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = data as any;
  const block = Array.isArray(row.workout_blocks) ? row.workout_blocks[0] : row.workout_blocks;
  if (!block || (block.owner_user_id !== null && block.owner_user_id !== userId)) {
    return { ok: false, error: "Esa alternativa ya no existe." };
  }
  if (row.variation_index != null) {
    return {
      ok: false,
      error: "Ese entreno es un peldaño de la escalera, no una alternativa colgada.",
    };
  }

  return {
    ok: true,
    row: {
      id: row.id,
      block_id: row.block_id,
      variation_index: row.variation_index ?? null,
      parent_workout_id: row.parent_workout_id ?? null,
      hardness: row.hardness ?? null,
    },
    familyId: (block.family_id as string | null) ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* promoteAlternative                                                          */
/* -------------------------------------------------------------------------- */

const promoteSchema = z.object({
  workout_id: z.number().int().positive(),
  target_index: z.number().int().min(1).max(10),
});

export type PromoteAlternativeInput = z.input<typeof promoteSchema>;

export interface PromoteAlternativeData {
  /** id del peldaño desplazado (ahora colgada del promovido), o null si el hueco estaba libre. */
  displaced_workout_id: number | null;
}

export async function promoteAlternative(
  input: PromoteAlternativeInput,
): Promise<ActionResult<PromoteAlternativeData>> {
  const parsed = promoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { workout_id, target_index } = parsed.data;

  try {
    const user = await requireCoach();
    const supabase = await createClient();

    const hanging = await fetchHanging(supabase, workout_id, user.id);
    if (!hanging.ok) return hanging;

    // Espina actual del bloque (verificada en servidor, no la del cliente).
    const { data: blockWorkouts, error: spineErr } = await supabase
      .from("workouts")
      .select("id, variation_index, parent_workout_id")
      .eq("block_id", hanging.row.block_id);
    if (spineErr) return { ok: false, error: `No se pudo leer la escalera: ${spineErr.message}` };

    const { spine } = splitSpineAndHanging(
      (blockWorkouts ?? []) as Array<{
        id: number;
        variation_index: number | null;
        parent_workout_id: number | null;
      }>,
    );

    const plan = planPromotion({
      hangingWorkoutId: workout_id,
      targetIndex: target_index,
      spine,
    });
    if (!plan.ok) return { ok: false, error: plan.error };

    // Los UPDATEs, en el orden del plan (el UNIQUE exige que el desplazado
    // suelte el índice antes). Si el 2º falla, se revierte el 1º best-effort
    // para no dejar la espina con un hueco que el coach no pidió.
    for (let i = 0; i < plan.steps.length; i++) {
      const step = plan.steps[i]!;
      const { error } = await supabase
        .from("workouts")
        .update(step.set)
        .eq("id", step.workout_id);
      if (error) {
        if (i > 0 && plan.displaced_workout_id != null) {
          await supabase
            .from("workouts")
            .update({ variation_index: target_index })
            .eq("id", plan.displaced_workout_id);
        }
        return { ok: false, error: `No se pudo promocionar: ${error.message}` };
      }
    }

    bustCache(user.id);
    return { ok: true, data: { displaced_workout_id: plan.displaced_workout_id } };
  } catch (err) {
    console.error("[promoteAlternative] failed:", err);
    return { ok: false, error: "No se pudo promocionar la alternativa." };
  }
}

/* -------------------------------------------------------------------------- */
/* discardAlternative                                                          */
/* -------------------------------------------------------------------------- */

const discardSchema = z.object({
  workout_id: z.number().int().positive(),
});

export type DiscardAlternativeInput = z.input<typeof discardSchema>;

export async function discardAlternative(
  input: DiscardAlternativeInput,
): Promise<ActionResult> {
  const parsed = discardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    const user = await requireCoach();
    const supabase = await createClient();

    // fetchHanging garantiza que SOLO se borra una colgada: un peldaño de la
    // espina jamás pasa por aquí.
    const hanging = await fetchHanging(supabase, parsed.data.workout_id, user.id);
    if (!hanging.ok) return hanging;

    const { error } = await supabase
      .from("workouts")
      .delete()
      .eq("id", hanging.row.id);
    if (error) return { ok: false, error: `No se pudo descartar: ${error.message}` };

    bustCache(user.id);
    return { ok: true };
  } catch (err) {
    console.error("[discardAlternative] failed:", err);
    return { ok: false, error: "No se pudo descartar la alternativa." };
  }
}

/* -------------------------------------------------------------------------- */
/* moveAlternativeToLevel                                                      */
/* -------------------------------------------------------------------------- */

const moveSchema = z.object({
  workout_id: z.number().int().positive(),
  target_block_id: z.number().int().positive(),
});

export type MoveAlternativeInput = z.input<typeof moveSchema>;

export interface MoveAlternativeData {
  target_block_id: number;
  /** Peldaño de destino del que queda colgada (el más cercano en dureza). */
  new_parent_workout_id: number;
}

export async function moveAlternativeToLevel(
  input: MoveAlternativeInput,
): Promise<ActionResult<MoveAlternativeData>> {
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { workout_id, target_block_id } = parsed.data;

  try {
    const user = await requireCoach();
    const supabase = await createClient();

    const hanging = await fetchHanging(supabase, workout_id, user.id);
    if (!hanging.ok) return hanging;
    if (!hanging.familyId) {
      return { ok: false, error: "La celda de origen no pertenece a ninguna familia." };
    }

    // El destino debe ser OTRA celda de la MISMA familia — verificado en
    // servidor: el "esto es Nx" del cliente es una sugerencia, no un permiso.
    const { data: target, error: targetErr } = await supabase
      .from("workout_blocks")
      .select("id, family_id, owner_user_id")
      .eq("id", target_block_id)
      .maybeSingle();
    if (targetErr || !target) return { ok: false, error: "La celda destino no existe." };
    if (target.owner_user_id !== null && target.owner_user_id !== user.id) {
      return { ok: false, error: "La celda destino no existe." };
    }
    if (target.family_id !== hanging.familyId) {
      return { ok: false, error: "La celda destino no es de la misma familia." };
    }
    if (target.id === hanging.row.block_id) {
      return { ok: false, error: "La alternativa ya está en esa celda." };
    }

    // Nueva semilla en el destino: el peldaño de la ESPINA más cercano en
    // dureza (fallback: el de índice más bajo). Sin espina no hay de dónde
    // colgarla — mejor negarse que dejarla huérfana (el CHECK lo impediría).
    const { data: targetWorkouts, error: spineErr } = await supabase
      .from("workouts")
      .select("id, variation_index, parent_workout_id, hardness")
      .eq("block_id", target_block_id)
      .not("variation_index", "is", null);
    if (spineErr) return { ok: false, error: `No se pudo leer la celda destino: ${spineErr.message}` };

    const spine = (targetWorkouts ?? []) as Array<{
      id: number;
      variation_index: number | null;
      hardness: number | null;
    }>;
    if (spine.length === 0) {
      return { ok: false, error: "La celda destino no tiene peldaños de los que colgar la alternativa." };
    }

    const h = hanging.row.hardness;
    const newParent =
      h == null
        ? [...spine].sort((a, b) => (a.variation_index ?? 99) - (b.variation_index ?? 99))[0]!
        : [...spine].sort((a, b) => {
            const da = a.hardness == null ? Infinity : Math.abs(a.hardness - h);
            const db = b.hardness == null ? Infinity : Math.abs(b.hardness - h);
            return da - db || (a.variation_index ?? 99) - (b.variation_index ?? 99);
          })[0]!;

    const { error } = await supabase
      .from("workouts")
      .update({ block_id: target_block_id, parent_workout_id: newParent.id })
      .eq("id", hanging.row.id);
    if (error) return { ok: false, error: `No se pudo mover: ${error.message}` };

    bustCache(user.id);
    return {
      ok: true,
      data: { target_block_id, new_parent_workout_id: newParent.id },
    };
  } catch (err) {
    console.error("[moveAlternativeToLevel] failed:", err);
    return { ok: false, error: "No se pudo llevar la alternativa a ese nivel." };
  }
}
