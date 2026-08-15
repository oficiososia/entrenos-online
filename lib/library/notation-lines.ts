/**
 * Helpers PUROS para el flujo "notación primero" de creación de bloques
 * (`components/library/main-block-editor.tsx`).
 *
 * Parte en líneas el texto pegado/escrito, corre CADA línea por el parser
 * COMPARTIDO (`parseWorkoutDescription` — no se toca aquí, hay otro agente
 * trabajando en él) para dar una previsualización en vivo, y deriva la zona
 * primaria detectada. También convierte filas de la tabla estructurada en su
 * notación equivalente: la tabla es un EDITOR ALTERNATIVO del mismo campo de
 * texto, no un modelo de datos paralelo — el coach nunca tiene dos sitios con
 * contenido distinto para el mismo entreno.
 *
 * Sin DB, sin "use server", sin "use client": seguro desde ambos lados.
 */

import {
  parseWorkoutDescription,
  type DisciplineCode,
  type ParseResult,
} from "@/lib/workouts/parser"
import type { Step } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Partir en líneas + previsualización por línea                              */
/* -------------------------------------------------------------------------- */

export interface NotationLine {
  /** Posición 0-indexed entre las líneas NO VACÍAS, en el orden en que aparecen. */
  index: number
  text: string
}

/** Parte el texto pegado/escrito en líneas no vacías y recortadas (orden preservado). */
export function splitNotationLines(raw: string): NotationLine[] {
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((text, index) => ({ index, text }))
}

export interface LinePreview extends NotationLine {
  parse: ParseResult
}

/** Corre cada línea no vacía por el parser compartido para una previsualización en vivo. */
export function previewNotationLines(
  raw: string,
  disciplineCode: DisciplineCode,
): LinePreview[] {
  return splitNotationLines(raw).map((line) => ({
    ...line,
    parse: parseWorkoutDescription(line.text, disciplineCode),
  }))
}

/* -------------------------------------------------------------------------- */
/* Zona primaria detectada                                                    */
/* -------------------------------------------------------------------------- */

/** Busca la primera zona con `target.zone` en el árbol de pasos (recursivo, incluye `repeat`). */
function firstZoneInSteps(steps: Step[]): string | null {
  for (const step of steps) {
    if (step.target?.zone) return step.target.zone
    if (step.type === "repeat" && step.children) {
      const z = firstZoneInSteps(step.children)
      if (z) return z
    }
  }
  return null
}

/** Zona detectada en UN resultado de parseo (o `null` si no se pudo). */
export function primaryZoneFromParse(parse: ParseResult): string | null {
  if (!parse.structure) return null
  return firstZoneInSteps(parse.structure.steps)
}

/**
 * Zona "primaria" de todo el pegado: la primera detectable recorriendo las
 * líneas en orden. Deliberadamente simple — el coach SIEMPRE ve la zona
 * detectada (badge editable), nunca se aplica en silencio sin mostrarla.
 */
export function primaryZoneFromLines(previews: LinePreview[]): string | null {
  for (const p of previews) {
    const z = primaryZoneFromParse(p.parse)
    if (z) return z
  }
  return null
}

/* -------------------------------------------------------------------------- */
/* Duración estimada de una línea (para la previsualización compacta)         */
/* -------------------------------------------------------------------------- */

/** Suma segundos recursivamente (repeat multiplica por sus hijos; ramp cuenta su duración). */
function estimateStepsSeconds(steps: Step[]): number {
  let total = 0
  for (const step of steps) {
    if (step.type === "repeat" && step.children && step.reps) {
      total += step.reps * estimateStepsSeconds(step.children)
    } else if (step.type === "rest" || step.type === "interval" || step.type === "ramp") {
      total += step.duration_s ?? 0
    }
  }
  return total
}

/** Duración total estimada (segundos) de un resultado de parseo, 0 si no hay estructura. */
export function estimateParseSeconds(parse: ParseResult): number {
  if (!parse.structure) return 0
  return estimateStepsSeconds(parse.structure.steps)
}

/* -------------------------------------------------------------------------- */
/* Modo tabla → notación (la tabla es un editor alternativo del mismo campo)  */
/* -------------------------------------------------------------------------- */

export interface TableRowInput {
  reps: string
  duration_min: string
  volume_m: string
  zone: string
}

/**
 * Convierte una fila de la tabla estructurada en su notación equivalente
 * (p.ej. reps=4, duration_min=8, zone=Z4 → `4x8'Z4`). Devuelve `""` si la fila
 * no tiene información suficiente (falta zona, o no hay duración NI volumen).
 * Si hay ambas, prioriza duración (el caso mixto es raro; el coach puede
 * pasar a notación libre para expresarlo con precisión).
 */
export function tableRowToNotation(row: TableRowInput): string {
  const zone = row.zone.trim()
  if (!zone) return ""
  const reps = Math.max(1, Number.parseInt(row.reps, 10) || 1)
  const durMin = Number.parseFloat(row.duration_min)
  const volM = Number.parseInt(row.volume_m, 10)
  const hasDur = Number.isFinite(durMin) && durMin > 0
  const hasVol = Number.isFinite(volM) && volM > 0
  if (!hasDur && !hasVol) return ""
  const measure = hasDur ? formatMinutes(durMin) : `${volM}`
  const repsPrefix = reps > 1 ? `${reps}x` : ""
  return `${repsPrefix}${measure}${zone}`
}

/** `8` → `8'` · `1.5` → `1'30"` — la notación del coach para minutos con prima. */
function formatMinutes(min: number): string {
  if (Number.isInteger(min)) return `${min}'`
  const whole = Math.floor(min)
  const secs = Math.round((min - whole) * 60)
  return secs > 0 ? `${whole}'${secs}"` : `${whole}'`
}

/** Une varias filas en una sola línea de notación, separadas por " + ". Ignora filas vacías. */
export function tableRowsToNotation(rows: TableRowInput[]): string {
  return rows
    .map(tableRowToNotation)
    .filter((s) => s.length > 0)
    .join(" + ")
}
