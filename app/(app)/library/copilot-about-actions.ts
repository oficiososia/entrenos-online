"use server";

/**
 * Server action que resuelve el entreno que el entrenador tiene abierto en la
 * biblioteca (getWorkoutAbout) como contexto para el copiloto, para que pueda
 * referirse a «este entreno» sin buscarlo ni inventar el id.
 *
 * La llama components/library/library-copilot-panel.tsx.
 */

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { LibraryAboutWorkout } from "@/lib/ai/library-context";

/** PostgREST devuelve las relaciones embebidas como objeto o como array. */
type Embed<T> = T | T[] | null | undefined;

function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

interface WorkoutAboutRow {
  id: number;
  description: string | null;
  variation_index: number | null;
  hardness: number | null;
  density: number | null;
  continuity: number | null;
  block_id: number;
  workout_blocks: Embed<{
    id: number;
    owner_user_id: string | null;
    disciplines: Embed<{ code: string }>;
    zones: Embed<{ code: string }>;
    objectives: Embed<{ code: string; name: string }>;
    athlete_levels: Embed<{ n: number }>;
  }>;
}

function asDiscipline(
  code: string | null | undefined,
): LibraryAboutWorkout["discipline"] {
  return code === "natacion" || code === "ciclismo" || code === "carrera"
    ? code
    : undefined;
}

/**
 * Resuelve `?about=<workoutId>` en el contexto que el copiloto de la biblioteca
 * enseña (chip) y manda al agente: texto del entreno, coordenada
 * (disciplina/zona/objetivo/nivel), peldaño y sus métricas de dureza.
 *
 * Es el equivalente "de solo lectura" de `?improve=`: el id viaja por la URL y
 * TODO lo demás se resuelve aquí, en servidor y con la sesión del coach, para
 * que el cliente no tenga que arrastrar el entreno por el query string ni
 * pueda inventarse la coordenada.
 *
 * Devuelve null ante cualquier fallo o si el entreno no es visible para el
 * coach (bloque de otro): el panel simplemente no enseña el chip.
 */
export async function getWorkoutAbout(
  workoutId: number,
): Promise<LibraryAboutWorkout | null> {
  if (!Number.isInteger(workoutId) || workoutId <= 0) return null;

  try {
    const user = await requireCoach();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("workouts")
      .select(
        [
          "id",
          "description",
          "variation_index",
          "hardness",
          "density",
          "continuity",
          "block_id",
          "workout_blocks!inner(id, owner_user_id, disciplines(code), zones(code), objectives(code, name), athlete_levels(n))",
        ].join(", "),
      )
      .eq("id", workoutId)
      .maybeSingle();

    if (error || !data) {
      if (error) console.error("[getWorkoutAbout] query failed:", error);
      return null;
    }

    const row = data as unknown as WorkoutAboutRow;
    const text = (row.description ?? "").trim();
    if (text.length === 0) return null;

    const block = pick(row.workout_blocks);
    // Mismo criterio de visibilidad que la hoja del catálogo: canónicos
    // (owner null) + los del propio coach. La RLS ya lo filtra; esto lo hace
    // explícito para que un cambio de policy no abra la puerta en silencio.
    if (block && block.owner_user_id !== null && block.owner_user_id !== user.id) {
      return null;
    }

    // Cuántos peldaños tiene la celda — sitúa el que se está mirando dentro de
    // la escalera ("peldaño 3 de 10") sin traerse los textos de los demás.
    // Solo la ESPINA: las alternativas colgadas (variation_index NULL,
    // migración 20260804193000) no son peldaños y no deben inflar el "de N".
    let rungCount: number | undefined;
    const { count, error: countError } = await supabase
      .from("workouts")
      .select("id", { count: "exact", head: true })
      .eq("block_id", row.block_id)
      .not("variation_index", "is", null);
    if (!countError && typeof count === "number" && count > 0) rungCount = count;

    const zone = pick(block?.zones);
    const objective = pick(block?.objectives);
    const level = pick(block?.athlete_levels);
    const discipline = pick(block?.disciplines);

    return {
      workoutId: row.id,
      blockId: row.block_id,
      discipline: asDiscipline(discipline?.code),
      zone: zone?.code ?? undefined,
      objectiveCode: objective?.code ?? undefined,
      objectiveName: objective?.name ?? undefined,
      level: level?.n ?? undefined,
      rung: row.variation_index ?? undefined,
      rungCount,
      text,
      hardness: row.hardness,
      density: row.density,
      continuity: row.continuity,
    };
  } catch (err) {
    // Degradamos a "sin chip" pero dejamos rastro: un fallo real no debe
    // confundirse con "ese entreno no existe".
    console.error("[getWorkoutAbout] failed:", err);
    return null;
  }
}
