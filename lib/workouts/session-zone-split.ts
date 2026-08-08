/**
 * REPARTO POR ZONA de un entreno estructurado (`WorkoutStructure`).
 *
 * PROBLEMA QUE RESUELVE (docs/specs/entrenos-complejos/almacenamiento-multizona.md
 * · docs/specs/autoria-directa-entrenador/multizona-y-transiciones.md §4 «Medir»):
 * hoy la contabilidad por zona del plan (el TID / distribución por banda del
 * panel del coach) lee `block.zone_code` — UN escalar por bloque. Eso APLANA a
 * su zona titular los mains que son intrínsecamente multi-zona (un `400.
 * 100Z6-200Z4-100Z5`, un `30x50 Z3-Z4`, una serie `Z4/Z5`), y a las RAMPAS
 * (`prog Z3-Z7`) les atribuye 0 (no aportan zona escalar).
 *
 * La `structure jsonb` SÍ es fiel: tiene `target.zone` POR paso y
 * `ramp_from`/`ramp_to` en las rampas. Este módulo AGREGA esa verdad: recorre
 * el árbol (expandiendo `repeat` × reps) y devuelve cuánta DOSIS cae en cada
 * zona. No es un modelo nuevo de intensidad (eso es `hardness.ts`, que se queda
 * como está): es pura agregación de lo que ya está escrito paso a paso.
 *
 * UNIDAD: un entreno es homogéneo en su unidad — o todo por DURACIÓN (bici/
 * carrera, `duration_s`) o todo por DISTANCIA (natación, `distance_m`). El
 * reparto se hace en la unidad que domina en la structure (`unit` en el
 * resultado). El consumidor (p. ej. el TID en segundos) reparte su magnitud
 * real (la duración del bloque) en PROPORCIÓN a este split — así el número
 * absoluto sigue viniendo del bloque, pero el % por zona viene de la structure.
 *
 * PURO: sin "server-only", sin DB. Reutiliza los tipos de `structure.ts`.
 */

