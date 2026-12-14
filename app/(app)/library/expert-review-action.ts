"use server";

/**
 * "Pulir con experto" — server action FINA que carga un workout del catálogo,
 * lo convierte en `SwimSessionProposal` + `ExpertReviewContext` (adaptador
 * `lib/ai/swim/workout-to-proposal.ts`) y llama a `reviewSwimSession`
 * (`lib/ai/swim/expert-review.ts`).
 *
 * Contrato (spec docs/specs/entrenador-experto-pulido/spec.md §4): PROPONE, NO
 * PISA (Modo B). Esta acción NO escribe nada en la base de datos — solo
 * calcula y devuelve el `ExpertReviewResult`. Si el coach acepta la propuesta,
 * la UI reusa el flujo de guardado YA EXISTENTE (`applySwimVariation` en
 * `./swim-catalog-actions.ts`, mode="replace"), no una ruta nueva.
 */

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import type { Json } from "@/lib/database.types";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { reviewSwimSession, type ExpertReviewResult } from "@/lib/ai/swim/expert-review";
import { workoutToExpertReviewInput } from "@/lib/ai/swim/workout-to-proposal";
import { hashWorkoutContent } from "./workout-content-hash";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/**
 * Revisa un workout de natación ya guardado en el catálogo con el "entrenador
 * experto" (checks deterministas + crítico LLM del rubric del juez). Devuelve
 * el `ExpertReviewResult` para que la UI muestre veredicto/scores/issues y, si
 * hay `proposedSession`, un preview con Aceptar/Rechazar.
 *
 * Solo natación (spec v1, mismo alcance que el generador OpenSwim).
 */
export async function reviewWorkoutWithExpert(
  workoutId: number,
): Promise<ActionResult<{ review: ExpertReviewResult; baseHash: string }>> {
  const user = await requireCoach();

  if (!Number.isFinite(workoutId) || workoutId <= 0) {
    return { ok: false, error: "ID de entreno no válido." };
  }

  const supabase = await createClient();

  const { data: workout, error: workoutErr } = await supabase
    .from("workouts")
    .select(
      [
        "id",
        "description",
        "structure",
        "structure_status",
        "workout_blocks ( zones(code), athlete_levels(n), objectives(code), disciplines(code) )",
      ].join(", "),
    )
    .eq("id", workoutId)
    .maybeSingle();

  if (workoutErr || !workout) {
    return { ok: false, error: "No se encontró el entreno." };
  }

  type Embed<T> = T | T[] | null;
  function pick<T>(e: Embed<T>): T | null {
    if (e === null || e === undefined) return null;
    return Array.isArray(e) ? (e[0] ?? null) : e;
  }

  const w = workout as unknown as {
    id: number;
    description: string;
    structure: unknown;
    structure_status: string | null;
    workout_blocks: Embed<{
      zones: Embed<{ code: string }>;
      athlete_levels: Embed<{ n: number }>;
      objectives: Embed<{ code: string }>;
      disciplines: Embed<{ code: string }>;
    }>;
  };

  const block = pick(w.workout_blocks);
  const discCode = pick(block?.disciplines ?? null)?.code ?? null;

  if (discCode !== "natacion") {
    return {
      ok: false,
      error: `El entreno #${workoutId} no es de natación (${discCode ?? "?"}). El pulido experto solo cubre natación en esta fase.`,
    };
  }

  // Fuente de verdad: workouts.structure. Si no es válida, intenta parsear la
  // descripción al vuelo (mismo fallback que `loadSwimWorkout` en swim-tools.ts).
  let structure = w.structure;
  if (!isValidStructure(structure)) {
    const parsed = parseWorkoutDescription(w.description, "natacion");
    if (parsed.structure && isValidStructure(parsed.structure)) {
      structure = parsed.structure;
    } else {
      return {
        ok: false,
        error: "El entreno no tiene una estructura parseable; estructúralo antes de pulirlo.",
      };
    }
  }

  const zoneCode = pick(block?.zones ?? null)?.code ?? null;
  const levelN = pick(block?.athlete_levels ?? null)?.n ?? null;
  const objectiveCode = pick(block?.objectives ?? null)?.code ?? null;

  const { session, ctx } = workoutToExpertReviewInput(
    // structure ya validada arriba (isValidStructure en ambas ramas), pero el
    // helper no es type-guard, así que afinamos el tipo aquí.
    { description: w.description, structure: structure as WorkoutStructure },
    { zoneCode, levelN, objectiveCode },
  );

  // Token de concurrencia: hash del contenido "pisable" ACTUAL del workout
  // (structure + description + structure_status). La UI lo devuelve al aplicar
  // (mode="replace") para que no pisemos una edición hecha en otra pestaña entre
  // revisar y aceptar (contrato propone-no-pisa, P1-8).
  const baseHash = hashWorkoutContent({
    structure: w.structure as Json | null,
    description: w.description,
    structure_status: w.structure_status,
  });

  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  try {
    const result = await reviewSwimSession(session, ctx);
    return { ok: true, data: { review: result, baseHash } };
  } catch (err) {
    console.error("[reviewWorkoutWithExpert]", err);
    return {
      ok: false,
      error: `No hemos podido revisar el entreno: ${
        err instanceof Error ? err.message : "desconocido"
      }`,
    };
  }
}
