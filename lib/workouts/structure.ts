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
/* Progresión AUTORREGULADA (la del calentamiento)                            */
/* -------------------------------------------------------------------------- */

/**
 * `4x50/10" PROG 1-4`, `6x50/10" prog 1-3`.
 *
 * Doctrina dictada por el entrenador (2026-08-11, confirmada 2026-08-12):
 * *"cada persona lo lleva a donde está cómodo, es una progresión a ritmo de
 * entrenamiento en el caso del calentamiento"*. Hay DOS progresiones distintas
 * y el modelo tiene que poder separarlas:
 *
 *  1. **Prescrita** — `4x2' progresivo PZ5 a PZ6`. Origen y destino en zonas
 *     absolutas: eso ya es un `ramp`.
 *  2. **Autorregulada** — `prog 1-4`. NO hay zona destino: se llega al *ritmo
 *     de entrenamiento del atleta*, que es relativo a la persona. No cabe en
 *     `ramp` (exigiría un `ramp_to` absoluto que aquí no existe), y meterla
 *     como `modifier:"PROG"` la aplana a texto.
 *
 * `over_reps` es **sobre cuántas repeticiones se reparte la subida**, que es lo
 * que dice el `1-4`. NO es el número de repeticiones del bloque: en
 * `6x50/10" prog 1-3` el bloque son seis y la subida se reparte de tres en
 * tres. Guardar el número deja ver su progresión DE la progresión — la misma
 * escalera pasa de `prog 1-3` (semana 1) a `prog 1-4` (semana 3): reparte la
 * subida sobre una repetición más.
 *
 * **No sube la dureza.** Es preparación, no estímulo dosificado: `hardness.ts`
 * no lee este campo a propósito.
 *
 * **ENTRE ZONAS** (`kind: "entre_zonas"`, dictado del entrenador 2026-10-22):
 * `8x50/10" PROG 1-3 (Z1-Z2)` = progresión en GRUPOS DE TRES: de la 1.ª a la
 * 3.ª se va de Z1 a Z2, y se repite cada grupo de tres. Es la misma forma que
 * la autorregulada (se reparte sobre `over_reps` repeticiones, en bucle) pero
 * CON origen y destino escritos (`from_zone`/`to_zone`). No es un `ramp`: el
 * `ramp` sube DENTRO de una pieza y esto sube DE una repetición a la
 * siguiente. Las piezas del `repeat` van sin `target.zone` — la zona vive
 * aquí, no se aplana a una de las dos —, y por eso, como la autorregulada,
 * esta forma no sube la dureza por sí misma: la pieza muda hereda la de la
 * celda (`canInheritZone`).
 */
