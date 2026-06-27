/**
 * Formateo PURO de un entreno del modelo dual → texto pegable en TrainingPeaks.
 *
 * Contexto: el modelo dual de un entreno son DOS capas complementarias:
 * - `workouts.structure` (jsonb): el esqueleto de laps (distancia/zona/ritmo,
 *   + estilo/modo/material en natación). Es la ESTRUCTURA.
 * - `workouts.description` (texto): la prosa rica (drills, técnica, cues,
 *   material, sensaciones). Es la DESCRIPCIÓN.
 *
 * TrainingPeaks soporta MAL la natación (su builder estructurado es flojo para
 * piscina), así que el coach acaba pegando texto. Este módulo produce DOS
 * cadenas independientes que el coach copia y pega en TP:
 * - los LAPS formateados (estructura) → al builder / al texto de la sesión.
 * - la DESCRIPCIÓN → al campo de descripción de TP.
 *
 * Es PURO (sin server-only, sin React): se testea de forma aislada y lo usa el
 * botón "Copiar para TrainingPeaks" de la biblioteca.
 *
 * Diseño del formato: NO es un formato propietario; es "lo que un coach
 * escribiría" — notación clara tipo `8x100 crol nado palas @ Z3 c/1'40"`. La
 * prioridad es la CLARIDAD y que la natación quede bien (estilo + material
 * visibles inline, porque TP no los modela).
 */

import type {
  Step,
  Target,
  WorkoutStructure,
  SwimEquipment,
} from "@/lib/workouts/structure"
import { isValidStructure } from "@/lib/workouts/structure"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Helpers de formato                                                         */
/* -------------------------------------------------------------------------- */

/** segundos → notación `M'SS"` / `M'` / `SS"` (ej. 90→`1'30"`, 120→`2'`). */
function formatSeconds(total: number): string {
  const s = Math.round(total)
  const min = Math.floor(s / 60)
  const sec = s % 60
  if (min === 0) return `${sec}"`
  if (sec === 0) return `${min}'`
  return `${min}'${sec}"`
}

/** Medida de un interval/rest: distancia en metros o duración en tiempo. */
function formatMeasure(step: Step): string {
  if (step.distance_m !== undefined) return `${step.distance_m}m`
  if (step.duration_s !== undefined) return formatSeconds(step.duration_s)
  return ""
}

/** Etiqueta legible de intensidad: zona + modificador de texto libre. */
function formatTarget(target: Target | undefined): string {
  if (!target) return ""
  const parts: string[] = []
  if (target.zone) parts.push(target.zone)
  if (target.modifier) parts.push(target.modifier)
  return parts.join(" ")
}

/** Material de natación → texto legible (`palas`, `pull-buoy`, `aletas`…). */
const EQUIPMENT_LABELS: Record<SwimEquipment, string> = {
  palas: "palas",
  pull_buoy: "pull-buoy",
  aletas: "aletas",
  tabla: "tabla",
  banda: "banda",
  snorkel: "snorkel",
  paracaidas: "paracaídas",
}

/** Modo de natación → texto legible (omite `nado`, que es el modo por defecto). */
const MODE_LABELS: Record<string, string> = {
  nado: "nado",
  patada: "patada",
  brazada: "brazada",
  tecnica: "técnica",
}

/**
 * Descriptores de natación de un paso, en orden coach: estilo · modo · material.
 * Ej. `crol nado palas`, `espalda patada`, `estilos tabla`. Devuelve "" si el
 * paso no tiene ningún descriptor de natación.
 */
function formatSwimDescriptors(step: Step): string {
  const parts: string[] = []
  if (step.stroke) parts.push(step.stroke)
  // El modo `nado` es el por defecto: solo lo mostramos si hay material que
  // matizar (p.ej. "nado palas") quedaría redundante, así que lo omitimos
  // siempre y dejamos que el material hable por sí mismo.
  if (step.mode && step.mode !== "nado") parts.push(MODE_LABELS[step.mode] ?? step.mode)
  if (step.equipment && step.equipment.length > 0) {
    parts.push(step.equipment.map((e) => EQUIPMENT_LABELS[e] ?? e).join("+"))
  }
  return parts.join(" ")
}

/* -------------------------------------------------------------------------- */
/* Stringify de pasos a una línea de lap                                      */
/* -------------------------------------------------------------------------- */

/**
 * Un `interval` como línea pegable: `<medida> [descriptores nado] [@ zona]
 * [c/<sendoff>] [— nota]`. Ej.:
 *   - natación: `100m crol nado palas @ Z3 c/1'40"`
 *   - carrera/bici: `5' @ Z4`
 */
