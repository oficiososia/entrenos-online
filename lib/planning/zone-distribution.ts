/**
 * zone-distribution.ts — Distribución de intensidad por TIEMPO-EN-ZONA y carga ECO.
 *
 * Funciones PURAS (sin DB ni red) que recorren una `WorkoutStructure` y reparten
 * su duración/distancia por zona. Es la base para medir la TID (Training
 * Intensity Distribution) por TIEMPO — no por nº de sesiones — que es como está
 * definida la doctrina (Cejuela 88/10/2, Daniels E>=80%, Seiler ~90-95% Z1 por
 * tiempo). Una sesión Z6 de 30' y un rodaje Z2 de 2h NO pesan igual por tiempo.
 *
 * Carga ECO (Cejuela & Esteve-Lanao 2011): ECO = tiempo(min) x valor_zona x
 * factor_disciplina (carrera 1.0 / natación 0.75 / ciclismo 0.5). El valor por
 * zona es la tabla publicada en ese mismo paper (Tabla 2): ver ECO_ZONE_VALUE.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure"

export type ZoneCode = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6" | "Z7" | "Z8"

export interface ZoneDistribution {
  /** Segundos por zona. */
  bySeconds: Record<string, number>
  /** Metros por zona (natación). */
  byMeters: Record<string, number>
  totalSeconds: number
  totalMeters: number
}

/**
 * Reparte la duración/distancia de la estructura por zona. Los pasos sin
 * `target.zone` explícito se atribuyen a `fallbackZone` (la zona principal del
 * bloque) si se proporciona; si no, a la clave `"unzoned"`.
 */
export function zoneDistributionFromStructure(
  s: WorkoutStructure | null | undefined,
  fallbackZone?: string | null,
): ZoneDistribution {
  const bySeconds: Record<string, number> = {}
  const byMeters: Record<string, number> = {}
  let totalSeconds = 0
  let totalMeters = 0

  const add = (zone: string, seconds: number, meters: number) => {
    if (seconds > 0) {
      bySeconds[zone] = (bySeconds[zone] ?? 0) + seconds
      totalSeconds += seconds
    }
    if (meters > 0) {
      byMeters[zone] = (byMeters[zone] ?? 0) + meters
      totalMeters += meters
    }
  }

  const visit = (steps: Step[], multiplier: number) => {
    for (const step of steps) {
      switch (step.type) {
        case "repeat": {
          const reps = step.reps ?? 1
          if (step.children) visit(step.children, multiplier * reps)
          break
        }
        case "interval":
        case "rest": {
          const zone = step.target?.zone ?? fallbackZone ?? "unzoned"
          const seconds = step.duration_s !== undefined ? step.duration_s * multiplier : 0
          const meters = step.distance_m !== undefined ? step.distance_m * multiplier : 0
          add(zone, seconds, meters)
          break
        }
        case "ramp":
          break
      }
    }
  }

  if (s?.steps) visit(s.steps, 1)
  return { bySeconds, byMeters, totalSeconds, totalMeters }
}

/** Agrega varias distribuciones (p.ej. todas las sesiones de una semana). */
export function mergeZoneDistributions(parts: ZoneDistribution[]): ZoneDistribution {
  const out: ZoneDistribution = { bySeconds: {}, byMeters: {}, totalSeconds: 0, totalMeters: 0 }
  for (const p of parts) {
    for (const [z, v] of Object.entries(p.bySeconds)) {
      out.bySeconds[z] = (out.bySeconds[z] ?? 0) + v
      out.totalSeconds += v
    }
    for (const [z, v] of Object.entries(p.byMeters)) {
      out.byMeters[z] = (out.byMeters[z] ?? 0) + v
      out.totalMeters += v
    }
  }
  return out
}

/**
 * % de tiempo por zona (0–100), normalizado sobre el total de segundos.
 * Si no hay segundos pero sí metros, normaliza por metros (natación).
 */
export function zoneTimePercents(d: ZoneDistribution): Record<string, number> {
  const base = d.totalSeconds > 0 ? d.bySeconds : d.byMeters
  const total = d.totalSeconds > 0 ? d.totalSeconds : d.totalMeters
  const out: Record<string, number> = {}
  if (total <= 0) return out
  for (const [z, v] of Object.entries(base)) out[z] = (v / total) * 100
  return out
}

