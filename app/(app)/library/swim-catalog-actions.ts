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
  type CellCoord,
} from "@/lib/library/catalog-cell-core";
import { isValidStructure } from "@/lib/workouts/structure";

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