export const progressionSchema = z
  .object({
    kind: z.enum(["autorregulada", "entre_zonas"]),
    over_reps: z.number().int().min(1),
    /** Solo `entre_zonas`: la zona de la 1.ª repetición de cada grupo. */
    from_zone: z.string().min(1).optional(),
    /** Solo `entre_zonas`: la zona de la última repetición de cada grupo. */
    to_zone: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (p) => (p.kind === "entre_zonas") === (p.from_zone !== undefined && p.to_zone !== undefined),
    { message: "from_zone/to_zone van juntas y solo con kind entre_zonas" },
  )

export type StepProgression = z.infer<typeof progressionSchema>

/* -------------------------------------------------------------------------- */
/* Natación: estilo, modo y material (ejes de variedad)                       */
/* -------------------------------------------------------------------------- */

/**
 * Estilo de nado de un paso (solo natación). Es el principal eje de variedad
 * de los entrenos de natación. Opcional: los entrenos antiguos / de otras
 * disciplinas no lo llevan.
 * - `crol`      — crol / estilo libre (front crawl).
 * - `espalda`   — espalda.
 * - `braza`     — braza.
 * - `mariposa`  — mariposa.
 * - `estilos`   — estilos / individual medley (mezcla los 4).
 */
export const SWIM_STROKES = [
  "crol",
  "espalda",
  "braza",
  "mariposa",
  "estilos",
] as const

export type SwimStroke = (typeof SWIM_STROKES)[number]

export const swimStrokeSchema = z.enum(SWIM_STROKES)

/**
 * Modo de ejecución de un paso de natación. Permite distinguir nado completo
 * de trabajo segmentado (patada/brazada) o técnico, que es otra fuente de
 * variedad clásica en natación.
 * - `nado`      — nado completo (por defecto si se omite).
 * - `patada`    — solo piernas (kick), típicamente con tabla.
 * - `brazada`   — solo brazos (pull), típicamente con pull-buoy.
 * - `tecnica`   — ejercicio técnico / drill (detallar en `note`).
 */
export const SWIM_MODES = ["nado", "patada", "brazada", "tecnica"] as const

export type SwimMode = (typeof SWIM_MODES)[number]

export const swimModeSchema = z.enum(SWIM_MODES)

/**
 * Material de natación de un paso. Es una lista porque suelen combinarse
 * (p.ej. `palas` + `pull_buoy`). Opcional.
 */
export const SWIM_EQUIPMENT = [
  "palas",
  "pull_buoy",
  "aletas",
  "tabla",
  "banda",
  "snorkel",
  "paracaidas",
] as const

export type SwimEquipment = (typeof SWIM_EQUIPMENT)[number]

export const swimEquipmentSchema = z.enum(SWIM_EQUIPMENT)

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
  /**
   * solo `repeat`: progresión AUTORREGULADA repartida sobre N repeticiones
   * (`prog 1-4`). Ver `progressionSchema`. No sube la dureza.
   */
  progression?: StepProgression
  /** `interval`/`rest`: distancia en metros (XOR `duration_s`). */
  distance_m?: number
  /** `interval`/`rest`: duración en segundos (XOR `distance_m`). */
  duration_s?: number
  /** `interval`/`rest`/`ramp`: objetivo de intensidad. */
  target?: Target
  /** natación "c/" (salida cada) en segundos. */
  send_off_s?: number
  /** natación: estilo de nado (crol/espalda/braza/mariposa/estilos). */
  stroke?: SwimStroke
  /** natación: modo de ejecución (nado/patada/brazada/tecnica). */
  mode?: SwimMode
  /** natación: material usado (puede combinarse, p.ej. palas + pull_buoy). */
  equipment?: SwimEquipment[]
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
      progression: progressionSchema.optional(),
      distance_m: z.number().positive().optional(),
      duration_s: z.number().positive().optional(),
      target: targetSchema.optional(),
      send_off_s: z.number().positive().optional(),
      stroke: swimStrokeSchema.optional(),
      mode: swimModeSchema.optional(),
      equipment: z.array(swimEquipmentSchema).min(1).optional(),
      ramp_from: targetSchema.optional(),
      ramp_to: targetSchema.optional(),
      note: z.string().optional(),
    })
    .strict()
    .superRefine((step, ctx) => {
      // La progresión autorregulada se reparte SOBRE repeticiones: sin `repeat`
      // que las cuente, el `over_reps` no significa nada.
      if (step.progression !== undefined && step.type !== "repeat") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["progression"],
          message: "progression solo tiene sentido en un repeat",
        })
      }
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
        case "interval": {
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
        case "rest": {
          const hasDistance = step.distance_m !== undefined
          const hasDuration = step.duration_s !== undefined
          /* DESCANSO ABIERTO: un `rest` puede no traer medida ninguna.
             El entrenador escribe recuperaciones que no son un número —
             `10'PZ4/bajada`, `r':la bajada` — y son descansos de verdad: se
             recupera bajando el puerto, y dura lo que dure. Antes esto no
             cabía en el modelo, así que el parser metía `distance_m = 1` como
             relleno: de ahí los entrenos de 2700 m que medían 1 m.
             Ahora el descanso existe sin medida y lleva su `note`; lo que NO
             se admite nunca es traer las dos medidas a la vez. */
          if (hasDistance && hasDuration) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["distance_m"],
              message: "rest no puede traer distance_m y duration_s a la vez",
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
  /**
   * Natación: longitud de la piscina en metros (25 o 50). Metadato de sesión,
   * no de paso: condiciona cómo se redactan las distancias. Opcional.
   */
  pool_length_m?: number
}

export const workoutStructureSchema: z.ZodType<WorkoutStructure> = z
  .object({
    version: z.literal(1),
    steps: z.array(stepSchema),
    pool_length_m: z.number().positive().optional(),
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
