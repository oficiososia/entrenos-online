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
 * factor_disciplina (carrera 1.0 / natación 0.75 / ciclismo 0.5). El valor exacto
 * 1–50 por zona es propietario; aquí se usa una escala exponencial APROXIMADA
 * (documentada como tal) coherente con "ponderación exponencial" del modelo.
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
/* Carga ECO (aproximada)                                                      */
/* -------------------------------------------------------------------------- */

/** Factor de disciplina del modelo ECO (Cejuela & Esteve-Lanao 2011). DATO CITADO. */
export const ECO_DISCIPLINE_FACTOR: Record<string, number> = {
  carrera: 1.0,
  natacion: 0.75,
  ciclismo: 0.5,
  gimnasio: 1.0,
}

/**
 * Valor por zona del modelo ECO. La tabla exacta 1–50 de Cejuela es propietaria;
 * esta es una APROXIMACIÓN exponencial monótona (documentada como tal).
 *
 * ⚠️ **PARÁMETRO DE DOCTRINA — PENDIENTE DE FIJAR POR EL ENTRENADOR.**
 *
 * Estos 8 números son la ÚNICA tabla de pesos por zona que existe en el
 * proyecto (no hay ninguna en BD: `zone_definitions` guarda `pct_low`/
 * `pct_high`/`label`/`order_index`, y `methodology_zone_templates` guarda
 * `target_pct`, que es reparto de la distribución, no peso de carga).
 * Nadie los ha validado contra la tabla real de Cejuela — el propio informe de
 * literatura (`docs/metodologias/cuantificacion-dureza.md` §6) dice que la
 * tabla completa NO se pudo extraer del paper original.
 *
 * Hasta 2026-08-13 solo alimentaban el ECO (una métrica de DOSIS, informativa).
 * Desde que el entrenador decidió que la ZONA TITULAR de un entreno mixto sea
 * la dominante por **dosis ponderada**, estos valores pasan a decidir EN QUÉ
 * CELDA se archiva cada entreno. Eso los convierte en doctrina, no en detalle.
 *
 * LO QUE DEPENDE DEL VALOR (medido, `scripts/tmp-zona-titular-ponderada.ts`):
 *  - Con estos pesos, 33 de los 123 peldaños multi-zona del catálogo cambian
 *    de celda; con peso plano (dosis cruda) serían 73.
 *  - El diente de sierra de las celdas mixtas (p. ej. block 224) solo se
 *    resuelve si `peso(Z7)/peso(Z6) < 1,20`. Aquí ese cociente es **1,50**
 *    (30/20) → NO se resuelve.
 *
 * DE DÓNDE SACAR LA TABLA REAL (por orden de coste):
 *  1. Su libro *Manual para Entrenar Deportes de Resistencia* (Cejuela) o su
 *     app *All In Your Mind* — el entrenador tiene acceso; ahí está la tabla.
 *  2. Preguntar directamente al autor / a alguien de su escuela.
 *  3. Si prefiere fijarla él: la forma «exponencial» reduce la tabla a UN
 *     número, el multiplicador entre zonas vecinas `peso(Zn) = r^(n−1)`.
 *     Basta con que él elija `r`.
 *
 * NO recalibrar estos valores sin él. Ver `docs/metodologias/cejuela.md`.
 */
export const ECO_ZONE_VALUE: Record<string, number> = {
  Z1: 1,
  Z2: 2,
  Z3: 4,
  Z4: 8,
  Z5: 12,
  Z6: 20,
  Z7: 30,
  Z8: 45,
}

/**
 * Carga ECO de una distribución de tiempo-en-zona, para una disciplina.
 * ECO = Σ_zona [ minutos_en_zona × valor_zona × factor_disciplina ].
 * (Aproximación: ver ECO_ZONE_VALUE.)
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