/**
 * Reparte una duración REAL conocida (la `plannedDurationSeconds` del slot) por
 * las proporciones de zona de la sesión, devolviendo SEGUNDOS por zona.
 *
 * Resuelve el sesgo de mezclar disciplinas por tiempo: la natación se modela por
 * metros y la carrera/ciclismo por segundos; si se sumaran las distribuciones
 * crudas, la natación (sin `duration_s`) aportaría 0 segundos y desaparecería del
 * %. Aquí cada sesión aporta su duración real repartida por sus proporciones de
 * zona (calculadas con su propia unidad), así todas las disciplinas cuentan.
 */
export function zoneSecondsScaled(
  d: ZoneDistribution,
  plannedDurationSeconds: number,
): Record<string, number> {
  const pct = zoneTimePercents(d) // % por la unidad propia de la sesión (s o m)
  const out: Record<string, number> = {}
  for (const [zone, p] of Object.entries(pct)) {
    out[zone] = (p / 100) * plannedDurationSeconds
  }
  return out
}

/* -------------------------------------------------------------------------- */
/* Carga ECO                                                                  */
/* -------------------------------------------------------------------------- */

/** Factor de disciplina del modelo ECO (Cejuela & Esteve-Lanao 2011). DATO CITADO. */
export const ECO_DISCIPLINE_FACTOR: Record<string, number> = {
  carrera: 1.0,
  natacion: 0.75,
  ciclismo: 0.5,
  gimnasio: 1.0,
}

/**
 * Puntos ECO por minuto en cada zona — LA TABLA PUBLICADA de Cejuela-Anta &
 * Esteve-Lanao (2011), Tabla 2 («Zones and Zone Scores leading to rough
 * Objective Load Equivalents», leída en el PDF original; ver
 * `docs/investigacion/zonas-cejuela.md` §2): Z1..Z8 = 1, 2, 3, 4, 6, 9, 15, 50.
 * Decisión del entrenador, 21-oct-2026.
 *
 * Es la ÚNICA tabla de pesos por zona del proyecto (no hay ninguna en BD:
 * `zone_definitions` guarda los % de cada zona, y `methodology_zone_templates`
 * el reparto de la distribución, no el peso de la carga). La usan el ECO de
 * cada sesión y de la semana (`lib/planning/eco-load.ts`) y el ECO planificado
 * de la Foto, del copiloto y del MCP (`plannedEcoFromZonePct`).
 *
 * HISTORIA. Hasta el 21-oct-2026 aquí había una escala inventada (1, 2, 4, 8,
 * 12, 20, 30, 45) porque el repo creía que la tabla no se publicaba. Sí se
 * publica. Coinciden en Z1-Z2; la vieja duplicaba el peso de Z3-Z6 y dejaba
 * corta la Z8 (45 frente a 50). Medido sobre las plantillas de reparto de las
 * metodologías: el ECO por minuto baja entre un 6 % y un 43 % según la mezcla
 * (Cejuela: −15 % en base, −30 % en pico).
 *
 * Y LA ZONA TITULAR POR DOSIS PONDERADA. El entrenador la dejó (13-ago) a la
 * espera de esta tabla; no está cableada (la titular sigue siendo la de mayor
 * intensidad, `inferTargetZone`). Con los pesos publicados el diente de sierra
 * de las celdas mixtas sigue sin resolverse: pide `peso(Z7)/peso(Z6) < 1,20` y
 * aquí es 15/9 = 1,67.
 *
 * El RECARGO DE TRANSICIÓN del modelo (segundo segmento de un brick: +0,10 en
 * bici y +0,15 en carrera, misma fuente, Tabla 3) está confirmado pero no se
 * aplica: hoy un brick pesa lo que sus mitades (`TRANSITION_COST = 0`,
 * `lib/workouts/brick-split.ts`).
 */
export const ECO_ZONE_VALUE: Record<string, number> = {
  Z1: 1,
  Z2: 2,
  Z3: 3,
  Z4: 4,
  Z5: 6,
  Z6: 9,
  Z7: 15,
  Z8: 50,
}

/**
 * Carga ECO de una distribución de tiempo-en-zona, para una disciplina.
 * ECO = Σ_zona [ minutos_en_zona × valor_zona × factor_disciplina ].
 * (Valores por zona: ECO_ZONE_VALUE, la Tabla 2 publicada.)
 */
export function ecoLoad(d: ZoneDistribution, disciplineCode: string | null | undefined): number {
  const factor = ECO_DISCIPLINE_FACTOR[disciplineCode ?? ""] ?? 1.0
  let eco = 0
  for (const [zone, seconds] of Object.entries(d.bySeconds)) {
    const value = ECO_ZONE_VALUE[zone] ?? 0
    eco += (seconds / 60) * value * factor
  }
  return Math.round(eco)
}