function formatInterval(step: Step, discipline: DisciplineCode): string {
  // Paso degradado: solo una nota cruda, sin medida.
  if (
    step.note &&
    step.distance_m === undefined &&
    step.duration_s === undefined
  ) {
    return step.note
  }

  const segs: string[] = []
  const measure = formatMeasure(step)
  if (measure) segs.push(measure)

  if (discipline === "natacion") {
    const desc = formatSwimDescriptors(step)
    if (desc) segs.push(desc)
  }

  const target = formatTarget(step.target)
  if (target) segs.push(`@ ${target}`)

  if (step.send_off_s !== undefined) segs.push(`c/${formatSeconds(step.send_off_s)}`)

  let out = segs.join(" ")
  if (step.note) out += ` — ${step.note}`
  return out.trim()
}

/** Un `rest` como línea pegable: `descanso <medida> [@ zona]`. */
function formatRest(step: Step): string {
  const measure = formatMeasure(step)
  const target = formatTarget(step.target)
  let out = "descanso"
  if (measure) out += ` ${measure}`
  if (target) out += ` @ ${target}`
  if (step.note) out += ` — ${step.note}`
  return out.trim()
}

/** Una `ramp` como línea pegable: `progresivo <from> → <to>`. */
function formatRamp(step: Step): string {
  const from = formatTarget(step.ramp_from) || "?"
  const to = formatTarget(step.ramp_to) || "?"
  return `progresivo ${from} → ${to}`
}

/**
 * Cuerpo legible de un `repeat`: si envuelve un único interval (con o sin un
 * rest acoplado), se colapsa a una línea `Nx<interval> / <rest>`; en otro caso
 * se expande como `Nx(<linea> + <linea> + …)`.
 */
function formatRepeat(step: Step, discipline: DisciplineCode): string {
  const reps = step.reps ?? 1
  const children = step.children ?? []

  // [interval, rest] → `Nx<interval> / descanso …`
  if (
    children.length === 2 &&
    children[0].type === "interval" &&
    children[1].type === "rest"
  ) {
    const interval = formatInterval(children[0], discipline)
    const rest = formatRest(children[1])
    return `${reps}x ${interval} / ${rest}`
  }

  // único interval → `Nx<interval>`
  if (children.length === 1 && children[0].type === "interval") {
    return `${reps}x ${formatInterval(children[0], discipline)}`
  }

  // general: agrupar entre paréntesis, unidos por ` + `.
  const body = children.map((c) => formatStep(c, discipline)).join(" + ")
  return `${reps}x (${body})`
}

function formatStep(step: Step, discipline: DisciplineCode): string {
  switch (step.type) {
    case "interval":
      return formatInterval(step, discipline)
    case "rest":
      return formatRest(step)
    case "ramp":
      return formatRamp(step)
    case "repeat":
      return formatRepeat(step, discipline)
    default:
      return ""
  }
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Serializa la ESTRUCTURA (laps) de un entreno a texto pegable en TrainingPeaks.
 * Una línea por paso de primer nivel. Cada línea es la notación clara del coach
 * (`8x100 crol nado palas @ Z3 c/1'40"`). En natación incluye estilo/modo/
 * material inline (TP no los modela).
 *
 * Tolera estructuras nulas / inválidas / sin pasos devolviendo "" (cadena
 * vacía) — el botón "Copiar bloques" debe deshabilitarse en ese caso.
 */
export function structureToTrainingPeaksLaps(
  structure: unknown,
  disciplineCode: DisciplineCode,
): string {
  if (!isValidStructure(structure)) return ""
  const s = structure as WorkoutStructure
  if (s.steps.length === 0) return ""

  const lines: string[] = []

  // Natación: prefijo de piscina como contexto (TP no lleva pool_length).
  if (disciplineCode === "natacion" && s.pool_length_m) {
    lines.push(`Piscina ${s.pool_length_m}m`)
  }

  for (const step of s.steps) {
    const line = formatStep(step, disciplineCode).trim()
    if (line) lines.push(line)
  }

  return lines.join("\n").trim()
}

/** Resultado dual de `workoutToTrainingPeaks`. */
export interface TrainingPeaksDual {
  /** Estructura (laps) formateada, pegable en el builder. "" si no hay. */
  laps: string
  /** Descripción (prosa) saneada, pegable en el campo de descripción. */
  description: string
}

/**
 * Devuelve las DOS cadenas del modelo dual listas para copiar a TrainingPeaks:
 * - `laps`: la estructura formateada (ver `structureToTrainingPeaksLaps`).
 * - `description`: la prosa tal cual (con un saneado mínimo de espacios).
 *
 * Maneja con gracia structure/description nulos: cada cadena cae a "".
 */
export function workoutToTrainingPeaks(
  structure: unknown,
  description: string | null | undefined,
  disciplineCode: DisciplineCode,
): TrainingPeaksDual {
  return {
    laps: structureToTrainingPeaksLaps(structure, disciplineCode),
    description: (description ?? "").trim(),
  }
}