import type { Step, Target, WorkoutStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Convención de dosis de RAMPA                                               */
/* -------------------------------------------------------------------------- */

/**
 * CONVENCIÓN DE DOSIS DE RAMPA (elegida aquí, documentada para el resto del
 * motor — `summarizeWorkload` en `progression.ts` la reusa):
 *
 * Una rampa `ramp_from → ramp_to` (p. ej. `prog Z3-Z7`) recorre un continuo de
 * intensidad. Su dosis (los `duration_s`/`distance_m` de la propia rampa) se
 * reparte a PARTES IGUALES entre la zona de inicio y la zona de fin: la mitad a
 * `ramp_from.zone` y la mitad a `ramp_to.zone`.
 *
 * Por qué mitad-y-mitad y no una escalera lineal por zonas intermedias:
 *  - Es simétrica y no privilegia arbitrariamente los extremos ni el centro.
 *  - No inventa tiempo en zonas intermedias que el coach no nombró (una
 *    `Z3-Z7` no declara cuánto pasa por Z4/Z5/Z6; sería fabricar datos).
 *  - Para el eje que de verdad importa aquí — banda baja/media/alta del TID —
 *    repartir a los dos extremos ya mueve la dosis a las dos bandas correctas
 *    en el caso típico (`Z2-Z4` = mitad "low", mitad "high").
 *  - Es la mínima convención que hace que la rampa DEJE DE VALER 0 (el bug),
 *    sin comprometerse con una física de la rampa que nadie ha medido.
 *
 * Si `ramp_from` y `ramp_to` caen en la misma zona, toda la dosis va a esa
 * zona (el reparto 50/50 colapsa, que es lo correcto). Si una rampa no declara
 * dosis (sin `duration_s` ni `distance_m`), no aporta nada (no hay magnitud que
 * repartir), pero eso es raro: el parser rellena la dosis de la rampa.
 */
export const RAMP_SPLIT_FRACTION = 0.5

/* -------------------------------------------------------------------------- */
/* Resultado                                                                   */
/* -------------------------------------------------------------------------- */

/** Unidad en la que está expresado el reparto de una structure. */
export type ZoneSplitUnit = "duration_s" | "distance_m"

export interface SessionZoneSplit {
  /**
   * Dosis por zona (código "Z1".."Z8"), en la unidad de `unit`. Solo incluye
   * zonas con dosis > 0. Los pasos SIN zona declarada se acumulan bajo la clave
   * `null` (ver `byZone` no la incluye; van a `unknown`).
   */
  byZone: Map<string, number>
  /** Dosis de pasos con magnitud pero SIN zona declarable. */
  unknown: number
  /** Suma de toda la dosis repartida (incl. `unknown`). 0 si la structure es vacía. */
  total: number
  /** Unidad del reparto: la que domina en la structure. */
  unit: ZoneSplitUnit
}

/* -------------------------------------------------------------------------- */
/* Implementación                                                             */
/* -------------------------------------------------------------------------- */

/** "Z4" → "Z4" normalizado en mayúsculas; null si no es un código de zona. */
function normalizeZone(target: Target | undefined): string | null {
  const z = target?.zone
  if (typeof z !== "string") return null
  const m = /^Z(\d+)$/i.exec(z.trim())
  return m ? `Z${m[1]}` : null
}

/**
 * ¿La structure se expresa por DURACIÓN o por DISTANCIA? Un entreno es
 * homogéneo, pero por robustez decidimos por MAYORÍA de magnitud.
 *
 * OJO con los `rest` de natación: el trabajo va por DISTANCIA (`4x100`) pero la
 * recuperación suele ir por TIEMPO (`r=60"`). Contar todas las hojas por igual
 * empataría y elegiría mal la unidad, perdiendo el trabajo. Por eso pesan
 * primero los pasos de TRABAJO (`interval`/`ramp`): son los que definen la
 * unidad del entreno; los `rest` solo desempatan si el trabajo no dijo nada.
 * Empate final o vacío → "duration_s" (la unidad del TID, consumidor principal).
 */
function detectUnit(steps: readonly Step[]): ZoneSplitUnit {
  let workDur = 0
  let workDist = 0
  let restDur = 0
  let restDist = 0
  const visit = (ss: readonly Step[]) => {
    for (const s of ss) {
      if (s.children) visit(s.children)
      if (s.type === "repeat") continue
      const isWork = s.type === "interval" || s.type === "ramp"
      if (s.duration_s !== undefined) isWork ? (workDur += 1) : (restDur += 1)
      if (s.distance_m !== undefined) isWork ? (workDist += 1) : (restDist += 1)
    }
  }
  visit(steps)
  if (workDist !== workDur) return workDist > workDur ? "distance_m" : "duration_s"
  // El trabajo no desempata (0 pasos, o mezcla igualada): mira la recuperación.
  return restDist > restDur ? "distance_m" : "duration_s"
}

/** Magnitud de un paso hoja en la unidad elegida (0 si no la lleva). */
function magnitude(step: Step, unit: ZoneSplitUnit): number {
  const v = unit === "duration_s" ? step.duration_s : step.distance_m
  return v !== undefined && v > 0 ? v : 0
}

/**
 * Reparte la DOSIS de un entreno estructurado por zona.
 *
 * - `repeat` se expande por `reps` (multiplicador recursivo).
 * - `interval` atribuye su magnitud a `target.zone` (o a `unknown` si no la
 *   declara).
 * - `rest` es recuperación: su magnitud va a su `target.zone` si la tiene, y si
 *   no, a `unknown` (NO se descarta — es tiempo/metros que el atleta hace; el
 *   TID lo contará como "unknown", coherente con `zoneBand(null)`).
 * - `ramp` reparte su magnitud entre `ramp_from.zone` y `ramp_to.zone` según
 *   `RAMP_SPLIT_FRACTION` (ver convención arriba) — antes valía 0.
 *
 * @param structure entreno estructurado (fuente de verdad por paso)
 * @param unitOverride fuerza la unidad (por defecto se detecta)
 */
export function sessionZoneSplit(
  structure: WorkoutStructure,
  unitOverride?: ZoneSplitUnit,
): SessionZoneSplit {
  const unit = unitOverride ?? detectUnit(structure.steps ?? [])
  const byZone = new Map<string, number>()
  let unknown = 0

  const add = (zone: string | null, amount: number) => {
    if (amount <= 0) return
    if (zone === null) {
      unknown += amount
      return
    }
    byZone.set(zone, (byZone.get(zone) ?? 0) + amount)
  }

  const visit = (steps: readonly Step[], multiplier: number) => {
    for (const step of steps) {
      switch (step.type) {
        case "repeat": {
          const reps = step.reps ?? 1
          if (step.children) visit(step.children, multiplier * reps)
          break
        }
        case "interval":
        case "rest": {
          add(normalizeZone(step.target), magnitude(step, unit) * multiplier)
          break
        }
        case "ramp": {
          const dose = magnitude(step, unit) * multiplier
          if (dose <= 0) break
          const zFrom = normalizeZone(step.ramp_from)
          const zTo = normalizeZone(step.ramp_to)
          add(zFrom, dose * RAMP_SPLIT_FRACTION)
          add(zTo, dose * (1 - RAMP_SPLIT_FRACTION))
          break
        }
      }
    }
  }

  visit(structure.steps ?? [], 1)

  let total = unknown
  for (const v of byZone.values()) total += v

  return { byZone, unknown, total, unit }
}
