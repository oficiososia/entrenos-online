/**
 * Stringify PURO: `WorkoutStructure` → texto en la notación de Borja.
 *
 * Inverso fiel del parser (fase E2). Garantía de round-trip para estructuras
 * `parsed`: `stringify(parse(x)) → re-parse` da la MISMA estructura.
 *
 * Notación:
 * - repeat:   `Nx<hijos>` (si el repeat envuelve un único interval + rest, se
 *             colapsa a `Nx<interval> r=<rest>`; varios hijos → `Nx(<seq>)`).
 * - interval: `DIST` / `TIEMPO` + `ZONA` pegada, `c/<sendoff>` si send_off.
 * - rest:     se renderiza como `r=<medida>` cuando va tras un interval dentro
 *             de un repeat; como segmento `R=<medida>` entre series.
 * - tiempo:   segundos → `M'SS"` (`90`→`1'30"`, `120`→`2'`, `30`→`30"`).
 *
 * NO tiene "server-only".
 */

import type { Step, Target, WorkoutStructure } from "@/lib/workouts/structure"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Helpers de formato                                                         */
/* -------------------------------------------------------------------------- */

/** segundos → notación `M'SS"` / `M'` / `SS"`. */
function formatSeconds(total: number): string {
  const s = Math.round(total)
  const min = Math.floor(s / 60)
  const sec = s % 60
  if (min === 0) return `${sec}"`
  if (sec === 0) return `${min}'`
  return `${min}'${sec}"`
}

/** zona pegada `Z4` (sin espacio). */
function formatTarget(target: Target | undefined): string {
  if (!target) return ""
  if (target.zone) return target.zone
  return ""
}

/** Medida de un step interval/rest (distancia o tiempo), según disciplina. */
function formatMeasure(step: Step, discipline: DisciplineCode): string {
  if (step.distance_m !== undefined) {
    return String(step.distance_m)
  }
  if (step.duration_s !== undefined) {
    if (discipline === "ciclismo" && step.duration_s % 60 === 0) {
      // ciclismo: minutos enteros se escriben con prima (round-trip a duration)
      return formatSeconds(step.duration_s)
    }
    return formatSeconds(step.duration_s)
  }
  return ""
}

/* -------------------------------------------------------------------------- */
/* Stringify de pasos                                                         */
/* -------------------------------------------------------------------------- */

function stringifyInterval(step: Step, discipline: DisciplineCode): string {
  if (step.note && step.distance_m === undefined && step.duration_s === undefined) {
    return step.note
  }
  let out = formatMeasure(step, discipline)
  out += formatTarget(step.target)
  if (step.send_off_s !== undefined) {
    out += ` c/${formatSeconds(step.send_off_s)}`
  }
  if (step.note) out += ` ${step.note}`
  return out.trim()
}

/** rest como cláusula de recuperación: `r=100Z1`, `r=2'`. */
function stringifyRest(step: Step, discipline: DisciplineCode, marker: "r" | "R"): string {
  if (step.note && step.distance_m === 1 && step.duration_s === undefined) {
    // rest degradado (nota cruda)
    return `${marker}=${step.note}`
  }
  const measure = formatMeasure(step, discipline)
  const zone = formatTarget(step.target)
  return `${marker}=${measure}${zone}`
}

function stringifyRamp(step: Step): string {
  const from = step.ramp_from?.zone ?? ""
  const to = step.ramp_to?.zone ?? ""
  return `progresivo ${from} a ${to}`.trim()
}

/**
 * Stringify de una secuencia de steps de un mismo nivel, unidos por `+`.
 * Un `rest` que sigue inmediatamente a un `interval` dentro de un repeat se
 * fusiona como ` r=…` en lugar de generar un segmento aparte.
 */
function stringifySequence(
  steps: Step[],
  discipline: DisciplineCode,
  insideRepeat: boolean,
): string {
  const parts: string[] = []
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    if (step.type === "rest") {
      // recuperación entre series (nivel superior) → R=
      parts.push(stringifyRest(step, discipline, "R"))
      continue
    }
    parts.push(stringifyStep(step, discipline))
  }
  return parts.join(" + ")
}

function stringifyStep(step: Step, discipline: DisciplineCode): string {
  switch (step.type) {
    case "interval":
      return stringifyInterval(step, discipline)
    case "rest":
      return stringifyRest(step, discipline, "r")
    case "ramp":
      return stringifyRamp(step)
    case "repeat":
      return stringifyRepeat(step, discipline)
    default:
      return ""
  }
}

function stringifyRepeat(step: Step, discipline: DisciplineCode): string {
  const reps = step.reps ?? 1
  const children = step.children ?? []

  // Caso colapsable: [interval, rest] → `Nx<interval> r=<rest>`
  if (
    children.length === 2 &&
    children[0].type === "interval" &&
    children[1].type === "rest"
  ) {
    const interval = stringifyInterval(children[0], discipline)
    const rest = stringifyRest(children[1], discipline, "r")
    return `${reps}x${interval} ${rest}`
  }

  // Caso simple: un único interval → `Nx<interval>`
  if (children.length === 1 && children[0].type === "interval") {
    return `${reps}x${stringifyInterval(children[0], discipline)}`
  }

  // Caso general: agrupar entre paréntesis. La recuperación entre series
  // (rest final) se saca fuera del paréntesis como `R=…`.
  let inner = children
  let trailingRest: Step | null = null
  if (inner.length > 1 && inner[inner.length - 1].type === "rest") {
    trailingRest = inner[inner.length - 1]
    inner = inner.slice(0, -1)
  }
  const body = stringifySequence(inner, discipline, true)
  let out = `${reps}x(${body})`
  if (trailingRest) {
    out += stringifyRest(trailingRest, discipline, "R")
  }
  return out
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

export function stringifyStructure(
  s: WorkoutStructure,
  disciplineCode: DisciplineCode,
): string {
  return stringifySequence(s.steps, disciplineCode, false)
}
