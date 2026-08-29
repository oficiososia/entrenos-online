/**
 * Generador PURO de explicaciones en lenguaje natural a partir de una
 * `WorkoutStructure`. Recorre el árbol de pasos y produce frases en español
 * que el coach puede leer ("8 series de 100 m en Z4 con 20'' de recuperación...").
 *
 * Este módulo NO tiene "server-only": es lib pura reutilizable por las tools
 * de IA (E5), el visor y futuras vistas. Depende solo de E1 (`structure.ts`) y
 * de la progresión E4 (`summarizeWorkload`). NO toca DB ni red.
 *
 * Fase E5 (helper opcional reutilizable).
 */

import {
  type Step,
  type Target,
  type WorkoutStructure,
} from "@/lib/workouts/structure"
import {
  summarizeWorkload,
  type WorkloadSummary,
} from "@/lib/workouts/progression"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Formato de medidas en lenguaje natural                                     */
/* -------------------------------------------------------------------------- */

/**
 * segundos → "2 min", "1 min 30 s", "45 s".
 *
 * Esto NO es prosa de pantalla: lo consume `lib/ai/tools.ts` y viaja dentro de
 * la respuesta a una tool. Por eso su `humanDistance` mantiene el punto inglés
 * y no pasa por `formatNumber`.
 *
 * Uno de los NUEVE «segundos → texto» del repo; el índice de los nueve, y
 * por qué NO se fusionan, está en `lib/format.ts`.
 */
function humanDuration(total: number): string {
  const s = Math.round(total)
  const min = Math.floor(s / 60)
  const sec = s % 60
  if (min === 0) return `${sec} s`
  if (sec === 0) return `${min} min`
  return `${min} min ${sec} s`
}

/** metros → "2,5 km" / "400 m" (a partir de 1000 m usa km). */
function humanDistance(m: number): string {
  if (m >= 1000) {
    const km = m / 1000
    const txt = Number.isInteger(km) ? String(km) : km.toFixed(1).replace(".", ",")
    return `${txt} km`
  }
  return `${m} m`
}

/** Medida (distancia o tiempo) de un step en lenguaje natural. */
function humanMeasure(step: Step): string {
  if (step.distance_m !== undefined) return humanDistance(step.distance_m)
  if (step.duration_s !== undefined) return humanDuration(step.duration_s)
  return ""
}

/** "en Z4", "al 90-100% del umbral", "(cuesta 5-7%)" → frase de intensidad. */
function humanTarget(target: Target | undefined): string {
  if (!target) return ""
  const parts: string[] = []
  if (target.zone) parts.push(`en ${target.zone}`)
  if (target.pct_low !== undefined || target.pct_high !== undefined) {
    if (target.pct_low !== undefined && target.pct_high !== undefined) {
      parts.push(`al ${target.pct_low}-${target.pct_high}% del umbral`)
    } else if (target.pct_low !== undefined) {
      parts.push(`al ${target.pct_low}% del umbral`)
    } else {
      parts.push(`al ${target.pct_high}% del umbral`)
    }
  }
  if (target.modifier) parts.push(`(${target.modifier})`)
  return parts.join(" ")
}

/* -------------------------------------------------------------------------- */
/* Explicación recursiva de pasos                                             */
/* -------------------------------------------------------------------------- */

function explainStep(step: Step): string {
  switch (step.type) {
    case "repeat": {
      const reps = step.reps ?? 1
      const children = step.children ?? []
      const inner = children.map(explainStep).filter(Boolean)
      const joined = inner.length === 1 ? inner[0] : inner.join("; ")
      return `${reps} ${reps === 1 ? "vez" : "veces"}: ${joined}`
    }
    case "interval": {
      if (
        step.note &&
        step.distance_m === undefined &&
        step.duration_s === undefined
      ) {
        return step.note
      }
      const measure = humanMeasure(step)
      const intensity = humanTarget(step.target)
      const sendOff =
        step.send_off_s !== undefined
          ? ` saliendo cada ${humanDuration(step.send_off_s)}`
          : ""
      const note = step.note ? ` ${step.note}` : ""
      return [measure, intensity].filter(Boolean).join(" ") + sendOff + note
    }
    case "rest": {
      if (
        step.note &&
        step.distance_m === 1 &&
        step.duration_s === undefined
      ) {
        return `recuperación ${step.note}`
      }
      const measure = humanMeasure(step)
      const intensity = humanTarget(step.target)
      return `recuperación de ${[measure, intensity].filter(Boolean).join(" ")}`
    }
    case "ramp": {
      const from = humanTarget(step.ramp_from) || "inicio"
      const to = humanTarget(step.ramp_to) || "final"
      return `rampa progresiva ${from} → ${to}`
    }
    default:
      return ""
  }
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

export interface WorkoutExplanation {
  /** Una línea por paso de primer nivel, ya en lenguaje natural. */
  lines: string[]
  /** Resumen de carga total (distancia/duración/series efectivas). */
  workload: WorkloadSummary
  /** Frase única que resume la carga total ("≈ 3,2 km · 24 series"). */
  workload_summary: string
  /** Texto completo: cada paso en una línea + resumen final. */
  text: string
}

/** Resumen de carga en una frase legible a partir de `summarizeWorkload`. */
function describeWorkload(w: WorkloadSummary): string {
  const parts: string[] = []
  if (w.total_distance_m > 0) parts.push(`${humanDistance(w.total_distance_m)} de distancia`)
  if (w.total_duration_s > 0) parts.push(`${humanDuration(w.total_duration_s)} de tiempo`)
  if (w.total_reps > 0) {
    parts.push(`${w.total_reps} ${w.total_reps === 1 ? "esfuerzo" : "esfuerzos"} efectivos`)
  }
  if (parts.length === 0) return "sin carga medible"
  return parts.join(" · ")
}

/**
 * Explica una `WorkoutStructure` en lenguaje natural. El `disciplineCode` se
 * acepta por simetría con parser/stringify y por si en el futuro cambia el
 * formato de unidades por disciplina; hoy no altera el resultado.
 */
export function explainStructure(
  s: WorkoutStructure,
  _disciplineCode?: DisciplineCode,
): WorkoutExplanation {
  void _disciplineCode
  const lines = s.steps.map(explainStep).filter(Boolean)
  const workload = summarizeWorkload(s)
  const workload_summary = describeWorkload(workload)
  const text = [
    ...lines.map((l, i) => `${i + 1}. ${l}`),
    "",
    `Carga total: ${workload_summary}.`,
  ].join("\n")
  return { lines, workload, workload_summary, text }
}
