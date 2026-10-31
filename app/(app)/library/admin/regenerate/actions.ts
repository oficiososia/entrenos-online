"use server"

/**
 * Server actions para la página admin de regeneración masiva de structures
 * vacías en el catálogo canónico.
 *
 * Estados terminales de un bloque en este flujo:
 *   1. structure IS NULL → candidato (lo lista `fetchEmptyBlocks`).
 *   2. structure SET → ya regenerado (sale del listado).
 *
 * `acceptStructure` es defensivo: hace UPDATE ... WHERE structure IS NULL para
 * que un coach que envíe la misma propuesta dos veces (race) no pisotee otra
 * structure aceptada en paralelo. Si rowcount=0 devolvemos un error explícito.
 *
 * `rejectProposal` NO toca la base de datos — el coach simplemente descarta la
 * propuesta y vuelve al estado pending en cliente. Existe como server action
 * por consistencia con el resto de UI y para que el cliente no tenga que
 * conocer la regla "solo limpia estado local".
 */

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireCoach } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"

/* -------------------------------------------------------------------------- */
/* Result types                                                                */
/* -------------------------------------------------------------------------- */

export type SimpleResult = { ok: true } | { ok: false; error: string }

/* -------------------------------------------------------------------------- */
/* Schemas — defensive: las structures llegan ya validadas por el endpoint,    */
/* pero el action boundary debe validarlas igualmente (Zod en el límite).      */
/* -------------------------------------------------------------------------- */

const ZONE_CODES = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const

interface IntervalStepShape {
  type: "interval"
  target: { zone: (typeof ZONE_CODES)[number] }
  duration_s?: number
  distance_m?: number
  notes?: string
  intensity_hint?: string
}
interface RepeatStepShape {
  type: "repeat"
  reps: number
  children: StepShape[]
}
type StepShape = IntervalStepShape | RepeatStepShape

const IntervalStepSchema: z.ZodType<IntervalStepShape> = z.object({
  type: z.literal("interval"),
  target: z.object({ zone: z.enum(ZONE_CODES) }),
  duration_s: z.number().positive().max(36_000).optional(),
  distance_m: z.number().positive().max(100_000).optional(),
  notes: z.string().max(500).optional(),
  intensity_hint: z.string().max(200).optional(),
})

const RepeatStepSchema: z.ZodType<RepeatStepShape> = z.lazy(() =>
  z.object({
    type: z.literal("repeat"),
    reps: z.number().int().positive().max(50),
    children: z.array(StepSchema).min(1),
  }),
)

const StepSchema: z.ZodType<StepShape> = z.lazy(() =>
  z.union([IntervalStepSchema, RepeatStepSchema]),
)

const StructureSchema = z.object({
  version: z.literal(1),
  steps: z.array(StepSchema).min(1),
})

const acceptInputSchema = z.object({
  block_id: z.number().int().positive(),
  structure: StructureSchema,
})

const rejectInputSchema = z.object({
  block_id: z.number().int().positive(),
})

/* -------------------------------------------------------------------------- */
/* acceptStructure                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Persiste la structure propuesta en `workout_blocks.structure`. Defensivo:
 *   - Valida con Zod la shape steps: v1 (el endpoint ya la valida, pero el
 *     límite del action es una superficie pública).
 *   - Solo escribe si `structure IS NULL` para no pisotear otra aceptación.
 *   - Revalida la página admin y la del detalle del bloque.
 *
 * Auth: cualquier usuario autenticado puede aceptar. Estos bloques son
 * canónicos (owner_user_id IS NULL) y solo aparecen en una página admin a la
 * que el coach navega manualmente — no exponemos role check porque el repo
 * todavía no tiene un sistema formal de roles.
 */
export async function acceptStructure(input: {
  block_id: number
  structure: unknown
}): Promise<SimpleResult> {
  await requireCoach()

  const parsed = acceptInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Structure propuesta inválida (shape inesperado).",
    }
  }

  const { block_id, structure } = parsed.data

  const supabase = await createClient()

  // UPDATE defensivo: SOLO escribimos si structure sigue siendo NULL.
  // Devolvemos las filas afectadas para detectar el caso "ya tiene structure".
  const { data: updated, error } = await supabase
    .from("workout_blocks")
    .update({
      structure: structure as unknown as Record<string, unknown>,
    })
    .eq("id", block_id)
    .is("structure", null)
    .select("id")

  if (error) {
    console.error("[acceptStructure] update error:", error)
    return {
      ok: false,
      error: "No se pudo guardar la estructura. Inténtalo de nuevo.",
    }
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      error:
        "Este bloque ya tiene estructura o no existe. Refresca la página para ver el estado actual.",
    }
  }

  revalidatePath("/library/admin/regenerate", "page")
  revalidatePath(`/library/blocks/${block_id}`, "page")
  revalidatePath("/library", "page")

  return { ok: true }
}

/* -------------------------------------------------------------------------- */
/* rejectProposal                                                              */
/* -------------------------------------------------------------------------- */

/**
 * No-op server-side: la rechazo solo limpia estado local del cliente. Existe
 * como server action por consistencia y para validar el input (defensa frente
 * a llamadas malformadas desde devtools).
 */
export async function rejectProposal(input: {
  block_id: number
}): Promise<SimpleResult> {
  await requireCoach()
  const parsed = rejectInputSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: "block_id inválido." }
  }
  return { ok: true }
}
