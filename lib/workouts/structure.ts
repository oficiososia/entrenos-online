/**
 * Modelo de datos PURO para entrenos estructurados (árbol de pasos parseable).
 *
 * Este módulo NO tiene "server-only": lo importan tanto código de servidor
 * (parser, migración, server actions) como de cliente (editor de pasos DnD,
 * visor). Si añades aquí imports server-only (cookies, supabase server...),
 * romperás el bundle del cliente.
 *
 * Es la BASE de la feature de entrenos estructurados (fase E1). Define:
 * - El árbol de `Step` (repeat / interval / rest / ramp) con validación zod.
 * - El contenedor `WorkoutStructure` (versionado).
 * - Helpers puros mínimos (validación, vacío, constantes de estado).
 *
 * NO contiene parser de texto, stringify, progresión ni UI (eso es E2/E4/E6).
 *
 * Columna en DB: `workouts.structure jsonb` (fuente de verdad una vez parseado)
 * + `workouts.structure_status text` ('parsed'|'partial'|'manual'|'unparsed').
 */

import { z } from "zod"

/* -------------------------------------------------------------------------- */
/* Estado de parseo de la estructura                                          */
/* -------------------------------------------------------------------------- */

/**
 * Valores válidos de `workouts.structure_status`.
 * - `parsed`   — parseado por completo desde la descripción (regex o LLM).
 * - `partial`  — parseado parcialmente; quedan partes en `note`/sanity-check falló.
 * - `manual`   — construido / editado a mano (editor de pasos DnD).
 * - `unparsed` — todavía sin estructura (`structure IS NULL`).
 */
export const STRUCTURE_STATUSES = [
  "parsed",
  "partial",
  "manual",
  "unparsed",
] as const

export type StructureStatus = (typeof STRUCTURE_STATUSES)[number]

export const structureStatusSchema = z.enum(STRUCTURE_STATUSES)

/* -------------------------------------------------------------------------- */
/* Target (zona + % umbral + modificador de texto libre)                      */
/* -------------------------------------------------------------------------- */

/**
 * Objetivo de intensidad de un paso.
 * - `zone`     — código de zona "Z1".."Z8" (intensidad principal).
 * - `pct_low`  — % del umbral (límite inferior). Lo rellena más tarde la fase
 *                de progresión/zonas; opcional en el parseo inicial.
 * - `pct_high` — % del umbral (límite superior).
 * - `metric`   — métrica de la zona: "power" (ciclismo PZ), "hr" (Z por
 *                pulso/ritmo) o "pace". Por defecto sin especificar = "hr".
 * - `modifier` — texto libre irreductible de ciclismo ("cuesta 5-7%", "de pie",
 *                "al 100%", "en llano"...). Se conserva tal cual.
 */
export const targetSchema = z
  .object({
    zone: z.string().min(1).optional(),
    metric: z.enum(["power", "hr", "pace"]).optional(),
    pct_low: z.number().optional(),
    pct_high: z.number().optional(),
    modifier: z.string().min(1).optional(),
  })
  .strict()

export type Target = z.infer<typeof targetSchema>

/* -------------------------------------------------------------------------- */
/* Step (nodo del árbol)                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Tipo de paso:
 * - `repeat`   — bloque repetido N veces sobre `children` (anidamiento).
 * - `interval` — esfuerzo (distancia XOR duración) con `target`.
 * - `rest`     — descanso/recuperación (distancia XOR duración).
 * - `ramp`     — rampa de intensidad de `ramp_from` a `ramp_to`.
 */
export const STEP_TYPES = ["repeat", "interval", "rest", "ramp"] as const

export type StepType = (typeof STEP_TYPES)[number]

export const stepTypeSchema = z.enum(STEP_TYPES)

/**
 * Nodo del árbol de pasos. La forma base es laxa (todos los campos opcionales
 * salvo `type`); la coherencia entre `type` y los campos requeridos se valida
 * en `.superRefine` para poder dar mensajes de error precisos y soportar la
 * recursión vía `z.lazy`.
 */
export interface Step {
  type: StepType
  /** solo `repeat`: nº de repeticiones (>= 1). */
  reps?: number
  /** solo `repeat`: pasos hijos (no vacío). */
  children?: Step[]
  /** `interval`/`rest`: distancia en metros (XOR `duration_s`). */
  distance_m?: number
  /** `interval`/`rest`: duración en segundos (XOR `distance_m`). */
  duration_s?: number
  /** `interval`/`rest`/`ramp`: objetivo de intensidad. */
  target?: Target
  /** natación "c/" (salida cada) en segundos. */
  send_off_s?: number
  /** `ramp`: zona/intensidad inicial. */
  ramp_from?: Target
  /** `ramp`: zona/intensidad final. */
  ramp_to?: Target
  /** texto libre irreductible que el parser no pudo descomponer. */
  note?: string
}

export const stepSchema: z.ZodType<Step> = z.lazy(() =>
  z
    .object({
      type: stepTypeSchema,
      reps: z.number().int().min(1).optional(),
      children: z.array(stepSchema).optional(),
      distance_m: z.number().positive().optional(),
      duration_s: z.number().positive().optional(),
      target: targetSchema.optional(),
      send_off_s: z.number().positive().optional(),
      ramp_from: targetSchema.optional(),
      ramp_to: targetSchema.optional(),
      note: z.string().optional(),
    })
    .strict()
    .superRefine((step, ctx) => {
      switch (step.type) {
        case "repeat": {
          if (step.reps === undefined || step.reps < 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["reps"],
              message: "repeat requiere reps >= 1",
            })
          }
          if (!step.children || step.children.length === 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["children"],
              message: "repeat requiere children no vacío",
            })
          }
          break
        }
        case "interval":
        case "rest": {
          const hasDistance = step.distance_m !== undefined
          const hasDuration = step.duration_s !== undefined
          // XOR: exactamente uno de los dos.
          if (hasDistance === hasDuration) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["distance_m"],
              message:
                "interval/rest requiere distance_m XOR duration_s (exactamente uno)",
            })
          }
          break
        }
        case "ramp": {
          if (step.ramp_from === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["ramp_from"],
              message: "ramp requiere ramp_from",
            })
          }
          if (step.ramp_to === undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["ramp_to"],
              message: "ramp requiere ramp_to",
            })
          }
          break
        }
      }
    }),
)

/* -------------------------------------------------------------------------- */
/* WorkoutStructure (contenedor versionado)                                   */
/* -------------------------------------------------------------------------- */

/**
 * Estructura completa de un entreno: lista ordenada de pasos de primer nivel.
 * `version` permite migrar el formato del JSON en el futuro sin ambigüedad.
 */
export interface WorkoutStructure {
  version: 1
  steps: Step[]
}

export const workoutStructureSchema: z.ZodType<WorkoutStructure> = z
  .object({
    version: z.literal(1),
    steps: z.array(stepSchema),
  })
  .strict()

/* -------------------------------------------------------------------------- */
/* Helpers puros (sin parser/progresión)                                      */
/* -------------------------------------------------------------------------- */

/**
 * Type guard: ¿`value` es una `WorkoutStructure` válida? Usa `safeParse` para
 * no lanzar. Útil al leer `structure jsonb` de la DB (que es `unknown`).
 */
export function isValidStructure(value: unknown): value is WorkoutStructure {
  return workoutStructureSchema.safeParse(value).success
}

/** Estructura vacía válida (sin pasos). Punto de partida para el editor. */
export function emptyStructure(): WorkoutStructure {
  return { version: 1, steps: [] }
}
