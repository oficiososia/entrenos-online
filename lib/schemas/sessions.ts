/**
 * Zod schemas para sesiones compuestas (G3).
 *
 * Convenciones del proyecto:
 *  - Mensajes de error en español.
 *  - Campos opcionales `null`-friendly (vienen de FormData / JSON).
 *  - XOR estricto en segmentos: `workout_id` o `custom_description`, no ambos
 *    vacíos.
 */

import { z } from "zod"

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha no válida (YYYY-MM-DD)")

const optionalTrimmedStringOrNull = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === null) return null
    const trimmed = v.trim()
    return trimmed.length === 0 ? null : trimmed
  })

const positiveIntOrNull = z
  .union([z.number().int().positive(), z.null()])
  .optional()
  .transform((v) => (v === undefined ? null : v))

const positiveOrZeroIntOrNull = z
  .union([z.number().int().min(0), z.null()])
  .optional()
  .transform((v) => (v === undefined || v === null ? null : v === 0 ? null : v))

export const SEGMENT_KIND_VALUES = [
  "warmup",
  "main",
  "cooldown",
  "transition",
  "free",
] as const

export const segmentKindSchema = z.enum(SEGMENT_KIND_VALUES)

export type SegmentKindInput = z.infer<typeof segmentKindSchema>

/** Un segmento dentro del payload de creación. */
export const sessionSegmentInputSchema = z
  .object({
    position: z.number().int().min(0).max(50),
    segment_kind: segmentKindSchema,
    workout_id: z
      .union([z.number().int().positive(), z.null()])
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    custom_description: optionalTrimmedStringOrNull,
    duration_seconds: positiveOrZeroIntOrNull,
    volume_meters: positiveOrZeroIntOrNull,
    notes: optionalTrimmedStringOrNull,
  })
  .refine(
    (v) =>
      v.workout_id != null ||
      (typeof v.custom_description === "string" &&
        v.custom_description.trim().length > 0),
    {
      message:
        "Cada segmento debe tener un workout asignado o una descripción libre.",
      path: ["workout_id"],
    },
  )

export type SessionSegmentInputData = z.infer<typeof sessionSegmentInputSchema>

/**
 * Input para crear una sesión. Validaciones:
 *  - `name` no vacío.
 *  - `discipline_id` y `level_id` enteros.
 *  - `segments`: al menos uno (con `main`) y posiciones únicas.
 */
export const createSessionSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "El nombre es obligatorio")
      .max(120, "El nombre es demasiado largo (máx. 120)"),
    discipline_id: z
      .number({ message: "Selecciona una disciplina" })
      .int()
      .positive("Selecciona una disciplina"),
    level_id: z
      .union([z.number().int().positive(), z.null()])
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    notes: optionalTrimmedStringOrNull,
    segments: z
      .array(sessionSegmentInputSchema)
      .min(1, "La sesión necesita al menos un segmento."),
  })
  .refine(
    (v) => v.segments.some((s) => s.segment_kind === "main"),
    {
      message: "La sesión necesita un bloque principal.",
      path: ["segments"],
    },
  )
  .refine(
    (v) => {
      const positions = v.segments.map((s) => s.position)
      return new Set(positions).size === positions.length
    },
    { message: "Las posiciones de los segmentos deben ser únicas.", path: ["segments"] },
  )

export type CreateSessionInput = z.infer<typeof createSessionSchema>

/**
 * Extiende `createSession` con la información necesaria para crear una
 * `workout_assignment` enlazada en la misma transacción de UI.
 */
export const createAndAssignSessionSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    discipline_id: z.number().int().positive(),
    level_id: z
      .union([z.number().int().positive(), z.null()])
      .optional()
      .transform((v) => (v === undefined ? null : v)),
    notes: optionalTrimmedStringOrNull,
    segments: z.array(sessionSegmentInputSchema).min(1),
    microcycle_id: z.string().uuid("Microciclo no válido."),
    scheduled_date: dateOnly,
  })
  .refine(
    (v) => v.segments.some((s) => s.segment_kind === "main"),
    {
      message: "La sesión necesita un bloque principal.",
      path: ["segments"],
    },
  )

export type CreateAndAssignSessionInput = z.infer<
  typeof createAndAssignSessionSchema
>

// Re-export utilitarios por si otros módulos quieren validar piezas sueltas.
export {
  dateOnly as sessionsDateOnlySchema,
  positiveIntOrNull as sessionsPositiveIntOrNullSchema,
}
